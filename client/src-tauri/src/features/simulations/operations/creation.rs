use sqlx::SqlitePool;

use crate::{
    features::simulations::{
        model::{AttributesOfSimulation, Participant, Simulation, SnapshotOfVariant},
        persistence,
    },
    shared::domain::ids::IdOfSimulation,
};

use super::{
    ErrorOfSimulationOperation, MetadataOfExecutionEnvironment, RequestToCreateSimulation,
};

pub async fn update_annotations_of_simulation(
    database: &SqlitePool,
    id_of_simulation: IdOfSimulation,
    name: String,
    notes: String,
) -> Result<Simulation, ErrorOfSimulationOperation> {
    let mut simulation = persistence::get_simulation(database, id_of_simulation).await?;
    simulation
        .update_annotations(name, notes)
        .map_err(ErrorOfSimulationOperation::InvalidAnnotations)?;
    persistence::update_annotations_of_simulation(database, &simulation).await?;

    Ok(persistence::get_simulation(database, id_of_simulation).await?)
}

pub async fn delete_simulation(
    database: &SqlitePool,
    id_of_simulation: IdOfSimulation,
) -> Result<(), ErrorOfSimulationOperation> {
    persistence::delete_simulation(database, id_of_simulation).await?;
    Ok(())
}

/// Creates a simulation from the exact variant snapshot inspected by the Ludii runtime.
/// The variant reference is protected by a foreign key in the same SQLite transaction
/// that inserts the simulation and its initial trials.
pub async fn create_simulation_from_snapshot(
    database: &SqlitePool,
    request: RequestToCreateSimulation,
    metadata: MetadataOfExecutionEnvironment,
    stored_variant: persistence::SnapshotOfVariantFromDatabase,
) -> Result<Simulation, ErrorOfSimulationOperation> {
    let participants = request
        .participants
        .into_iter()
        .map(|participant| Participant {
            number_of_participant: participant.number_of_participant,
            registered_agent_strategy_name: participant.registered_agent_strategy_name,
        })
        .collect();

    let simulation = Simulation::build(AttributesOfSimulation {
        name: request.name,
        notes: request.notes,
        variant: SnapshotOfVariant {
            id: stored_variant.id,
            content_of_source: stored_variant.content_of_source,
            fingerprint_of_source_content: stored_variant.fingerprint_of_source_content,
            fingerprint: stored_variant.fingerprint,
            selections: stored_variant.selections,
        },
        count_of_trials_requested: request.count_of_trials_requested,
        max_turns_per_player: request.max_turns_per_player,
        participants,
        version_of_ludii: metadata.version_of_ludii,
        version_of_java: metadata.version_of_java,
    })?;

    let id_of_simulation = *simulation.id();
    persistence::insert_simulation(database, &simulation).await?;
    Ok(persistence::get_simulation(database, id_of_simulation).await?)
}
