use super::*;

/// Atomically activates the FIFO head and acquires the database-enforced
/// simulation execution lease. Returns `None` when another simulation owns the
/// lease or the queue is empty.
pub async fn activate_next_queued_simulation(
    database: &SqlitePool,
) -> Result<Option<IdOfSimulation>, ErrorOfSimulationPersistence> {
    let mut transaction = database.begin_with("BEGIN IMMEDIATE").await?;

    let id_of_active_simulation = sqlx::query_scalar::<_, String>(
        "SELECT id_of_simulation FROM simulation_execution_lease WHERE singleton = 1",
    )
    .fetch_optional(&mut *transaction)
    .await?;
    if id_of_active_simulation.is_some() {
        transaction.commit().await?;
        return Ok(None);
    }

    let Some(id_of_simulation) = sqlx::query_scalar::<_, String>(
        "SELECT id_of_simulation FROM simulation_queue ORDER BY queue_sequence LIMIT 1",
    )
    .fetch_optional(&mut *transaction)
    .await?
    else {
        transaction.commit().await?;
        return Ok(None);
    };
    // Validate the persisted identifier before activating the row. If stored data
    // is corrupt, dropping the transaction must leave the queue head queued rather
    // than committing an active lease that Rust cannot address.
    let id_of_simulation = id_of_simulation
        .parse::<IdOfSimulation>()
        .map_err(|error| ErrorOfSimulationPersistence::InvalidStoredData(error.to_string()))?;

    let result = sqlx::query(
        "UPDATE simulations SET status = 'running', \
         started_at = COALESCE(started_at, strftime('%Y-%m-%dT%H:%M:%fZ', 'now')), \
         updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') \
         WHERE id = ? AND status = 'queued'",
    )
    .bind(id_of_simulation.to_string())
    .execute(&mut *transaction)
    .await?;
    if result.rows_affected() != 1 {
        return Err(ErrorOfSimulationPersistence::ConcurrentModification);
    }

    transaction.commit().await?;
    Ok(Some(id_of_simulation))
}

pub async fn list_queued_simulations(
    database: &SqlitePool,
) -> Result<Vec<(u32, Simulation)>, ErrorOfSimulationPersistence> {
    let ids = sqlx::query_scalar::<_, String>(
        "SELECT id_of_simulation FROM simulation_queue ORDER BY queue_sequence",
    )
    .fetch_all(database)
    .await?;

    let mut queued = Vec::with_capacity(ids.len());
    for (index, id) in ids.into_iter().enumerate() {
        let id = id
            .parse::<IdOfSimulation>()
            .map_err(|error| ErrorOfSimulationPersistence::InvalidStoredData(error.to_string()))?;
        let queue_position = u32::try_from(index + 1).map_err(|_| {
            ErrorOfSimulationPersistence::InvalidStoredData(
                "The simulation queue position exceeds the supported range".to_owned(),
            )
        })?;
        queued.push((queue_position, get_simulation(database, id).await?));
    }
    Ok(queued)
}

pub async fn get_simulation_queue_status(
    database: &SqlitePool,
) -> Result<StatusOfSimulationQueue, ErrorOfSimulationPersistence> {
    let (id_of_active_simulation, count_of_queued_simulations) =
        sqlx::query_as::<_, (Option<String>, i64)>(
            "SELECT \
                (SELECT id_of_simulation FROM simulation_execution_lease WHERE singleton = 1), \
                (SELECT COUNT(*) FROM simulation_queue)",
        )
        .fetch_one(database)
        .await?;

    let id_of_active_simulation = id_of_active_simulation
        .map(|id| {
            id.parse::<IdOfSimulation>()
                .map_err(|error| ErrorOfSimulationPersistence::InvalidStoredData(error.to_string()))
        })
        .transpose()?;

    Ok(StatusOfSimulationQueue {
        id_of_active_simulation,
        count_of_queued_simulations: u32::try_from(count_of_queued_simulations).map_err(|_| {
            ErrorOfSimulationPersistence::InvalidStoredData(
                "The simulation queue count exceeds the supported range".to_owned(),
            )
        })?,
    })
}
