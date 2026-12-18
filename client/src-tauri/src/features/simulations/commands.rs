use std::{collections::BTreeSet, time::Instant};

use tauri::State;

use crate::{
    app::state::StateOfApp,
    infrastructure::database_changes::{EventOfSimulationDataChanged, ScopeOfSimulationDataChange},
    integrations::ludii::{DiscoveryOfLudiiAgentsForGame, LudiiRegisteredAgent, RuntimeOfLudii},
    shared::domain::ids::{IdOfSimulation, IdOfTrial, IdOfVariant, parse_typed_id},
};

use super::{
    coordinator::CoordinatorOfSimulations,
    dto::{
        LudiiAgentsForGame, RequestToCreateSimulation, RequestToUpdateSimulationAnnotations,
        ResponseOfSimulationCreation, ResponseOfSimulationDetails, ResponseOfSimulationLifecycle,
        ResponseOfSimulationQueueStatus, ResponseOfSimulationSummary, ResponseOfSimulationUpdate,
        ResponseOfTrialPage, SimulationInQueue, SimulationInVariantList,
    },
    errors::{CommandErrorOfSimulation, ErrorOfSimulationCommand},
    model::DefaultsOfAgent,
    operations::{self, AssessmentOfExecutionEnvironment, ErrorOfSimulationOperation},
    persistence,
};

/// Runs the synchronous JSON-RPC wait away from the async executor. The runtime's
/// stdout reader also runs on the async runtime and must remain schedulable while
/// `rpc_io::Call::wait_typed` blocks for the response.
async fn run_ludii_operation_on_blocking_pool<T, F>(
    name_of_operation: &'static str,
    operation: F,
) -> Result<T, ErrorOfSimulationCommand>
where
    T: Send + 'static,
    F: FnOnce() -> Result<T, ErrorOfSimulationCommand> + Send + 'static,
{
    let started_at = Instant::now();
    let result = tauri::async_runtime::spawn_blocking(operation).await;
    let elapsed_milliseconds = started_at.elapsed().as_millis() as u64;

    match result {
        Ok(Ok(value)) => {
            tracing::info!(
                operation = name_of_operation,
                elapsed_milliseconds = elapsed_milliseconds,
                "Ludii simulation operation completed on the blocking pool"
            );
            Ok(value)
        }
        Ok(Err(error)) => {
            tracing::warn!(
                operation = name_of_operation,
                elapsed_milliseconds = elapsed_milliseconds,
                error = ?error,
                "Ludii simulation operation failed"
            );
            Err(error)
        }
        Err(error) => {
            tracing::error!(
                operation = name_of_operation,
                elapsed_milliseconds = elapsed_milliseconds,
                error = ?error,
                "Ludii blocking task could not be joined"
            );
            Err(ErrorOfSimulationCommand::Coordinator(format!(
                "The blocking Ludii operation did not complete: {error}"
            )))
        }
    }
}

/// Returns the player count and compatible agent names required by the create form.
/// The richer discovery record stays inside Rust for create-time validation and snapshotting.
#[tauri::command]
pub async fn list_ludii_agents_for_variant(
    state: State<'_, StateOfApp>,
    ludii_runtime: State<'_, RuntimeOfLudii>,
    id_of_variant: String,
) -> Result<LudiiAgentsForGame, CommandErrorOfSimulation> {
    let id_of_variant = parse_id_of_variant(&id_of_variant)?;
    let variant = persistence::get_variant_snapshot(&state.workspace_database, id_of_variant)
        .await
        .map_err(|error| ErrorOfSimulationCommand::Operation(error.into()))?;

    let runtime = (*ludii_runtime).clone();
    let content_of_source = variant.content_of_source;
    let selections = variant.selections;

    run_ludii_operation_on_blocking_pool("simulation_creation_requirements", move || {
        let discovery = runtime
            .list_agents_for_game(&content_of_source, &selections)
            .map_err(ErrorOfSimulationCommand::RuntimeUnavailable)?;
        let count_of_players = u32::try_from(discovery.count_of_players).map_err(|_| {
            ErrorOfSimulationCommand::RuntimeUnavailable(format!(
                "Ludii reported an invalid player count: {}.",
                discovery.count_of_players
            ))
        })?;
        if count_of_players == 0 {
            return Err(ErrorOfSimulationCommand::RuntimeUnavailable(
                "Ludii reported a game with no players.".to_owned(),
            ));
        }

        Ok(LudiiAgentsForGame {
            count_of_players,
            registered_agent_names: discovery.registered_agent_names,
        })
    })
    .await
    .map_err(Into::into)
}

#[tauri::command]
pub async fn inspect_ludii_agents_for_variant(
    state: State<'_, StateOfApp>,
    ludii_runtime: State<'_, RuntimeOfLudii>,
    id_of_variant: String,
    registered_names: Vec<String>,
) -> Result<Vec<LudiiRegisteredAgent>, CommandErrorOfSimulation> {
    let id_of_variant = parse_id_of_variant(&id_of_variant)?;
    let variant = persistence::get_variant_snapshot(&state.workspace_database, id_of_variant)
        .await
        .map_err(|error| ErrorOfSimulationCommand::Operation(error.into()))?;
    let requested_names = unique_registered_agent_names(&registered_names);
    let runtime = (*ludii_runtime).clone();
    let content_of_source = variant.content_of_source;
    let selections = variant.selections;

    run_ludii_operation_on_blocking_pool("agent_inspection", move || {
        let discovery = runtime
            .list_agents_for_game(&content_of_source, &selections)
            .map_err(ErrorOfSimulationCommand::RuntimeUnavailable)?;
        ensure_agents_are_compatible(&discovery, &requested_names)?;

        runtime
            .inspect_agents(&requested_names)
            .map_err(ErrorOfSimulationCommand::RuntimeUnavailable)
    })
    .await
    .map_err(Into::into)
}

#[tauri::command]
pub async fn create_simulation(
    state: State<'_, StateOfApp>,
    ludii_runtime: State<'_, RuntimeOfLudii>,
    coordinator: State<'_, CoordinatorOfSimulations>,
    request: RequestToCreateSimulation,
) -> Result<ResponseOfSimulationCreation, CommandErrorOfSimulation> {
    let request = operations::RequestToCreateSimulation::try_from(request)
        .map_err(ErrorOfSimulationCommand::InvalidRequest)?;
    let id_of_variant = request.id_of_variant;
    let variant = persistence::get_variant_snapshot(&state.workspace_database, id_of_variant)
        .await
        .map_err(|error| ErrorOfSimulationCommand::Operation(error.into()))?;
    let requested_names = unique_registered_agent_names(
        &request
            .assignments
            .iter()
            .map(|assignment| assignment.registered_agent_name.clone())
            .collect::<Vec<_>>(),
    );
    let runtime = (*ludii_runtime).clone();
    let content_of_source = variant.content_of_source;
    let selections = variant.selections;
    let (runtime_agents, inspected_agents) =
        run_ludii_operation_on_blocking_pool("simulation_creation_preparation", move || {
            let runtime_agents = runtime
                .list_agents_for_game(&content_of_source, &selections)
                .map_err(ErrorOfSimulationCommand::RuntimeUnavailable)?;
            ensure_agents_are_compatible(&runtime_agents, &requested_names)?;
            let inspected_agents = runtime
                .inspect_agents(&requested_names)
                .map_err(ErrorOfSimulationCommand::RuntimeUnavailable)?;

            Ok((runtime_agents, inspected_agents))
        })
        .await?;

    let inspected_agents = inspected_agents
        .into_iter()
        .filter(|agent| agent.error.is_none())
        .collect::<Vec<_>>();
    let assessments_of_agents = inspected_agents
        .iter()
        .map(|agent| {
            (
                agent.registered_name.clone(),
                super::model::AssessmentOfRandomSource {
                    seedability: match agent.seedability.as_str() {
                        "GUARANTEED" => super::model::SeedabilityOfRandomSource::Guaranteed,
                        "NOT_GUARANTEED" => super::model::SeedabilityOfRandomSource::NotGuaranteed,
                        _ => super::model::SeedabilityOfRandomSource::Unverified,
                    },
                    details: vec![agent.seedability_details.clone()],
                },
            )
        })
        .collect();
    let defaults_of_agents = inspected_agents
        .into_iter()
        .map(|agent| {
            (
                agent.registered_name,
                DefaultsOfAgent {
                    max_seconds_per_move: agent.default_max_seconds_per_move,
                    max_iterations_per_move: agent.default_max_iterations_per_move,
                    max_search_depth_per_move: agent.default_max_search_depth_per_move,
                    leniency: agent.default_leniency,
                },
            )
        })
        .collect();

    let assessment = AssessmentOfExecutionEnvironment {
        version_of_ludii: runtime_agents.version,
        version_of_java: runtime_agents.java_version,
        defaults_of_agents,
        assessment_of_game_randomness: super::model::AssessmentOfRandomSource {
            seedability: match runtime_agents.game_randomness_seedability.as_str() {
                "GUARANTEED" => super::model::SeedabilityOfRandomSource::Guaranteed,
                "NOT_GUARANTEED" => super::model::SeedabilityOfRandomSource::NotGuaranteed,
                _ => super::model::SeedabilityOfRandomSource::Unverified,
            },
            details: vec![runtime_agents.game_randomness_seedability_details],
        },
        assessments_of_agents,
    };

    let _workspace_execution_guard = state.workspace_execution_lock.lock().await;
    let result = operations::create_simulation_in_workspace(
        &state.workspace_database,
        &state.execution_database,
        request,
        assessment,
    )
    .await;
    // Wake even when the post-insert reload failed: the transaction may already
    // have committed the queue entry, and the scheduler must not rely on polling.
    coordinator.notify_queue_changed();
    let simulation = result.map_err(|error| {
        CommandErrorOfSimulation::from(ErrorOfSimulationCommand::Operation(error))
    })?;
    state
        .database_changes
        .publish_simulation_data_after_commit(EventOfSimulationDataChanged::new(
            Some(simulation.id().to_string()),
            Some(simulation.configuration().variant.id.to_string()),
            [
                ScopeOfSimulationDataChange::Queue,
                ScopeOfSimulationDataChange::Simulation,
            ],
        ));
    ResponseOfSimulationCreation::try_from(simulation).map_err(|error| {
        CommandErrorOfSimulation::from(ErrorOfSimulationCommand::Serialization(error))
    })
}

fn unique_registered_agent_names(registered_names: &[String]) -> Vec<String> {
    registered_names
        .iter()
        .filter(|name| !name.trim().is_empty())
        .cloned()
        .collect::<BTreeSet<_>>()
        .into_iter()
        .collect()
}

fn ensure_agents_are_compatible(
    discovery: &DiscoveryOfLudiiAgentsForGame,
    requested_names: &[String],
) -> Result<(), ErrorOfSimulationOperation> {
    let available_names = discovery
        .registered_agent_names
        .iter()
        .map(String::as_str)
        .collect::<BTreeSet<_>>();

    if let Some(name) = requested_names
        .iter()
        .find(|name| !available_names.contains(name.as_str()))
    {
        return Err(ErrorOfSimulationOperation::AgentNotCompatible(name.clone()));
    }

    Ok(())
}

#[tauri::command]
pub async fn update_annotations_of_simulation(
    state: State<'_, StateOfApp>,
    request: RequestToUpdateSimulationAnnotations,
) -> Result<ResponseOfSimulationUpdate, CommandErrorOfSimulation> {
    let id_of_simulation = parse_id_of_simulation(&request.id)?;

    let simulation = operations::update_annotations_of_simulation(
        &state.execution_database,
        id_of_simulation,
        request.name,
        request.notes,
    )
    .await
    .map_err(ErrorOfSimulationCommand::Operation)?;
    state
        .database_changes
        .publish_simulation_data_after_commit(EventOfSimulationDataChanged::new(
            Some(simulation.id().to_string()),
            Some(simulation.configuration().variant.id.to_string()),
            [ScopeOfSimulationDataChange::Simulation],
        ));
    ResponseOfSimulationUpdate::try_from(simulation)
        .map_err(ErrorOfSimulationCommand::Serialization)
        .map_err(Into::into)
}

#[tauri::command]
pub async fn delete_simulation(
    state: State<'_, StateOfApp>,
    id: String,
) -> Result<(), CommandErrorOfSimulation> {
    let id = parse_id_of_simulation(&id)?;
    let simulation = operations::get_simulation(&state.execution_database, id)
        .await
        .map_err(ErrorOfSimulationCommand::Operation)
        .map_err(CommandErrorOfSimulation::from)?;
    let id_of_variant = simulation.configuration().variant.id;

    operations::delete_simulation(&state.execution_database, id)
        .await
        .map_err(ErrorOfSimulationCommand::Operation)
        .map_err(CommandErrorOfSimulation::from)?;
    state
        .database_changes
        .publish_simulation_data_after_commit(EventOfSimulationDataChanged::new(
            Some(id.to_string()),
            Some(id_of_variant.to_string()),
            [
                ScopeOfSimulationDataChange::Simulation,
                ScopeOfSimulationDataChange::Trials,
                ScopeOfSimulationDataChange::Summary,
            ],
        ));
    Ok(())
}

#[tauri::command]
pub async fn get_simulation(
    state: State<'_, StateOfApp>,
    id: String,
) -> Result<ResponseOfSimulationDetails, CommandErrorOfSimulation> {
    let id = parse_id_of_simulation(&id)?;
    let simulation = operations::get_simulation_details_in_workspace(
        &state.execution_database,
        &state.workspace_database,
        id,
    )
    .await
    .map_err(|error| CommandErrorOfSimulation::from(ErrorOfSimulationCommand::Operation(error)))?;
    ResponseOfSimulationDetails::try_from(simulation).map_err(|error| {
        CommandErrorOfSimulation::from(ErrorOfSimulationCommand::Serialization(error))
    })
}

#[tauri::command]
pub async fn list_simulations_of_variant(
    state: State<'_, StateOfApp>,
    id_of_variant: String,
) -> Result<Vec<SimulationInVariantList>, CommandErrorOfSimulation> {
    let id_of_variant = parse_id_of_variant(&id_of_variant)?;
    let simulations =
        operations::list_simulations_of_variant(&state.execution_database, id_of_variant)
            .await
            .map_err(|error| {
                CommandErrorOfSimulation::from(ErrorOfSimulationCommand::Operation(error))
            })?;
    simulations
        .into_iter()
        .map(SimulationInVariantList::try_from)
        .collect::<Result<Vec<_>, _>>()
        .map_err(|error| {
            CommandErrorOfSimulation::from(ErrorOfSimulationCommand::Serialization(error))
        })
}

#[tauri::command]
pub async fn list_queued_simulations(
    state: State<'_, StateOfApp>,
) -> Result<Vec<SimulationInQueue>, CommandErrorOfSimulation> {
    operations::list_queued_simulations_in_workspace(
        &state.execution_database,
        &state.workspace_database,
    )
    .await
    .map_err(|error| CommandErrorOfSimulation::from(ErrorOfSimulationCommand::Operation(error)))?
    .into_iter()
    .map(|entry| {
        Ok(SimulationInQueue {
            queue_position: entry.queue_position,
            simulation: ResponseOfSimulationDetails::try_from(entry.simulation)?,
        })
    })
    .collect::<Result<Vec<_>, serde_json::Error>>()
    .map_err(|error| CommandErrorOfSimulation::from(ErrorOfSimulationCommand::Serialization(error)))
}

#[tauri::command]
pub async fn get_simulation_queue_status(
    state: State<'_, StateOfApp>,
    coordinator: State<'_, CoordinatorOfSimulations>,
) -> Result<ResponseOfSimulationQueueStatus, CommandErrorOfSimulation> {
    let status = operations::get_simulation_queue_status(&state.execution_database)
        .await
        .map_err(|error| {
            CommandErrorOfSimulation::from(ErrorOfSimulationCommand::Operation(error))
        })?;
    let (count_of_leased_trial_slots, trial_slot_capacity) = coordinator.trial_slot_occupancy();
    Ok(ResponseOfSimulationQueueStatus {
        id_of_active_simulation: status.id_of_active_simulation.map(|id| id.to_string()),
        count_of_queued_simulations: status.count_of_queued_simulations,
        count_of_leased_trial_slots,
        trial_slot_capacity,
    })
}

#[tauri::command]
pub async fn list_trials_of_simulation(
    state: State<'_, StateOfApp>,
    id_of_simulation: String,
    limit: Option<u32>,
    offset: Option<u32>,
) -> Result<ResponseOfTrialPage, CommandErrorOfSimulation> {
    let id_of_simulation = parse_id_of_simulation(&id_of_simulation)?;
    let page = operations::get_trial_summaries(
        &state.execution_database,
        id_of_simulation,
        limit.unwrap_or(50),
        offset.unwrap_or(0),
    )
    .await
    .map_err(|error| CommandErrorOfSimulation::from(ErrorOfSimulationCommand::Operation(error)))?;
    Ok(ResponseOfTrialPage::from(page))
}

#[tauri::command]
pub async fn get_trial_result(
    state: State<'_, StateOfApp>,
    id_of_trial: String,
) -> Result<Option<String>, CommandErrorOfSimulation> {
    let id_of_trial = id_of_trial.parse::<IdOfTrial>().map_err(|_| {
        ErrorOfSimulationCommand::InvalidRequest("Invalid Trial identifier.".to_owned())
    })?;
    operations::get_trial_result_payload(&state.execution_database, id_of_trial)
        .await
        .map_err(|error| CommandErrorOfSimulation::from(ErrorOfSimulationCommand::Operation(error)))
}

#[tauri::command]
pub async fn get_simulation_summary(
    state: State<'_, StateOfApp>,
    id_of_simulation: String,
) -> Result<ResponseOfSimulationSummary, CommandErrorOfSimulation> {
    let id_of_simulation = parse_id_of_simulation(&id_of_simulation)?;
    operations::get_simulation_summary(&state.execution_database, id_of_simulation)
        .await
        .map(ResponseOfSimulationSummary::from)
        .map_err(|error| CommandErrorOfSimulation::from(ErrorOfSimulationCommand::Operation(error)))
}

#[tauri::command]
pub async fn pause_simulation(
    coordinator: State<'_, CoordinatorOfSimulations>,
    state: State<'_, StateOfApp>,
    id: String,
) -> Result<ResponseOfSimulationLifecycle, CommandErrorOfSimulation> {
    let id = parse_id_of_simulation(&id)?;
    coordinator
        .pause(id)
        .await
        .map_err(ErrorOfSimulationCommand::Coordinator)
        .map_err(CommandErrorOfSimulation::from)?;
    let simulation = operations::get_simulation(&state.execution_database, id)
        .await
        .map_err(|error| {
            CommandErrorOfSimulation::from(ErrorOfSimulationCommand::Operation(error))
        })?;
    ResponseOfSimulationLifecycle::try_from(simulation).map_err(|error| {
        CommandErrorOfSimulation::from(ErrorOfSimulationCommand::Serialization(error))
    })
}

#[tauri::command]
pub async fn resume_simulation(
    coordinator: State<'_, CoordinatorOfSimulations>,
    state: State<'_, StateOfApp>,
    id: String,
) -> Result<ResponseOfSimulationLifecycle, CommandErrorOfSimulation> {
    let id = parse_id_of_simulation(&id)?;
    coordinator
        .resume(id)
        .await
        .map_err(ErrorOfSimulationCommand::Coordinator)
        .map_err(CommandErrorOfSimulation::from)?;
    let simulation = operations::get_simulation(&state.execution_database, id)
        .await
        .map_err(|error| {
            CommandErrorOfSimulation::from(ErrorOfSimulationCommand::Operation(error))
        })?;
    ResponseOfSimulationLifecycle::try_from(simulation).map_err(|error| {
        CommandErrorOfSimulation::from(ErrorOfSimulationCommand::Serialization(error))
    })
}

#[tauri::command]
pub async fn cancel_simulation(
    coordinator: State<'_, CoordinatorOfSimulations>,
    state: State<'_, StateOfApp>,
    id: String,
) -> Result<ResponseOfSimulationLifecycle, CommandErrorOfSimulation> {
    let id = parse_id_of_simulation(&id)?;
    coordinator
        .cancel(id)
        .await
        .map_err(ErrorOfSimulationCommand::Coordinator)
        .map_err(CommandErrorOfSimulation::from)?;
    let simulation = operations::get_simulation(&state.execution_database, id)
        .await
        .map_err(|error| {
            CommandErrorOfSimulation::from(ErrorOfSimulationCommand::Operation(error))
        })?;
    ResponseOfSimulationLifecycle::try_from(simulation).map_err(|error| {
        CommandErrorOfSimulation::from(ErrorOfSimulationCommand::Serialization(error))
    })
}

fn parse_id_of_variant(value: &str) -> Result<IdOfVariant, ErrorOfSimulationCommand> {
    parse_typed_id(value, || ErrorOfSimulationCommand::InvalidVariantIdentifier)
}

fn parse_id_of_simulation(value: &str) -> Result<IdOfSimulation, ErrorOfSimulationCommand> {
    parse_typed_id(value, || {
        ErrorOfSimulationCommand::InvalidSimulationIdentifier
    })
}

#[cfg(test)]
mod tests {
    use super::{ensure_agents_are_compatible, unique_registered_agent_names};
    use crate::{
        features::simulations::operations::ErrorOfSimulationOperation,
        integrations::ludii::DiscoveryOfLudiiAgentsForGame,
    };

    #[test]
    fn unique_agent_names_are_sorted_and_deduplicated() {
        let names = unique_registered_agent_names(&[
            "Random".to_owned(),
            "UCT".to_owned(),
            "Random".to_owned(),
            "".to_owned(),
        ]);

        assert_eq!(names, vec!["Random".to_owned(), "UCT".to_owned()]);
    }

    #[test]
    fn compatibility_validation_rejects_names_not_reported_by_ludii() {
        let discovery = DiscoveryOfLudiiAgentsForGame {
            version: "1.3.14".to_owned(),
            java_version: "25".to_owned(),
            name_of_game: "Tic-Tac-Toe".to_owned(),
            count_of_players: 2,
            is_alternating: true,
            is_simultaneous: false,
            is_stochastic: false,
            game_randomness_seedability: "GUARANTEED".to_owned(),
            game_randomness_seedability_details: "Context RNG is restored.".to_owned(),
            registered_agent_names: vec!["Random".to_owned()],
            notes: Vec::new(),
        };

        assert!(ensure_agents_are_compatible(&discovery, &["Random".to_owned()]).is_ok());
        assert!(matches!(
            ensure_agents_are_compatible(&discovery, &["UCT".to_owned()]),
            Err(ErrorOfSimulationOperation::AgentNotCompatible(name)) if name == "UCT"
        ));
    }
}
