use std::{collections::BTreeSet, time::Instant};

use tauri::State;

use crate::{
    integrations::ludii::{
        DiscoveryOfCompatibleRegisteredAgentStrategiesForLudiiGame, RuntimeOfLudii,
    },
    shared::domain::ids::{IdOfSimulation, IdOfVariant, parse_typed_id},
};

use super::{
    coordinator::CoordinatorOfSimulations,
    dto::{
        LudiiAgentsForGame, RequestToCreateSimulation, RequestToUpdateSimulationAnnotations,
        ResponseOfSimulationCreation, ResponseOfSimulationDetails, ResponseOfSimulationLifecycle,
        ResponseOfSimulationProgress, ResponseOfSimulationQueueStatus, ResponseOfSimulationSummary,
        ResponseOfSimulationUpdate, SimulationInQueue, SimulationInVariantList,
        TrialInSimulationList,
    },
    errors::{CommandErrorOfSimulation, ErrorOfSimulationCommand},
    operations::{self, ErrorOfSimulationOperation, MetadataOfExecutionEnvironment},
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

/// Returns the game's player count and compatible registered strategies for simulation creation.
#[tauri::command]
pub async fn list_ludii_agents_for_variant(
    state: State<'_, sqlx::SqlitePool>,
    ludii_runtime: State<'_, RuntimeOfLudii>,
    id_of_variant: String,
) -> Result<LudiiAgentsForGame, CommandErrorOfSimulation> {
    let id_of_variant = parse_id_of_variant(&id_of_variant)?;
    let variant = persistence::get_variant_snapshot(state.inner(), id_of_variant)
        .await
        .map_err(|error| ErrorOfSimulationCommand::Operation(error.into()))?;

    let runtime = (*ludii_runtime).clone();
    let content_of_source = variant.content_of_source.clone();
    let selections = variant.selections.clone();

    run_ludii_operation_on_blocking_pool(
        "compatible_registered_agent_strategy_discovery",
        move || {
            let discovery_of_compatible_registered_agent_strategies = runtime
                .discover_compatible_registered_agent_strategies_for_ludii_game(
                    &content_of_source,
                    &selections,
                )
                .map_err(ErrorOfSimulationCommand::RuntimeUnavailable)?;
            let count_of_players =
                u32::try_from(discovery_of_compatible_registered_agent_strategies.count_of_players)
                    .map_err(|_| {
                        ErrorOfSimulationCommand::RuntimeUnavailable(format!(
                            "Ludii reported an invalid player count: {}.",
                            discovery_of_compatible_registered_agent_strategies.count_of_players
                        ))
                    })?;
            if count_of_players == 0 {
                return Err(ErrorOfSimulationCommand::RuntimeUnavailable(
                    "Ludii reported a game with no players.".to_owned(),
                ));
            }

            Ok(LudiiAgentsForGame {
                count_of_players,
                registered_agent_strategy_names:
                    discovery_of_compatible_registered_agent_strategies
                        .registered_agent_strategy_names,
            })
        },
    )
    .await
    .map_err(Into::into)
}

#[tauri::command]
pub async fn create_simulation(
    state: State<'_, sqlx::SqlitePool>,
    ludii_runtime: State<'_, RuntimeOfLudii>,
    coordinator: State<'_, CoordinatorOfSimulations>,
    request: RequestToCreateSimulation,
) -> Result<ResponseOfSimulationCreation, CommandErrorOfSimulation> {
    let request = operations::RequestToCreateSimulation::try_from(request)
        .map_err(ErrorOfSimulationCommand::InvalidRequest)?;
    let id_of_variant = request.id_of_variant;
    let variant = persistence::get_variant_snapshot(state.inner(), id_of_variant)
        .await
        .map_err(|error| ErrorOfSimulationCommand::Operation(error.into()))?;
    let requested_registered_agent_strategy_names =
        registered_agent_strategy_names_without_duplicates(
            &request
                .participants
                .iter()
                .map(|participant| participant.registered_agent_strategy_name.clone())
                .collect::<Vec<_>>(),
        );
    let runtime = (*ludii_runtime).clone();
    let content_of_source = variant.content_of_source.clone();
    let selections = variant.selections.clone();
    let discovery_of_compatible_registered_agent_strategies =
        run_ludii_operation_on_blocking_pool("simulation_creation_preparation", move || {
            let discovery_of_compatible_registered_agent_strategies = runtime
                .discover_compatible_registered_agent_strategies_for_ludii_game(
                    &content_of_source,
                    &selections,
                )
                .map_err(ErrorOfSimulationCommand::RuntimeUnavailable)?;
            validate_requested_registered_agent_strategies_are_compatible(
                &discovery_of_compatible_registered_agent_strategies,
                &requested_registered_agent_strategy_names,
            )?;
            Ok(discovery_of_compatible_registered_agent_strategies)
        })
        .await?;

    let count_of_players =
        usize::try_from(discovery_of_compatible_registered_agent_strategies.count_of_players)
            .map_err(|_| {
                ErrorOfSimulationCommand::RuntimeUnavailable(format!(
                    "Ludii reported an invalid player count: {}.",
                    discovery_of_compatible_registered_agent_strategies.count_of_players
                ))
            })?;
    if request.participants.len() != count_of_players {
        return Err(ErrorOfSimulationCommand::InvalidRequest(format!(
            "The game requires exactly {count_of_players} participants."
        ))
        .into());
    }

    let metadata = MetadataOfExecutionEnvironment {
        version_of_ludii: discovery_of_compatible_registered_agent_strategies.version_of_ludii,
        version_of_java: discovery_of_compatible_registered_agent_strategies.version_of_java,
    };

    let _activation_guard = coordinator.lock_activation().await;
    let result =
        operations::create_simulation_from_snapshot(state.inner(), request, metadata, variant)
            .await;
    // Wake even when the post-insert reload failed: the transaction may already
    // have committed the queue entry, and the scheduler must not rely on polling.
    coordinator.notify_queue_changed();
    let simulation = result.map_err(|error| {
        CommandErrorOfSimulation::from(ErrorOfSimulationCommand::Operation(error))
    })?;
    ResponseOfSimulationCreation::try_from(simulation).map_err(|error| {
        CommandErrorOfSimulation::from(ErrorOfSimulationCommand::Serialization(error))
    })
}

fn registered_agent_strategy_names_without_duplicates(
    registered_agent_strategy_names: &[String],
) -> Vec<String> {
    registered_agent_strategy_names
        .iter()
        .filter(|name| !name.trim().is_empty())
        .cloned()
        .collect::<BTreeSet<_>>()
        .into_iter()
        .collect()
}

fn validate_requested_registered_agent_strategies_are_compatible(
    discovery_of_compatible_registered_agent_strategies:
        &DiscoveryOfCompatibleRegisteredAgentStrategiesForLudiiGame,
    requested_registered_agent_strategy_names: &[String],
) -> Result<(), ErrorOfSimulationOperation> {
    let available_registered_agent_strategy_names =
        discovery_of_compatible_registered_agent_strategies
            .registered_agent_strategy_names
            .iter()
            .map(String::as_str)
            .collect::<BTreeSet<_>>();

    if let Some(registered_agent_strategy_name) = requested_registered_agent_strategy_names
        .iter()
        .find(|name| !available_registered_agent_strategy_names.contains(name.as_str()))
    {
        return Err(
            ErrorOfSimulationOperation::RegisteredAgentStrategyNotCompatible(
                registered_agent_strategy_name.clone(),
            ),
        );
    }

    Ok(())
}

#[tauri::command]
pub async fn update_annotations_of_simulation(
    state: State<'_, sqlx::SqlitePool>,
    request: RequestToUpdateSimulationAnnotations,
) -> Result<ResponseOfSimulationUpdate, CommandErrorOfSimulation> {
    let id_of_simulation = parse_id_of_simulation(&request.id)?;

    let simulation = operations::update_annotations_of_simulation(
        state.inner(),
        id_of_simulation,
        request.name,
        request.notes,
    )
    .await
    .map_err(ErrorOfSimulationCommand::Operation)?;
    ResponseOfSimulationUpdate::try_from(simulation)
        .map_err(ErrorOfSimulationCommand::Serialization)
        .map_err(Into::into)
}

#[tauri::command]
pub async fn delete_simulation(
    state: State<'_, sqlx::SqlitePool>,
    id: String,
) -> Result<(), CommandErrorOfSimulation> {
    let id = parse_id_of_simulation(&id)?;
    operations::delete_simulation(state.inner(), id)
        .await
        .map_err(ErrorOfSimulationCommand::Operation)
        .map_err(CommandErrorOfSimulation::from)
}

#[tauri::command]
pub async fn get_simulation(
    state: State<'_, sqlx::SqlitePool>,
    id: String,
) -> Result<ResponseOfSimulationDetails, CommandErrorOfSimulation> {
    let id = parse_id_of_simulation(&id)?;
    let simulation = operations::get_simulation_details(state.inner(), id)
        .await
        .map_err(|error| {
            CommandErrorOfSimulation::from(ErrorOfSimulationCommand::Operation(error))
        })?;
    ResponseOfSimulationDetails::try_from(simulation).map_err(|error| {
        CommandErrorOfSimulation::from(ErrorOfSimulationCommand::Serialization(error))
    })
}

#[tauri::command]
pub async fn list_simulations_of_variant(
    state: State<'_, sqlx::SqlitePool>,
    id_of_variant: String,
) -> Result<Vec<SimulationInVariantList>, CommandErrorOfSimulation> {
    let id_of_variant = parse_id_of_variant(&id_of_variant)?;
    let simulations = operations::list_simulations_of_variant(state.inner(), id_of_variant)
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
    state: State<'_, sqlx::SqlitePool>,
) -> Result<Vec<SimulationInQueue>, CommandErrorOfSimulation> {
    operations::list_queued_simulations(state.inner())
        .await
        .map_err(|error| {
            CommandErrorOfSimulation::from(ErrorOfSimulationCommand::Operation(error))
        })?
        .into_iter()
        .map(|entry| {
            Ok(SimulationInQueue {
                queue_position: entry.queue_position,
                simulation: ResponseOfSimulationDetails::try_from(entry.simulation)?,
            })
        })
        .collect::<Result<Vec<_>, serde_json::Error>>()
        .map_err(|error| {
            CommandErrorOfSimulation::from(ErrorOfSimulationCommand::Serialization(error))
        })
}

#[tauri::command]
pub async fn get_simulation_queue_status(
    state: State<'_, sqlx::SqlitePool>,
    coordinator: State<'_, CoordinatorOfSimulations>,
) -> Result<ResponseOfSimulationQueueStatus, CommandErrorOfSimulation> {
    let status = operations::get_simulation_queue_status(state.inner())
        .await
        .map_err(|error| {
            CommandErrorOfSimulation::from(ErrorOfSimulationCommand::Operation(error))
        })?;
    let (count_of_leased_trial_slots, trial_slot_capacity) = coordinator.trial_slot_occupancy();
    Ok(ResponseOfSimulationQueueStatus {
        id_of_active_simulation: status.map(|id| id.to_string()),
        count_of_leased_trial_slots,
        trial_slot_capacity,
    })
}

#[tauri::command]
pub async fn list_trials_of_simulation(
    state: State<'_, sqlx::SqlitePool>,
    id_of_simulation: String,
) -> Result<Vec<TrialInSimulationList>, CommandErrorOfSimulation> {
    let id_of_simulation = parse_id_of_simulation(&id_of_simulation)?;
    let trials = operations::get_trial_summaries(state.inner(), id_of_simulation)
        .await
        .map_err(|error| {
            CommandErrorOfSimulation::from(ErrorOfSimulationCommand::Operation(error))
        })?;
    Ok(trials
        .into_iter()
        .map(TrialInSimulationList::from)
        .collect())
}

#[tauri::command]
pub async fn get_trial_result(
    state: State<'_, sqlx::SqlitePool>,
    id_of_simulation: String,
    id_of_trial: String,
) -> Result<Option<String>, CommandErrorOfSimulation> {
    let id_of_simulation = parse_id_of_simulation(&id_of_simulation)?;
    let id_of_trial = parse_typed_id(&id_of_trial, || {
        ErrorOfSimulationCommand::InvalidRequest("Invalid trial identifier.".to_owned())
    })?;
    operations::get_trial_result_payload(state.inner(), id_of_simulation, id_of_trial)
        .await
        .map_err(|error| CommandErrorOfSimulation::from(ErrorOfSimulationCommand::Operation(error)))
}

#[tauri::command]
pub async fn get_simulation_progress(
    state: State<'_, sqlx::SqlitePool>,
    id_of_simulation: String,
) -> Result<ResponseOfSimulationProgress, CommandErrorOfSimulation> {
    let id_of_simulation = parse_id_of_simulation(&id_of_simulation)?;
    operations::get_simulation_progress(state.inner(), id_of_simulation)
        .await
        .map(ResponseOfSimulationProgress::from)
        .map_err(|error| CommandErrorOfSimulation::from(ErrorOfSimulationCommand::Operation(error)))
}

#[tauri::command]
pub async fn get_simulation_summary(
    state: State<'_, sqlx::SqlitePool>,
    id_of_simulation: String,
) -> Result<ResponseOfSimulationSummary, CommandErrorOfSimulation> {
    let id_of_simulation = parse_id_of_simulation(&id_of_simulation)?;
    operations::get_simulation_summary(state.inner(), id_of_simulation)
        .await
        .map(ResponseOfSimulationSummary::from)
        .map_err(|error| CommandErrorOfSimulation::from(ErrorOfSimulationCommand::Operation(error)))
}

#[tauri::command]
pub async fn pause_simulation(
    coordinator: State<'_, CoordinatorOfSimulations>,
    state: State<'_, sqlx::SqlitePool>,
    id: String,
) -> Result<ResponseOfSimulationLifecycle, CommandErrorOfSimulation> {
    let id = parse_id_of_simulation(&id)?;
    coordinator
        .pause(id)
        .await
        .map_err(ErrorOfSimulationCommand::Coordinator)
        .map_err(CommandErrorOfSimulation::from)?;
    let simulation = operations::get_simulation(state.inner(), id)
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
    state: State<'_, sqlx::SqlitePool>,
    id: String,
) -> Result<ResponseOfSimulationLifecycle, CommandErrorOfSimulation> {
    let id = parse_id_of_simulation(&id)?;
    coordinator
        .resume(id)
        .await
        .map_err(ErrorOfSimulationCommand::Coordinator)
        .map_err(CommandErrorOfSimulation::from)?;
    let simulation = operations::get_simulation(state.inner(), id)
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
    state: State<'_, sqlx::SqlitePool>,
    id: String,
) -> Result<ResponseOfSimulationLifecycle, CommandErrorOfSimulation> {
    let id = parse_id_of_simulation(&id)?;
    coordinator
        .cancel(id)
        .await
        .map_err(ErrorOfSimulationCommand::Coordinator)
        .map_err(CommandErrorOfSimulation::from)?;
    let simulation = operations::get_simulation(state.inner(), id)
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
    use super::{
        registered_agent_strategy_names_without_duplicates,
        validate_requested_registered_agent_strategies_are_compatible,
    };
    use crate::{
        features::simulations::operations::ErrorOfSimulationOperation,
        integrations::ludii::DiscoveryOfCompatibleRegisteredAgentStrategiesForLudiiGame,
    };

    #[test]
    fn registered_agent_strategy_names_without_duplicates_are_sorted_and_deduplicated() {
        let registered_agent_strategy_names =
            registered_agent_strategy_names_without_duplicates(&[
                "Random".to_owned(),
                "UCT".to_owned(),
                "Random".to_owned(),
                "".to_owned(),
            ]);

        assert_eq!(
            registered_agent_strategy_names,
            vec!["Random".to_owned(), "UCT".to_owned()]
        );
    }

    #[test]
    fn compatibility_validation_rejects_names_not_reported_by_ludii() {
        let discovery = DiscoveryOfCompatibleRegisteredAgentStrategiesForLudiiGame {
            version_of_ludii: "1.3.14".to_owned(),
            version_of_java: "25".to_owned(),
            name_of_ludii_game: "Tic-Tac-Toe".to_owned(),
            count_of_players: 2,
            registered_agent_strategy_names: vec!["Random".to_owned()],
        };

        assert!(
            validate_requested_registered_agent_strategies_are_compatible(
                &discovery,
                &["Random".to_owned()],
            )
            .is_ok()
        );
        assert!(matches!(
            validate_requested_registered_agent_strategies_are_compatible(
                &discovery,
                &["UCT".to_owned()],
            ),
            Err(ErrorOfSimulationOperation::RegisteredAgentStrategyNotCompatible(name))
                if name == "UCT"
        ));
    }
}
