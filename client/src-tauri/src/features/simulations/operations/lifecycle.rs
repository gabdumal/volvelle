use sqlx::SqlitePool;

use crate::{
    features::simulations::{
        model::{
            EventOfSimulationLifecycle, ResultOfTrial, Simulation, StatusOfTrial,
            TerminationReasonOfTrial, Trial,
        },
        persistence,
    },
    shared::domain::ids::IdOfSimulation,
};

use super::ErrorOfSimulationOperation;

pub async fn transition_simulation(
    database: &SqlitePool,
    id_of_simulation: IdOfSimulation,
    event: EventOfSimulationLifecycle,
    failure_message: Option<String>,
) -> Result<Simulation, ErrorOfSimulationOperation> {
    let mut simulation = persistence::get_simulation(database, id_of_simulation).await?;
    let previous_status = simulation.status();
    simulation.apply_lifecycle_event(event, failure_message)?;
    persistence::update_lifecycle_status(database, id_of_simulation, previous_status, &simulation)
        .await?;
    Ok(persistence::get_simulation(database, id_of_simulation).await?)
}

pub async fn start_trial(
    database: &SqlitePool,
    id_of_simulation: IdOfSimulation,
    number_of_trial: u32,
    worker_id: Option<&str>,
) -> Result<(), ErrorOfSimulationOperation> {
    persistence::start_trial(database, id_of_simulation, number_of_trial, worker_id).await?;
    Ok(())
}

pub async fn has_pending_trial(
    database: &SqlitePool,
    id_of_simulation: IdOfSimulation,
) -> Result<bool, ErrorOfSimulationOperation> {
    Ok(persistence::has_pending_trial(database, id_of_simulation).await?)
}

pub async fn claim_next_pending_trial(
    database: &SqlitePool,
    id_of_simulation: IdOfSimulation,
    worker_id: &str,
) -> Result<Option<Trial>, ErrorOfSimulationOperation> {
    Ok(persistence::claim_next_pending_trial(database, id_of_simulation, worker_id).await?)
}

pub async fn finish_trial(
    database: &SqlitePool,
    id_of_simulation: IdOfSimulation,
    number_of_trial: u32,
    status: StatusOfTrial,
    result: Option<ResultOfTrial>,
    message_of_failure: Option<String>,
) -> Result<(), ErrorOfSimulationOperation> {
    persistence::finish_trial(
        database,
        id_of_simulation,
        number_of_trial,
        status,
        result.as_ref(),
        message_of_failure.as_deref(),
    )
    .await?;
    Ok(())
}

pub async fn skip_pending_trials(
    database: &SqlitePool,
    id_of_simulation: IdOfSimulation,
    reason: TerminationReasonOfTrial,
) -> Result<u64, ErrorOfSimulationOperation> {
    Ok(persistence::skip_pending_trials(database, id_of_simulation, reason).await?)
}
