use tauri::State;

use crate::{
    app::state::StateOfApp,
    integrations::ludii::{DtoOfLudiiAgentsForGame, RuntimeOfLudii},
    shared::domain::ids::{IdOfSimulation, IdOfVariant},
};

use super::{
    coordinator::CoordinatorOfSimulations,
    dto::{
        DtoOfQueuedSimulation, DtoOfSimulation, DtoOfSimulationQueueStatus,
        DtoOfSummaryOfSimulation, DtoOfTrial, RequestToCreateSimulation,
    },
    errors::{CommandErrorOfSimulation, ErrorOfSimulationCommand},
    operations::{self, AssessmentOfExecutionEnvironment},
    persistence,
};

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

    ludii_runtime
        .list_agents_for_game(&variant.content_of_source, &variant.options_in_effect)
        .map_err(ErrorOfSimulationCommand::RuntimeUnavailable)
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
    let id_of_variant = request
        .id_of_variant
        .parse::<IdOfVariant>()
        .map_err(|_| ErrorOfSimulationCommand::InvalidVariantIdentifier)?;
    let variant = persistence::get_variant_snapshot(&state.database, id_of_variant)
        .await
        .map_err(|error| ErrorOfSimulationCommand::Operation(error.into()))?;
    let runtime_agents = ludii_runtime
        .list_agents_for_game(&variant.content_of_source, &variant.options_in_effect)
        .map_err(ErrorOfSimulationCommand::RuntimeUnavailable)?;

    let assessments_of_agents = runtime_agents
        .registered_agents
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

    let request = operations::RequestToCreateSimulation::try_from(request)
        .map_err(ErrorOfSimulationCommand::InvalidRequest)?;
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
