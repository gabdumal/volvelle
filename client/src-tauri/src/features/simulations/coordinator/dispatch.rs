use sha2::{Digest, Sha256};

use super::*;
use crate::infrastructure::backend_validation_trace::{
    CoordinatorTraceEvent, record_coordinator_event,
};
use crate::integrations::ludii_simulation::ConfigurationOfAgentForTrial;

const FINGERPRINT_OF_CONCURRENT_TIC_TAC_TOE_SOURCE: &str =
    "1f830055ae5e7b15205c10a8224202046c2b7c9c7a69023cf7bfc18e2cac30ab";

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
        let mut receiver_of_adaptive_admission = self.adaptive_trial_admission.subscribe();
        let failure_message = (self.runtime_supervisor.execution_slot_capacity() == 0).then(|| {
            self.memory_admission.as_ref().map_or_else(
                || "No simulation execution slots are configured.".to_owned(),
                |admission| admission.message_when_ludii_runtime_is_not_admissible(),
            )
        });
        let mut dispatch_enabled = failure_message.is_none();
        let mut failure_message = failure_message;

        loop {
            // Fill every currently available slot before waiting for a result. Workloads
            // not certified for concurrency use one exclusive logical slot in this same JVM.
            while dispatch_enabled
                && executions.len()
                    < execution_concurrency_limit(
                        *receiver_of_adaptive_admission.borrow(),
                        is_eligible_for_same_runtime_concurrency(&configuration),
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
                        *receiver_of_adaptive_admission.borrow(),
                        is_eligible_for_same_runtime_concurrency(&configuration),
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
                    let response =
                        execute_ludii_trial_on_blocking_pool(Arc::clone(&worker), request).await;
                    (
                        number_of_trial,
                        id_of_trial,
                        id_of_attempt,
                        id_of_runtime_instance,
                        slot_index,
                        response,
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
                                *receiver_of_adaptive_admission.borrow_and_update();
                            if current_admission_capacity == 0 {
                                // Sustained pressure can temporarily close admission entirely.
                                // Keep the Simulation lease but hold no trial/process slot while
                                // waiting for memory recovery or a lifecycle directive.
                                tokio::select! {
                                    changed = receiver_of_adaptive_admission.changed() => {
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
                changed = receiver_of_adaptive_admission.changed() => {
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

/// Mirrors the Kotlin adapter's deliberately narrow same-runtime allowlist. This Rust-side
/// classification limits unverified workloads to one slot; Kotlin independently validates
/// the request and compiled Ludii Game before allowing overlap.
fn execution_concurrency_limit(
    effective_slot_capacity: usize,
    is_concurrent_workload: bool,
) -> usize {
    if is_concurrent_workload {
        effective_slot_capacity
    } else {
        effective_slot_capacity.min(1)
    }
}

pub(super) fn is_eligible_for_same_runtime_concurrency(
    configuration: &ConfigurationOfSimulation,
) -> bool {
    if !configuration.variant.selections.is_empty()
        || configuration.assignments.len() != 2
        || !configuration.assignments.iter().all(|assignment| {
            assignment.registered_agent_name == "Random"
                && assignment.slot_of_agent == assignment.number_of_player
        })
        || !configuration
            .assignments
            .iter()
            .any(|assignment| assignment.number_of_player == 1)
        || !configuration
            .assignments
            .iter()
            .any(|assignment| assignment.number_of_player == 2)
    {
        return false;
    }

    let normalized_source = configuration
        .variant
        .content_of_source
        .replace("\r\n", "\n")
        .replace('\r', "\n");
    let fingerprint = Sha256::digest(normalized_source.as_bytes());
    let fingerprint = fingerprint
        .iter()
        .map(|byte| format!("{byte:02x}"))
        .collect::<String>();
    fingerprint == FINGERPRINT_OF_CONCURRENT_TIC_TAC_TOE_SOURCE
}

#[cfg(test)]
mod tests {
    use crate::{
        features::simulations::model::{
            AssessmentOfRandomSource, AssignmentOfAgentToPlayer, ConfigurationOfAgent,
            ConfigurationOfSimulation, SeedabilityOfRandomSource, SnapshotOfVariant, Trial,
        },
        shared::domain::ids::{IdOfSimulation, IdOfVariant},
    };

    use super::{is_eligible_for_same_runtime_concurrency, request_of_trial};

    const SOURCE_OF_REVIEWED_TIC_TAC_TOE: &str = include_str!(concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/../../ludii-service/modules/test-fixtures/src/main/resources/games/Tic-Tac-Toe.lud"
    ));

    fn assignment(number_of_player: u32, slot_of_agent: u32) -> AssignmentOfAgentToPlayer {
        AssignmentOfAgentToPlayer {
            number_of_player,
            slot_of_agent,
            registered_agent_name: "Random".to_owned(),
            configuration: ConfigurationOfAgent::default(),
            defaults_of_agent: crate::features::simulations::model::DefaultsOfAgent {
                max_seconds_per_move: None,
                max_iterations_per_move: None,
                max_search_depth_per_move: None,
                leniency: None,
            },
            assessment_of_randomness: AssessmentOfRandomSource {
                seedability: SeedabilityOfRandomSource::NotGuaranteed,
                details: Vec::new(),
            },
        }
    }

    fn configuration(assignments: Vec<AssignmentOfAgentToPlayer>) -> ConfigurationOfSimulation {
        ConfigurationOfSimulation {
            variant: SnapshotOfVariant {
                id: IdOfVariant::new_v4(),
                content_of_source: SOURCE_OF_REVIEWED_TIC_TAC_TOE.to_owned(),
                fingerprint_of_source_content: String::new(),
                fingerprint: String::new(),
                selections: Vec::new(),
            },
            count_of_trials_requested: 2,
            max_turns_per_player: None,
            assignments,
            assessment_of_game_randomness: AssessmentOfRandomSource {
                seedability: SeedabilityOfRandomSource::Guaranteed,
                details: Vec::new(),
            },
            version_of_ludii: "1.3.14".to_owned(),
            version_of_java: "25".to_owned(),
        }
    }

    #[test]
    fn trial_request_uses_the_exact_persisted_game_seed() {
        let configuration = configuration(vec![assignment(1, 1), assignment(2, 2)]);
        let id_of_simulation = IdOfSimulation::new_v4();
        let persisted_seed = i64::MIN + 17;
        let trial = Trial::build(id_of_simulation, 1, persisted_seed).unwrap();

        let request = request_of_trial(id_of_simulation, &configuration, &trial);

        assert_eq!(request.seed_of_game, persisted_seed);
    }

    #[test]
    fn shares_only_the_exact_reviewed_two_player_random_assignment() {
        let configuration = configuration(vec![assignment(1, 1), assignment(2, 2)]);
        assert!(is_eligible_for_same_runtime_concurrency(&configuration));
    }

    #[test]
    fn rejects_duplicate_or_missing_player_positions_from_the_shared_jvm_allowlist() {
        let configuration = configuration(vec![assignment(1, 1), assignment(1, 1)]);
        assert!(!is_eligible_for_same_runtime_concurrency(&configuration));
    }

    #[test]
    fn rejects_assignments_that_do_not_match_their_player_slots() {
        let configuration = configuration(vec![assignment(1, 2), assignment(2, 1)]);
        assert!(!is_eligible_for_same_runtime_concurrency(&configuration));
    }
}
