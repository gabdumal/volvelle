use sqlx::SqlitePool;

use crate::{features::simulations::persistence, shared::domain::ids::IdOfSimulation};

use super::{ErrorOfSimulationOperation, SimulationWithAncestry, StatusOfSimulationQueue};

#[derive(Debug, Clone, PartialEq)]
pub struct QueuedSimulation {
    pub queue_position: u32,
    pub simulation: SimulationWithAncestry,
}

pub async fn activate_next_queued_simulation(
    database: &SqlitePool,
) -> Result<Option<IdOfSimulation>, ErrorOfSimulationOperation> {
    Ok(persistence::activate_next_queued_simulation(database).await?)
}

pub async fn get_simulation_queue_status(
    database: &SqlitePool,
) -> Result<StatusOfSimulationQueue, ErrorOfSimulationOperation> {
    let status = persistence::get_simulation_queue_status(database).await?;
    Ok(StatusOfSimulationQueue {
        id_of_active_simulation: status.id_of_active_simulation,
        count_of_queued_simulations: status.count_of_queued_simulations,
    })
}

pub async fn list_queued_simulations(
    database: &SqlitePool,
) -> Result<Vec<QueuedSimulation>, ErrorOfSimulationOperation> {
    Ok(persistence::list_queued_simulations_with_ancestry(database)
        .await?
        .into_iter()
        .map(|(queue_position, simulation)| QueuedSimulation {
            queue_position,
            simulation,
        })
        .collect())
}
