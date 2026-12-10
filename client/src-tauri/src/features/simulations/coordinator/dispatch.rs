use super::*;
use crate::integrations::ludii_simulation::ConfigurationOfAgentForTrial;

impl CoordinatorOfSimulations {
    pub(super) async fn run(
        &self,
        id: IdOfSimulation,
        mut receiver: watch::Receiver<DirectiveOfSimulationWorker>,
    ) {
        if !self.wait_at_trial_boundary(id, &mut receiver).await {
            self.remove_control(id).await;
            return;
        }

        let simulation = match operations::get_simulation(&self.database, id).await {
            Ok(simulation) => simulation,
            Err(error) => {
                self.fail_simulation(id, message_of_operation(error)).await;
                self.remove_control(id).await;
                return;
            }
        };
        let configuration = simulation.configuration().clone();
        let mut executions = tokio::task::JoinSet::new();
        let mut dispatch_enabled = true;
        let mut no_pending_trials = false;
        let mut failure_message: Option<String> = None;

        loop {
            // Fill every free worker slot before waiting for a result. Each task owns
            // its worker lease, so the worker is returned to the pool only after its
            // trial response has been persisted by this coordinator.
            while dispatch_enabled && executions.len() < self.worker_pool.capacity() {
                if !self.is_dispatch_allowed(id, &receiver).await {
                    dispatch_enabled = false;
                    break;
                }
                match operations::has_pending_trial(&self.database, id).await {
                    Ok(true) => {}
                    Ok(false) => {
                        no_pending_trials = true;
                        dispatch_enabled = false;
                        break;
                    }
                    Err(error) => {
                        failure_message = Some(message_of_operation(error));
                        dispatch_enabled = false;
                        break;
                    }
                }

                let lease = match self.worker_pool.acquire().await {
                    Ok(lease) => lease,
                    Err(error) => {
                        if self.is_dispatch_allowed(id, &receiver).await {
                            failure_message = Some(error);
                        }
                        dispatch_enabled = false;
                        break;
                    }
                };
                let id_of_worker = lease.id().to_owned();
                let worker = lease.worker();
                // Register the process before claiming a trial. A cancellation racing
                // with the claim must be able to terminate this worker too.
                self.add_worker(id, &id_of_worker, Arc::clone(&worker))
                    .await;

                // Worker startup can take time. Recheck the lifecycle after acquiring
                // and registering the process so pause/stop/cancel does not claim work.
                if !self.is_dispatch_allowed(id, &receiver).await {
                    self.remove_worker(id, &id_of_worker).await;
                    drop(lease);
                    dispatch_enabled = false;
                    break;
                }

                let trial =
                    match operations::claim_next_pending_trial(&self.database, id, &id_of_worker)
                        .await
                    {
                        Ok(Some(trial)) => trial,
                        Ok(None) => {
                            self.remove_worker(id, &id_of_worker).await;
                            drop(lease);
                            no_pending_trials = true;
                            dispatch_enabled = false;
                            break;
                        }
                        Err(error) => {
                            self.remove_worker(id, &id_of_worker).await;
                            drop(lease);
                            if self.is_dispatch_allowed(id, &receiver).await {
                                failure_message = Some(message_of_operation(error));
                            }
                            dispatch_enabled = false;
                            break;
                        }
                    };

                let request = request_of_trial(id, &configuration, &trial);
                executions.spawn(async move {
                    let response =
                        execute_ludii_trial_on_blocking_pool(Arc::clone(&worker), request).await;
                    (trial.number(), id_of_worker, response, lease)
                });
            }

            if executions.is_empty() {
                break;
            }

            tokio::select! {
                joined = executions.join_next() => {
                    match joined {
                        Some(Ok((number_of_trial, id_of_worker, response, mut lease))) => {
                            self.remove_worker(id, &id_of_worker).await;
                            let is_cancelling = operations::get_simulation(&self.database, id)
                                .await
                                .is_ok_and(|simulation| {
                                    simulation.status() == StatusOfSimulation::Cancelling
                                });
                            if is_cancelling {
                                // A successful late response does not make a process
                                // reusable after force-cancellation terminated it.
                                lease.retire();
                            }
                            match response {
                                Ok(response) => match response.outcome {
                                    OutcomeOfLudiiTrialExecution::Completed { result } => {
                                        if let Err(error) = operations::finish_trial(
                                            &self.database,
                                            id,
                                            number_of_trial,
                                            StatusOfTrial::Completed,
                                            Some(result),
                                            None,
                                        ).await {
                                            failure_message
                                                .get_or_insert_with(|| message_of_operation(error));
                                        }
                                    }
                                    OutcomeOfLudiiTrialExecution::Truncated { result } => {
                                        if let Err(error) = operations::finish_trial(
                                            &self.database,
                                            id,
                                            number_of_trial,
                                            StatusOfTrial::Truncated,
                                            Some(result),
                                            None,
                                        ).await {
                                            failure_message
                                                .get_or_insert_with(|| message_of_operation(error));
                                        }
                                    }
                                    OutcomeOfLudiiTrialExecution::Failed { message_of_failure } => {
                                        let status_of_trial = if is_cancelling {
                                            StatusOfTrial::Cancelled
                                        } else {
                                            StatusOfTrial::Failed
                                        };
                                        if let Err(error) = operations::finish_trial(
                                            &self.database,
                                            id,
                                            number_of_trial,
                                            status_of_trial,
                                            None,
                                            Some(message_of_failure.clone()),
                                        ).await {
                                            failure_message
                                                .get_or_insert_with(|| message_of_operation(error));
                                        } else if !is_cancelling {
                                            failure_message.get_or_insert(message_of_failure);
                                        }
                                    }
                                },
                                Err(error) => {
                                    lease.retire();
                                    let message = error.to_string();
                                    let is_cancelling = operations::get_simulation(
                                        &self.database,
                                        id,
                                    )
                                    .await
                                    .is_ok_and(|simulation| {
                                        simulation.status() == StatusOfSimulation::Cancelling
                                    });
                                    let (status, failure) = if is_cancelling {
                                        (StatusOfTrial::Cancelled, None)
                                    } else {
                                        (StatusOfTrial::Failed, Some(message.clone()))
                                    };
                                    if let Err(persistence_error) = operations::finish_trial(
                                        &self.database,
                                        id,
                                        number_of_trial,
                                        status,
                                        None,
                                        failure,
                                    ).await {
                                        failure_message.get_or_insert_with(|| {
                                            message_of_operation(persistence_error)
                                        });
                                    } else if !is_cancelling {
                                        failure_message.get_or_insert(message);
                                    }
                                }
                            }
                            drop(lease);
                        }
                        Some(Err(error)) => {
                            // A task panic is unexpected. Stop claiming new trials and
                            // resolve any still-running records after other tasks drain.
                            failure_message.get_or_insert_with(|| {
                                format!("A trial execution task terminated unexpectedly: {error}")
                            });
                            dispatch_enabled = false;
                        }
                        None => break,
                    }
                }
                changed = receiver.changed() => {
                    if changed.is_err()
                        || *receiver.borrow() != DirectiveOfSimulationWorker::Continue
                    {
                        // Existing trials are drained below. No new work is claimed
                        // after a lifecycle directive has been observed.
                        dispatch_enabled = false;
                    }
                }
            }

            if failure_message.is_some() {
                dispatch_enabled = false;
            }
        }

        // A task panic or persistence failure can leave a running row without a
        // returned result. Resolve all such rows before finalizing the parent. A
        // cancellation/stop intent takes precedence over a concurrent worker error.
        let status_of_simulation = operations::get_simulation(&self.database, id)
            .await
            .map(|simulation| simulation.status());
        if status_of_simulation
            .as_ref()
            .is_ok_and(|status| *status == StatusOfSimulation::Cancelling)
        {
            self.finish_running_trials(
                id,
                StatusOfTrial::Cancelled,
                "The trial was interrupted by simulation cancellation.",
            )
            .await;
            self.finish_cancel(id).await;
        } else if status_of_simulation
            .as_ref()
            .is_ok_and(|status| *status == StatusOfSimulation::Stopping)
        {
            self.finish_running_trials(
                id,
                StatusOfTrial::Failed,
                "The trial was interrupted while stopping the simulation.",
            )
            .await;
            self.finish_stop(id).await;
        } else if let Some(message) = failure_message {
            self.finish_running_trials(id, StatusOfTrial::Failed, &message)
                .await;
            self.fail_simulation(id, message).await;
        } else if !self.wait_at_trial_boundary(id, &mut receiver).await {
            // Pause, stop and cancel are acknowledged only after every active trial
            // has drained. The global scheduler can safely activate its FIFO head.
        } else if no_pending_trials {
            if let Err(error) = operations::transition_simulation(
                &self.database,
                id,
                EventOfSimulationLifecycle::Complete,
                None,
            )
            .await
            {
                self.fail_simulation(id, message_of_operation(error)).await;
            }
        } else {
            self.fail_simulation(
                id,
                "Trial dispatch ended before all requested trials were claimed.".to_owned(),
            )
            .await;
        }

        self.remove_control(id).await;
    }

    pub(super) async fn is_dispatch_allowed(
        &self,
        id: IdOfSimulation,
        receiver: &watch::Receiver<DirectiveOfSimulationWorker>,
    ) -> bool {
        if *receiver.borrow() != DirectiveOfSimulationWorker::Continue {
            return false;
        }
        operations::get_simulation(&self.database, id)
            .await
            .is_ok_and(|simulation| simulation.status() == StatusOfSimulation::Running)
    }

    /// Acknowledges lifecycle directives only at trial boundaries. A pause drains
    /// the current simulation run and returns control to the global queue scheduler;
    /// resume will enqueue it at the FIFO tail and may reuse a live pooled worker.
    pub(super) async fn wait_at_trial_boundary(
        &self,
        id: IdOfSimulation,
        receiver: &mut watch::Receiver<DirectiveOfSimulationWorker>,
    ) -> bool {
        let directive = *receiver.borrow_and_update();
        let status = match operations::get_simulation(&self.database, id).await {
            Ok(simulation) => simulation.status(),
            Err(error) => {
                self.fail_simulation(id, message_of_operation(error)).await;
                return false;
            }
        };

        match status {
            StatusOfSimulation::Cancelling => {
                self.finish_cancel(id).await;
                false
            }
            StatusOfSimulation::Stopping => {
                self.finish_stop(id).await;
                false
            }
            StatusOfSimulation::Pausing => {
                if operations::transition_simulation(
                    &self.database,
                    id,
                    EventOfSimulationLifecycle::AcknowledgePause,
                    None,
                )
                .await
                .is_err()
                {
                    self.fail_simulation(id, "Could not acknowledge simulation pause.".to_owned())
                        .await;
                }
                false
            }
            StatusOfSimulation::Running => match directive {
                DirectiveOfSimulationWorker::Continue => true,
                DirectiveOfSimulationWorker::Pause => {
                    self.fail_simulation(
                        id,
                        "Pause was requested without a persisted pausing state.".to_owned(),
                    )
                    .await;
                    false
                }
                DirectiveOfSimulationWorker::Stop => {
                    self.finish_stop(id).await;
                    false
                }
                DirectiveOfSimulationWorker::Cancel => {
                    self.finish_cancel(id).await;
                    false
                }
            },
            _ => false,
        }
    }

    pub(super) async fn finish_running_trials(
        &self,
        id: IdOfSimulation,
        status: StatusOfTrial,
        message: &str,
    ) {
        match operations::list_trials_of_simulation(&self.database, id).await {
            Ok(trials) => {
                for trial in trials
                    .into_iter()
                    .filter(|trial| trial.status() == StatusOfTrial::Running)
                {
                    if let Err(error) = operations::finish_trial(
                        &self.database,
                        id,
                        trial.number(),
                        status,
                        None,
                        Some(message.to_owned()),
                    )
                    .await
                    {
                        tracing::error!(
                            simulation_id = %id,
                            trial_number = trial.number(),
                            %error,
                            "Could not resolve an interrupted running trial"
                        );
                    }
                }
            }
            Err(error) => tracing::error!(
                simulation_id = %id,
                %error,
                "Could not load trials while resolving interrupted execution"
            ),
        }
    }

    pub(super) async fn finish_stop(&self, id: IdOfSimulation) {
        self.finish_requested_terminal_state(id).await;
    }

    pub(super) async fn finish_cancel(&self, id: IdOfSimulation) {
        self.finish_requested_terminal_state(id).await;
    }

    /// Finalizes whichever user-requested terminal transition is currently
    /// persisted. A stop and cancel can race while active trials are draining;
    /// always reload state after a failed optimistic transition so the later
    /// committed intent is not stranded behind the global execution lease.
    pub(super) async fn finish_requested_terminal_state(&self, id: IdOfSimulation) {
        const MAXIMUM_ATTEMPTS: usize = 3;
        for _ in 0..MAXIMUM_ATTEMPTS {
            let simulation = match operations::get_simulation(&self.database, id).await {
                Ok(simulation) => simulation,
                Err(error) => {
                    tracing::error!(
                        simulation_id = %id,
                        %error,
                        "Could not load simulation while finalizing its lifecycle"
                    );
                    return;
                }
            };
            let event = match simulation.status() {
                StatusOfSimulation::Stopping => EventOfSimulationLifecycle::FinishStop,
                StatusOfSimulation::Cancelling => EventOfSimulationLifecycle::FinishCancel,
                _ => return,
            };
            match operations::transition_simulation(&self.database, id, event, None).await {
                Ok(_) => return,
                Err(error) => {
                    // RequestStop/RequestCancel may have won the race after the
                    // status read. Reload and finalize the now-current intent.
                    tracing::debug!(
                        simulation_id = %id,
                        %error,
                        "Retrying terminal finalization after a concurrent lifecycle change"
                    );
                }
            }
        }
        tracing::error!(
            simulation_id = %id,
            "Could not finalize the requested stop/cancel state after concurrent lifecycle changes"
        );
    }

    pub(super) async fn fail_simulation(&self, id: IdOfSimulation, message: String) {
        const MAXIMUM_ATTEMPTS: usize = 3;
        for _ in 0..MAXIMUM_ATTEMPTS {
            let simulation = match operations::get_simulation(&self.database, id).await {
                Ok(simulation) => simulation,
                Err(error) => {
                    tracing::error!(
                        simulation_id = %id,
                        %error,
                        "Could not load simulation while recording execution failure"
                    );
                    return;
                }
            };
            match simulation.status() {
                StatusOfSimulation::Cancelling | StatusOfSimulation::Stopping => {
                    self.finish_requested_terminal_state(id).await;
                    return;
                }
                status if status.is_terminal() => return,
                _ => {}
            }
            match operations::transition_simulation(
                &self.database,
                id,
                EventOfSimulationLifecycle::Fail,
                Some(message.clone()),
            )
            .await
            {
                Ok(_) => return,
                Err(error) => {
                    // A stop or cancel request can commit after the status read.
                    // Re-read before choosing the terminal transition so explicit
                    // user intent takes precedence over a concurrent worker failure.
                    tracing::debug!(
                        simulation_id = %id,
                        %error,
                        "Retrying failure finalization after a concurrent lifecycle change"
                    );
                }
            }
        }
        tracing::error!(
            simulation_id = %id,
            "Could not finalize failed simulation after concurrent lifecycle changes"
        );
    }
}

fn request_of_trial(
    id_of_simulation: IdOfSimulation,
    configuration: &ConfigurationOfSimulation,
    trial: &Trial,
) -> RequestToExecuteLudiiTrial {
    let assignments = configuration
        .assignments
        .iter()
        .map(|assignment| AgentForTrial {
            number_of_player: assignment.number_of_player,
            slot_of_agent: assignment.slot_of_agent,
            registered_agent_name: assignment.registered_agent_name.clone(),
            configuration: ConfigurationOfAgentForTrial::from(&assignment.configuration),
            seed: derive_seed_of_trial(
                configuration.master_seed,
                trial.number(),
                PurposeOfTrialSeed::Agent {
                    slot_of_agent: assignment.slot_of_agent,
                },
            ),
        })
        .collect();
    // Assignment validation guarantees one assignment for every contiguous player number.
    let count_of_players = u32::try_from(configuration.assignments.len())
        .expect("validated assignments fit the supported player count");

    RequestToExecuteLudiiTrial {
        id_of_simulation,
        id_of_trial: *trial.id(),
        number_of_trial: trial.number(),
        expected_ludii_version: configuration.version_of_ludii.clone(),
        expected_java_version: configuration.version_of_java.clone(),
        content_of_source: configuration.variant.content_of_source.clone(),
        settings_of_options: configuration.variant.options_in_effect.clone(),
        seed_of_game: derive_seed_of_trial(
            configuration.master_seed,
            trial.number(),
            PurposeOfTrialSeed::Game,
        ),
        seed_of_playout: derive_seed_of_trial(
            configuration.master_seed,
            trial.number(),
            PurposeOfTrialSeed::Playout,
        ),
        max_turns_per_player: configuration.max_turns_per_player,
        mappings_of_players_to_agents_at_initialization: (1..=count_of_players)
            .map(|number_of_player| MappingOfPlayerToAgent {
                number_of_player,
                slot_of_agent: number_of_player,
            })
            .collect(),
        assignments,
    }
}
