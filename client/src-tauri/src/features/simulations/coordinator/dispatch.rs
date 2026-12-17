use std::time::Duration;

use crate::integrations::ludii_simulation::ConfigurationOfAgentForTrial;

use super::*;
use crate::infrastructure::backend_validation_trace::{
    CoordinatorTraceEvent, record_coordinator_event,
};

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
        // Runtime admission is resource-driven, not gated by benchmark certification.
        // The exact workload catalogue remains a benchmark fixture and does not decide
        // how many trials a user's Simulation may execute concurrently.
        let maximum_execution_slot_capacity = self.runtime_supervisor.execution_slot_capacity();
        let mut executions = tokio::task::JoinSet::new();
        let mut receiver_of_memory_safety_admission = self.memory_safety_admission.subscribe();
        let failure_message = (self.runtime_supervisor.execution_slot_capacity() == 0).then(|| {
            self.memory_admission.as_ref().map_or_else(
                || "No simulation execution slots are configured.".to_owned(),
                |admission| admission.message_when_ludii_runtime_is_not_admissible(),
            )
        });
        let mut dispatch_enabled = failure_message.is_none();
        let mut failure_message = failure_message;

        loop {
            // Fill every available resource-admitted slot before waiting for a result.
            // The Kotlin executor creates isolated mutable Ludii state for each trial.
            while dispatch_enabled
                && executions.len()
                    < execution_concurrency_limit(
                        *receiver_of_memory_safety_admission.borrow(),
                        maximum_execution_slot_capacity,
                    )
            {
                if !self.is_dispatch_allowed(id, &receiver).await {
                    dispatch_enabled = false;
                    break;
                }
                match operations::has_pending_trial(&self.database, id).await {
                    Ok(true) => {}
                    Ok(false) => {
                        dispatch_enabled = false;
                        break;
                    }
                    Err(error) => {
                        failure_message = Some(message_of_operation(error));
                        dispatch_enabled = false;
                        break;
                    }
                }

                let lease = match self.runtime_supervisor.try_acquire().await {
                    Ok(Some(lease)) => lease,
                    Ok(None) => {
                        // Persist completed results before trying to fill the next slot.
                        break;
                    }
                    Err(error) => {
                        if self.is_dispatch_allowed(id, &receiver).await {
                            failure_message = Some(error);
                        }
                        dispatch_enabled = false;
                        break;
                    }
                };
                let id_of_runtime_instance = lease.id().to_owned();
                let slot_index = lease.slot_index();
                record_coordinator_event(CoordinatorTraceEvent {
                    event_type: "lease_acquired",
                    simulation_id: Some(&id.to_string()),
                    trial_id: None,
                    trial_index: None,
                    attempt_id: None,
                    runtime_instance_id: Some(&id_of_runtime_instance),
                    slot_index: Some(slot_index),
                    outcome: None,
                });
                let worker = lease.worker();
                // Worker startup can take time. Recheck the lifecycle after acquiring
                // the process so a pause request does not claim additional work.
                if !self.is_dispatch_allowed(id, &receiver).await {
                    drop(lease);
                    dispatch_enabled = false;
                    break;
                }
                // Memory pressure may have changed while a JVM was starting. Recheck
                // immediately before the durable trial claim so no new work slips past
                // a newly reduced admission ceiling.
                if executions.len()
                    >= execution_concurrency_limit(
                        *receiver_of_memory_safety_admission.borrow(),
                        maximum_execution_slot_capacity,
                    )
                {
                    drop(lease);
                    break;
                }

                let claim = match self
                    .claim_next_pending_trial_and_publish(
                        id,
                        configuration.variant.id,
                        &id_of_runtime_instance,
                        lease.slot_index(),
                    )
                    .await
                {
                    Ok(Some(claim)) => claim,
                    Ok(None) => {
                        drop(lease);
                        dispatch_enabled = false;
                        break;
                    }
                    Err(error) => {
                        drop(lease);
                        if self.is_dispatch_allowed(id, &receiver).await {
                            failure_message = Some(message_of_operation(error));
                        }
                        dispatch_enabled = false;
                        break;
                    }
                };

                let trial = claim.trial;
                let id_of_trial = *trial.id();
                let number_of_trial = trial.number();
                let id_of_attempt = claim.id_of_attempt;
                record_coordinator_event(CoordinatorTraceEvent {
                    event_type: "request_dispatched",
                    simulation_id: Some(&id.to_string()),
                    trial_id: Some(&id_of_trial.to_string()),
                    trial_index: Some(number_of_trial),
                    attempt_id: Some(&id_of_attempt.to_string()),
                    runtime_instance_id: Some(&id_of_runtime_instance),
                    slot_index: Some(slot_index),
                    outcome: None,
                });
                let request = request_of_trial(id, &configuration, &trial);
                executions.spawn(async move {
                    let (response, execution_duration) =
                        match execute_ludii_trial_on_blocking_pool_with_duration(
                            Arc::clone(&worker),
                            request,
                        )
                        .await
                        {
                            Ok((response, duration)) => (Ok(response), duration),
                            Err(error) => (Err(error), Duration::ZERO),
                        };
                    (
                        number_of_trial,
                        id_of_trial,
                        id_of_attempt,
                        id_of_runtime_instance,
                        slot_index,
                        response,
                        execution_duration,
                        lease,
                    )
                });
            }

            if executions.is_empty() {
                if dispatch_enabled {
                    match operations::has_pending_trial(&self.database, id).await {
                        Ok(false) => break,
                        Ok(true) => {
                            let current_admission_capacity =
                                *receiver_of_memory_safety_admission.borrow_and_update();
                            if current_admission_capacity == 0 {
                                // Memory safety pressure can temporarily close admission entirely.
                                // Keep the Simulation lease but hold no trial/process slot while
                                // waiting for memory recovery or a lifecycle directive.
                                tokio::select! {
                                    changed = receiver_of_memory_safety_admission.changed() => {
                                        if changed.is_err() {
                                            dispatch_enabled = false;
                                        }
                                    }
                                    changed = receiver.changed() => {
                                        if changed.is_err()
                                            || *receiver.borrow() != DirectiveOfSimulationWorker::Continue
                                        {
                                            dispatch_enabled = false;
                                        }
                                    }
                                }
                                continue;
                            }
                            break;
                        }
                        Err(error) => {
                            failure_message = Some(message_of_operation(error));
                            break;
                        }
                    }
                } else {
                    break;
                }
            }

            tokio::select! {
                joined = executions.join_next() => {
                    match joined {
                        Some(Ok((
                            number_of_trial,
                            id_of_trial,
                            id_of_attempt,
                            id_of_runtime_instance,
                            slot_index,
                            response,
                            execution_duration,
                            lease,
                        ))) => {
                            let response_outcome = match &response {
                                Ok(response) => match &response.outcome {
                                    OutcomeOfLudiiTrialExecution::Completed { .. } => "completed",
                                    OutcomeOfLudiiTrialExecution::Truncated { .. } => "truncated",
                                    OutcomeOfLudiiTrialExecution::Failed { .. } => "failed",
                                },
                                Err(_) => "transport_failed",
                            };
                            let response_was_successful =
                                matches!(response_outcome, "completed" | "truncated");
                            record_coordinator_event(CoordinatorTraceEvent {
                                event_type: "response_received",
                                simulation_id: Some(&id.to_string()),
                                trial_id: Some(&id_of_trial.to_string()),
                                trial_index: Some(number_of_trial),
                                attempt_id: Some(&id_of_attempt.to_string()),
                                runtime_instance_id: Some(&id_of_runtime_instance),
                                slot_index: Some(slot_index),
                                outcome: Some(response_outcome),
                            });
                            record_coordinator_event(CoordinatorTraceEvent {
                                event_type: "persistence_started",
                                simulation_id: Some(&id.to_string()),
                                trial_id: Some(&id_of_trial.to_string()),
                                trial_index: Some(number_of_trial),
                                attempt_id: Some(&id_of_attempt.to_string()),
                                runtime_instance_id: Some(&id_of_runtime_instance),
                                slot_index: Some(slot_index),
                                outcome: None,
                            });
                            let mut persistence_succeeded = true;
                            match response {
                                Ok(response) => match response.outcome {
                                    OutcomeOfLudiiTrialExecution::Completed { result } => {
                                        if let Err(error) = self
                                            .finish_trial_and_publish(UpdateOfTrialExecution {
                                                id_of_simulation: id,
                                                id_of_variant: Some(configuration.variant.id),
                                                id_of_attempt,
                                                number_of_trial,
                                                status: StatusOfTrial::Completed,
                                                result: Some(result),
                                                message_of_failure: None,
                                            })
                                            .await
                                        {
                                            persistence_succeeded = false;
                                            failure_message
                                                .get_or_insert_with(|| message_of_operation(error));
                                        }
                                    }
                                    OutcomeOfLudiiTrialExecution::Truncated { result } => {
                                        if let Err(error) = self
                                            .finish_trial_and_publish(UpdateOfTrialExecution {
                                                id_of_simulation: id,
                                                id_of_variant: Some(configuration.variant.id),
                                                id_of_attempt,
                                                number_of_trial,
                                                status: StatusOfTrial::Truncated,
                                                result: Some(result),
                                                message_of_failure: None,
                                            })
                                            .await
                                        {
                                            persistence_succeeded = false;
                                            failure_message
                                                .get_or_insert_with(|| message_of_operation(error));
                                        }
                                    }
                                    OutcomeOfLudiiTrialExecution::Failed { message_of_failure } => {
                                        if let Err(error) = self
                                            .finish_trial_and_publish(UpdateOfTrialExecution {
                                                id_of_simulation: id,
                                                id_of_variant: Some(configuration.variant.id),
                                                id_of_attempt,
                                                number_of_trial,
                                                status: StatusOfTrial::Failed,
                                                result: None,
                                                message_of_failure: Some(message_of_failure.clone()),
                                            })
                                            .await
                                        {
                                            persistence_succeeded = false;
                                            failure_message
                                                .get_or_insert_with(|| message_of_operation(error));
                                        } else {
                                            failure_message.get_or_insert(message_of_failure);
                                        }
                                    }
                                },
                                Err(error) => {
                                    lease.retire();
                                    let message = error.to_string();
                                    if let Err(persistence_error) = self
                                        .finish_trial_and_publish(UpdateOfTrialExecution {
                                            id_of_simulation: id,
                                            id_of_variant: Some(configuration.variant.id),
                                            id_of_attempt,
                                            number_of_trial,
                                            status: StatusOfTrial::Failed,
                                            result: None,
                                            message_of_failure: Some(message.clone()),
                                        })
                                        .await
                                    {
                                        persistence_succeeded = false;
                                        failure_message.get_or_insert_with(|| {
                                            message_of_operation(persistence_error)
                                        });
                                    } else {
                                        failure_message.get_or_insert(message);
                                    }
                                }
                            }
                            record_coordinator_event(CoordinatorTraceEvent {
                                event_type: "persistence_completed",
                                simulation_id: Some(&id.to_string()),
                                trial_id: Some(&id_of_trial.to_string()),
                                trial_index: Some(number_of_trial),
                                attempt_id: Some(&id_of_attempt.to_string()),
                                runtime_instance_id: Some(&id_of_runtime_instance),
                                slot_index: Some(slot_index),
                                outcome: Some(if persistence_succeeded { "committed" } else { "failed" }),
                            });
                            if persistence_succeeded && response_was_successful {
                                tracing::trace!(
                                    simulation_id = %id,
                                    trial_id = %id_of_trial,
                                    execution_duration_ms = execution_duration.as_secs_f64() * 1_000.0,
                                    "Recorded trial execution duration for performance diagnostics"
                                );
                            }
                            drop(lease);
                            record_coordinator_event(CoordinatorTraceEvent {
                                event_type: "slot_released",
                                simulation_id: Some(&id.to_string()),
                                trial_id: Some(&id_of_trial.to_string()),
                                trial_index: Some(number_of_trial),
                                attempt_id: Some(&id_of_attempt.to_string()),
                                runtime_instance_id: Some(&id_of_runtime_instance),
                                slot_index: Some(slot_index),
                                outcome: None,
                            });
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
                changed = receiver_of_memory_safety_admission.changed() => {
                    if changed.is_err() {
                        dispatch_enabled = false;
                    }
                    // A lower limit stops additional claims on the next pass. A higher
                    // limit wakes the dispatcher so it can fill newly restored capacity.
                }
            }

            if failure_message.is_some() {
                dispatch_enabled = false;
            }
        }

        // A task panic or persistence failure can leave a running row without a
        // returned result. Resolve such rows before finalizing the parent.
        if let Some(message) = failure_message {
            self.finish_running_trials(
                id,
                configuration.variant.id,
                StatusOfTrial::Failed,
                &message,
            )
            .await;
            self.fail_simulation(id, message).await;
        } else {
            // Completion wins a race with Pause once every trial has been resolved.
            // Otherwise, a persisted pause is acknowledged only after all in-flight
            // trial RPCs have returned and their results have committed.
            match operations::has_pending_trial(&self.database, id).await {
                Ok(false) => {
                    if let Err(error) = self
                        .transition_simulation_and_publish(
                            id,
                            EventOfSimulationLifecycle::Complete,
                            None,
                        )
                        .await
                    {
                        self.fail_simulation(id, message_of_operation(error)).await;
                    }
                }
                Ok(true) => {
                    if self.wait_at_trial_boundary(id, &mut receiver).await {
                        self.fail_simulation(
                            id,
                            "Trial dispatch ended before all requested trials were claimed."
                                .to_owned(),
                        )
                        .await;
                    }
                }
                Err(error) => self.fail_simulation(id, message_of_operation(error)).await,
            }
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
    /// resume will enqueue it at the FIFO tail and may reuse the live runtime generation.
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
            StatusOfSimulation::Pausing => {
                if let Err(error) = self
                    .transition_simulation_and_publish(
                        id,
                        EventOfSimulationLifecycle::AcknowledgePause,
                        None,
                    )
                    .await
                {
                    self.fail_simulation(
                        id,
                        format!("Could not acknowledge simulation pause: {error}"),
                    )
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
            },
            _ => false,
        }
    }

    pub(super) async fn finish_running_trials(
        &self,
        id: IdOfSimulation,
        id_of_variant: IdOfVariant,
        status: StatusOfTrial,
        message: &str,
    ) {
        match operations::list_running_trial_attempts(&self.database, id).await {
            Ok(attempts) => {
                for attempt in attempts {
                    if let Err(error) = self
                        .finish_trial_and_publish(UpdateOfTrialExecution {
                            id_of_simulation: id,
                            id_of_variant: Some(id_of_variant),
                            id_of_attempt: attempt.id_of_attempt,
                            number_of_trial: attempt.number_of_trial,
                            status,
                            result: None,
                            message_of_failure: Some(message.to_owned()),
                        })
                        .await
                    {
                        tracing::error!(
                            simulation_id = %id,
                            trial_number = attempt.number_of_trial,
                            attempt_id = %attempt.id_of_attempt,
                            %error,
                            "Could not resolve an interrupted running trial attempt"
                        );
                    }
                }
            }
            Err(error) => tracing::error!(
                simulation_id = %id,
                %error,
                "Could not load running trial attempts while resolving interrupted execution"
            ),
        }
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
            if simulation.status().is_terminal() {
                return;
            }
            match self
                .transition_simulation_and_publish(
                    id,
                    EventOfSimulationLifecycle::Fail,
                    Some(message.clone()),
                )
                .await
            {
                Ok(_) => return,
                Err(error) => {
                    // A concurrent lifecycle transition may have changed the status;
                    // reload before retrying so the domain transition remains authoritative.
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
        selections: configuration.variant.selections.clone(),
        seed_of_game: trial.seed_of_game(),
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

/// Clamps a Simulation's active work to the global resource-admitted slot pool.
/// Workload certification is intentionally not part of normal application admission.
fn execution_concurrency_limit(
    effective_slot_capacity: usize,
    maximum_execution_slot_capacity: usize,
) -> usize {
    effective_slot_capacity.min(maximum_execution_slot_capacity)
}

#[cfg(test)]
mod tests {
    use std::path::PathBuf;

    use crate::{
        features::simulations::model::{
            AssessmentOfRandomSource, AssignmentOfAgentToPlayer, ConfigurationOfAgent,
            ConfigurationOfSimulation, DefaultsOfAgent, SeedabilityOfRandomSource,
            SnapshotOfVariant, Trial,
        },
        features::variants::materialization::SelectionOfOption,
        shared::domain::ids::{IdOfSimulation, IdOfVariant},
    };

    use super::{execution_concurrency_limit, request_of_trial};

    const CANONICAL_WORKLOAD_CATALOGUE: &str = include_str!(concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/../../scripts/backend-validation/workload-catalogue.json"
    ));

    fn reviewed_profiles() -> Vec<ConfigurationOfSimulation> {
        let campaign: serde_json::Value =
            serde_json::from_str(CANONICAL_WORKLOAD_CATALOGUE).expect("canonical benchmark JSON");
        let repository_root = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../..");
        campaign["workloads"]
            .as_array()
            .expect("canonical workload profiles")
            .iter()
            .map(|profile| {
                let source_path = repository_root.join(
                    profile["sourcePath"]
                        .as_str()
                        .expect("workload source path"),
                );
                let content_of_source =
                    std::fs::read_to_string(source_path).expect("reviewed game fixture");
                let selections: Vec<SelectionOfOption> =
                    serde_json::from_value(profile["optionSelections"].clone())
                        .expect("workload Option selections");
                let assignments = profile["assignments"]
                    .as_array()
                    .expect("workload assignments")
                    .iter()
                    .map(|assignment| {
                        let defaults: DefaultsOfAgent =
                            serde_json::from_value(assignment["defaults"].clone())
                                .expect("inspected agent defaults");
                        let configuration: ConfigurationOfAgent =
                            serde_json::from_value(assignment["configuration"].clone())
                                .expect("agent configuration");
                        AssignmentOfAgentToPlayer {
                            number_of_player: assignment["numberOfPlayer"]
                                .as_u64()
                                .expect("player number")
                                as u32,
                            slot_of_agent: assignment["numberOfPlayer"]
                                .as_u64()
                                .expect("player slot")
                                as u32,
                            registered_agent_name: assignment["registeredAgentName"]
                                .as_str()
                                .expect("agent name")
                                .to_owned(),
                            configuration,
                            defaults_of_agent: defaults,
                            assessment_of_randomness: AssessmentOfRandomSource {
                                seedability: SeedabilityOfRandomSource::NotGuaranteed,
                                details: assignment["randomnessDetails"]
                                    .as_array()
                                    .expect("agent randomness details")
                                    .iter()
                                    .map(|detail| detail.as_str().expect("detail").to_owned())
                                    .collect(),
                            },
                        }
                    })
                    .collect();
                let game_seedability = match profile["gameRandomnessSeedability"].as_str() {
                    Some("guaranteed") => SeedabilityOfRandomSource::Guaranteed,
                    Some("notGuaranteed") => SeedabilityOfRandomSource::NotGuaranteed,
                    _ => SeedabilityOfRandomSource::Unverified,
                };
                ConfigurationOfSimulation {
                    variant: SnapshotOfVariant {
                        id: IdOfVariant::new_v4(),
                        content_of_source,
                        fingerprint_of_source_content: String::new(),
                        fingerprint: String::new(),
                        selections,
                    },
                    count_of_trials_requested: 2,
                    max_turns_per_player: profile["maxTurnsPerPlayer"]
                        .as_i64()
                        .map(|value| value as i32),
                    assignments,
                    assessment_of_game_randomness: AssessmentOfRandomSource {
                        seedability: game_seedability,
                        details: profile["gameRandomnessDetails"]
                            .as_array()
                            .expect("game randomness details")
                            .iter()
                            .map(|detail| detail.as_str().expect("detail").to_owned())
                            .collect(),
                    },
                    version_of_ludii: profile["ludiiVersion"]
                        .as_str()
                        .expect("Ludii version")
                        .to_owned(),
                    version_of_java: "25".to_owned(),
                }
            })
            .collect()
    }

    #[test]
    fn trial_request_uses_the_exact_persisted_game_seed() {
        let configuration = reviewed_profiles()[0].clone();
        let id_of_simulation = IdOfSimulation::new_v4();
        let persisted_seed = i64::MIN + 17;
        let trial = Trial::build(id_of_simulation, 1, persisted_seed).unwrap();

        let request = request_of_trial(id_of_simulation, &configuration, &trial);

        assert_eq!(request.seed_of_game, persisted_seed);
    }

    #[test]
    fn effective_concurrency_is_clamped_only_by_the_global_resource_capacity() {
        assert_eq!(execution_concurrency_limit(10, 10), 10);
        assert_eq!(execution_concurrency_limit(12, 10), 10);
        assert_eq!(execution_concurrency_limit(8, 10), 8);
        assert_eq!(execution_concurrency_limit(0, 10), 0);
    }
}
