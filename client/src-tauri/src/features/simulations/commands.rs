use std::{collections::BTreeSet, time::Instant};

use tauri::State;

use crate::{
    app::state::StateOfApp,
    integrations::ludii::{DtoOfLudiiAgentsForGame, DtoOfLudiiRegisteredAgent, RuntimeOfLudii},
    shared::domain::ids::{IdOfSimulation, IdOfVariant},
};

use super::{
    coordinator::CoordinatorOfSimulations,
    dto::{
        DtoOfQueuedSimulation, DtoOfSimulation, DtoOfSimulationQueueStatus,
        DtoOfSummaryOfSimulation, DtoOfTrial, RequestToCreateSimulation,
        RequestToUpdateAnnotationsOfSimulation,
    },
    errors::{CommandErrorOfSimulation, ErrorOfSimulationCommand},
    operations::{self, AssessmentOfExecutionEnvironment, ErrorOfSimulationOperation},
    persistence,
};

/// Runs the synchronous JSON-RPC wait away from the async executor. The sidecar's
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

/// Lists the game-filtered agents exposed by Ludii for a variant's immutable snapshot.
/// The shared Kotlin sidecar is started lazily by `RuntimeOfLudii` on this first request.
#[tauri::command]
#[specta::specta]
pub async fn list_ludii_agents_for_variant(
    state: State<'_, StateOfApp>,
    ludii_runtime: State<'_, RuntimeOfLudii>,
    id_of_variant: String,
) -> Result<DtoOfLudiiAgentsForGame, CommandErrorOfSimulation> {
    let id_of_variant = id_of_variant
        .parse::<IdOfVariant>()
        .map_err(|_| ErrorOfSimulationCommand::InvalidVariantIdentifier)?;
    let variant = persistence::get_variant_snapshot(&state.database, id_of_variant)
        .await
        .map_err(|error| ErrorOfSimulationCommand::Operation(error.into()))?;

    let runtime = (*ludii_runtime).clone();
    let content_of_source = variant.content_of_source;
    let settings_of_options = variant.options_in_effect;

    run_ludii_operation_on_blocking_pool("agent_discovery", move || {
        runtime
            .list_agents_for_game(&content_of_source, &settings_of_options)
            .map_err(ErrorOfSimulationCommand::RuntimeUnavailable)
    })
    .await
    .map_err(Into::into)
}

#[tauri::command]
#[specta::specta]
pub async fn inspect_ludii_agents_for_variant(
    state: State<'_, StateOfApp>,
    ludii_runtime: State<'_, RuntimeOfLudii>,
    id_of_variant: String,
    registered_names: Vec<String>,
) -> Result<Vec<DtoOfLudiiRegisteredAgent>, CommandErrorOfSimulation> {
    let id_of_variant = id_of_variant
        .parse::<IdOfVariant>()
        .map_err(|_| ErrorOfSimulationCommand::InvalidVariantIdentifier)?;
    let variant = persistence::get_variant_snapshot(&state.database, id_of_variant)
        .await
        .map_err(|error| ErrorOfSimulationCommand::Operation(error.into()))?;
    let requested_names = unique_registered_agent_names(&registered_names);
    let runtime = (*ludii_runtime).clone();
    let content_of_source = variant.content_of_source;
    let settings_of_options = variant.options_in_effect;

    run_ludii_operation_on_blocking_pool("agent_inspection", move || {
        let discovery = runtime
            .list_agents_for_game(&content_of_source, &settings_of_options)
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
#[specta::specta]
pub async fn create_simulation(
    state: State<'_, StateOfApp>,
    ludii_runtime: State<'_, RuntimeOfLudii>,
    coordinator: State<'_, CoordinatorOfSimulations>,
    request: RequestToCreateSimulation,
) -> Result<DtoOfSimulation, CommandErrorOfSimulation> {
    let request = operations::RequestToCreateSimulation::try_from(request)
        .map_err(ErrorOfSimulationCommand::InvalidRequest)?;
    let id_of_variant = request.id_of_variant;
    let variant = persistence::get_variant_snapshot(&state.database, id_of_variant)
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
    let settings_of_options = variant.options_in_effect;
    let (runtime_agents, inspected_agents) =
        run_ludii_operation_on_blocking_pool("simulation_creation_preparation", move || {
            let runtime_agents = runtime
                .list_agents_for_game(&content_of_source, &settings_of_options)
                .map_err(ErrorOfSimulationCommand::RuntimeUnavailable)?;
            ensure_agents_are_compatible(&runtime_agents, &requested_names)?;
            let inspected_agents = runtime
                .inspect_agents(&requested_names)
                .map_err(ErrorOfSimulationCommand::RuntimeUnavailable)?;

            Ok((runtime_agents, inspected_agents))
        })
        .await?;

    let assessments_of_agents = inspected_agents
        .into_iter()
        .filter(|agent| agent.error.is_none())
        .map(|agent| {
            (
                agent.registered_name,
                super::model::AssessmentOfRandomSource {
                    seedability: match agent.seedability.as_str() {
                        "GUARANTEED" => super::model::SeedabilityOfRandomSource::Guaranteed,
                        "NOT_GUARANTEED" => super::model::SeedabilityOfRandomSource::NotGuaranteed,
                        _ => super::model::SeedabilityOfRandomSource::Unverified,
                    },
                    details: vec![agent.seedability_details],
                },
            )
        })
        .collect();

    let assessment = AssessmentOfExecutionEnvironment {
        version_of_ludii: runtime_agents.version,
        version_of_java: runtime_agents.java_version,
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

    let result = operations::create_simulation(&state.database, request, assessment).await;
    // Wake even when the post-insert reload failed: the transaction may already
    // have committed the queue entry, and the scheduler must not rely on polling.
    coordinator.notify_queue_changed();
    let simulation = result.map_err(|error| {
        CommandErrorOfSimulation::from(ErrorOfSimulationCommand::Operation(error))
    })?;
    DtoOfSimulation::try_from(simulation).map_err(|error| {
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
    discovery: &DtoOfLudiiAgentsForGame,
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
#[specta::specta]
pub async fn update_annotations_of_simulation(
    state: State<'_, StateOfApp>,
    request: RequestToUpdateAnnotationsOfSimulation,
) -> Result<DtoOfSimulation, CommandErrorOfSimulation> {
    let id_of_simulation = request
        .id
        .parse::<IdOfSimulation>()
        .map_err(|_| ErrorOfSimulationCommand::InvalidSimulationIdentifier)?;

    operations::update_annotations_of_simulation(
        &state.database,
        id_of_simulation,
        request.name,
        request.notes,
    )
    .await
    .map_err(ErrorOfSimulationCommand::Operation)?
    .try_into()
    .map_err(ErrorOfSimulationCommand::Serialization)
    .map_err(Into::into)
}

#[tauri::command]
#[specta::specta]
pub async fn delete_simulation(
    state: State<'_, StateOfApp>,
    coordinator: State<'_, CoordinatorOfSimulations>,
    id: String,
) -> Result<(), CommandErrorOfSimulation> {
    let id = id
        .parse::<IdOfSimulation>()
        .map_err(|_| ErrorOfSimulationCommand::InvalidSimulationIdentifier)?;

    coordinator
        .cancel_and_wait_for_completion(id)
        .await
        .map_err(ErrorOfSimulationCommand::Coordinator)
        .map_err(CommandErrorOfSimulation::from)?;

    operations::delete_simulation(&state.database, id)
        .await
        .map_err(ErrorOfSimulationCommand::Operation)
        .map_err(CommandErrorOfSimulation::from)
}

#[tauri::command]
#[specta::specta]
pub async fn get_simulation(
    state: State<'_, StateOfApp>,
    id: String,
) -> Result<DtoOfSimulation, CommandErrorOfSimulation> {
    let id = id
        .parse::<IdOfSimulation>()
        .map_err(|_| ErrorOfSimulationCommand::InvalidSimulationIdentifier)?;
    let simulation = operations::get_simulation(&state.database, id)
        .await
        .map_err(|error| {
            CommandErrorOfSimulation::from(ErrorOfSimulationCommand::Operation(error))
        })?;
    DtoOfSimulation::try_from(simulation).map_err(|error| {
        CommandErrorOfSimulation::from(ErrorOfSimulationCommand::Serialization(error))
    })
}

#[tauri::command]
#[specta::specta]
pub async fn list_simulations_of_variant(
    state: State<'_, StateOfApp>,
    id_of_variant: String,
) -> Result<Vec<DtoOfSimulation>, CommandErrorOfSimulation> {
    let id_of_variant = id_of_variant
        .parse::<IdOfVariant>()
        .map_err(|_| ErrorOfSimulationCommand::InvalidVariantIdentifier)?;
    let simulations = operations::list_simulations_of_variant(&state.database, id_of_variant)
        .await
        .map_err(|error| {
            CommandErrorOfSimulation::from(ErrorOfSimulationCommand::Operation(error))
        })?;
    simulations
        .into_iter()
        .map(DtoOfSimulation::try_from)
        .collect::<Result<Vec<_>, _>>()
        .map_err(|error| {
            CommandErrorOfSimulation::from(ErrorOfSimulationCommand::Serialization(error))
        })
}

#[tauri::command]
#[specta::specta]
pub async fn list_queued_simulations(
    state: State<'_, StateOfApp>,
) -> Result<Vec<DtoOfQueuedSimulation>, CommandErrorOfSimulation> {
    operations::list_queued_simulations(&state.database)
        .await
        .map_err(|error| {
            CommandErrorOfSimulation::from(ErrorOfSimulationCommand::Operation(error))
        })?
        .into_iter()
        .map(|entry| {
            Ok(DtoOfQueuedSimulation {
                queue_position: entry.queue_position,
                simulation: DtoOfSimulation::try_from(entry.simulation)?,
            })
        })
        .collect::<Result<Vec<_>, serde_json::Error>>()
        .map_err(|error| {
            CommandErrorOfSimulation::from(ErrorOfSimulationCommand::Serialization(error))
        })
}

#[tauri::command]
#[specta::specta]
pub async fn get_simulation_queue_status(
    state: State<'_, StateOfApp>,
    coordinator: State<'_, CoordinatorOfSimulations>,
) -> Result<DtoOfSimulationQueueStatus, CommandErrorOfSimulation> {
    let status = operations::get_simulation_queue_status(&state.database)
        .await
        .map_err(|error| {
            CommandErrorOfSimulation::from(ErrorOfSimulationCommand::Operation(error))
        })?;
    let (count_of_leased_workers, worker_pool_capacity) = coordinator.worker_pool_occupancy();
    Ok(DtoOfSimulationQueueStatus {
        id_of_active_simulation: status.id_of_active_simulation.map(|id| id.to_string()),
        count_of_queued_simulations: status.count_of_queued_simulations,
        count_of_leased_workers,
        worker_pool_capacity,
    })
}

#[tauri::command]
#[specta::specta]
pub async fn list_trials_of_simulation(
    state: State<'_, StateOfApp>,
    id_of_simulation: String,
) -> Result<Vec<DtoOfTrial>, CommandErrorOfSimulation> {
    let id_of_simulation = id_of_simulation
        .parse::<IdOfSimulation>()
        .map_err(|_| ErrorOfSimulationCommand::InvalidSimulationIdentifier)?;
    let trials = operations::list_trials_of_simulation(&state.database, id_of_simulation)
        .await
        .map_err(|error| {
            CommandErrorOfSimulation::from(ErrorOfSimulationCommand::Operation(error))
        })?;
    trials
        .into_iter()
        .map(DtoOfTrial::try_from)
        .collect::<Result<Vec<_>, _>>()
        .map_err(|error| {
            CommandErrorOfSimulation::from(ErrorOfSimulationCommand::Serialization(error))
        })
}

#[tauri::command]
#[specta::specta]
pub async fn get_simulation_summary(
    state: State<'_, StateOfApp>,
    id_of_simulation: String,
) -> Result<DtoOfSummaryOfSimulation, CommandErrorOfSimulation> {
    let id_of_simulation = id_of_simulation
        .parse::<IdOfSimulation>()
        .map_err(|_| ErrorOfSimulationCommand::InvalidSimulationIdentifier)?;
    operations::get_simulation_summary(&state.database, id_of_simulation)
        .await
        .map(DtoOfSummaryOfSimulation::from)
        .map_err(|error| CommandErrorOfSimulation::from(ErrorOfSimulationCommand::Operation(error)))
}

#[tauri::command]
#[specta::specta]
pub async fn pause_simulation(
    coordinator: State<'_, CoordinatorOfSimulations>,
    state: State<'_, StateOfApp>,
    id: String,
) -> Result<DtoOfSimulation, CommandErrorOfSimulation> {
    let id = id
        .parse::<IdOfSimulation>()
        .map_err(|_| ErrorOfSimulationCommand::InvalidSimulationIdentifier)?;
    coordinator
        .pause(id)
        .await
        .map_err(ErrorOfSimulationCommand::Coordinator)
        .map_err(CommandErrorOfSimulation::from)?;
    let simulation = operations::get_simulation(&state.database, id)
        .await
        .map_err(|error| {
            CommandErrorOfSimulation::from(ErrorOfSimulationCommand::Operation(error))
        })?;
    DtoOfSimulation::try_from(simulation).map_err(|error| {
        CommandErrorOfSimulation::from(ErrorOfSimulationCommand::Serialization(error))
    })
}

#[tauri::command]
#[specta::specta]
pub async fn resume_simulation(
    coordinator: State<'_, CoordinatorOfSimulations>,
    state: State<'_, StateOfApp>,
    id: String,
) -> Result<DtoOfSimulation, CommandErrorOfSimulation> {
    let id = id
        .parse::<IdOfSimulation>()
        .map_err(|_| ErrorOfSimulationCommand::InvalidSimulationIdentifier)?;
    coordinator
        .resume(id)
        .await
        .map_err(ErrorOfSimulationCommand::Coordinator)
        .map_err(CommandErrorOfSimulation::from)?;
    let simulation = operations::get_simulation(&state.database, id)
        .await
        .map_err(|error| {
            CommandErrorOfSimulation::from(ErrorOfSimulationCommand::Operation(error))
        })?;
    DtoOfSimulation::try_from(simulation).map_err(|error| {
        CommandErrorOfSimulation::from(ErrorOfSimulationCommand::Serialization(error))
    })
}

#[tauri::command]
#[specta::specta]
pub async fn stop_simulation(
    coordinator: State<'_, CoordinatorOfSimulations>,
    state: State<'_, StateOfApp>,
    id: String,
) -> Result<DtoOfSimulation, CommandErrorOfSimulation> {
    let id = id
        .parse::<IdOfSimulation>()
        .map_err(|_| ErrorOfSimulationCommand::InvalidSimulationIdentifier)?;
    coordinator
        .stop(id)
        .await
        .map_err(ErrorOfSimulationCommand::Coordinator)
        .map_err(CommandErrorOfSimulation::from)?;
    let simulation = operations::get_simulation(&state.database, id)
        .await
        .map_err(|error| {
            CommandErrorOfSimulation::from(ErrorOfSimulationCommand::Operation(error))
        })?;
    DtoOfSimulation::try_from(simulation).map_err(|error| {
        CommandErrorOfSimulation::from(ErrorOfSimulationCommand::Serialization(error))
    })
}

#[tauri::command]
#[specta::specta]
pub async fn cancel_simulation(
    coordinator: State<'_, CoordinatorOfSimulations>,
    state: State<'_, StateOfApp>,
    id: String,
) -> Result<DtoOfSimulation, CommandErrorOfSimulation> {
    let id = id
        .parse::<IdOfSimulation>()
        .map_err(|_| ErrorOfSimulationCommand::InvalidSimulationIdentifier)?;
    coordinator
        .cancel(id)
        .await
        .map_err(ErrorOfSimulationCommand::Coordinator)
        .map_err(CommandErrorOfSimulation::from)?;
    let simulation = operations::get_simulation(&state.database, id)
        .await
        .map_err(|error| {
            CommandErrorOfSimulation::from(ErrorOfSimulationCommand::Operation(error))
        })?;
    DtoOfSimulation::try_from(simulation).map_err(|error| {
        CommandErrorOfSimulation::from(ErrorOfSimulationCommand::Serialization(error))
    })
}

#[cfg(test)]
mod tests {
    use super::{ensure_agents_are_compatible, unique_registered_agent_names};
    use crate::{
        features::simulations::operations::ErrorOfSimulationOperation,
        integrations::ludii::DtoOfLudiiAgentsForGame,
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
        let discovery = DtoOfLudiiAgentsForGame {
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
