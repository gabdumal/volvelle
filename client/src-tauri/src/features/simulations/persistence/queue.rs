use super::mapping::{RowOfSimulationWithAncestry, build_simulation_with_ancestry};
use super::*;

/// The durable queue is the ordered set of rows with status `queued`. No mirror
/// queue table or database lease is needed: the writer transaction and the
/// unique active-simulation index serialize activation.
pub async fn activate_next_queued_simulation(
    database: &SqlitePool,
) -> Result<Option<IdOfSimulation>, ErrorOfSimulationPersistence> {
    let mut transaction = database.begin_with("BEGIN IMMEDIATE").await?;
    let active = sqlx::query_scalar::<_, i64>(
        "SELECT EXISTS(SELECT 1 FROM simulations WHERE status IN ('running','pausing'))",
    )
    .fetch_one(&mut *transaction)
    .await?;
    if active != 0 {
        transaction.commit().await?;
        return Ok(None);
    }

    let Some(id) = sqlx::query_scalar::<_, String>(
        "SELECT id FROM simulations WHERE status = 'queued' ORDER BY queued_at, created_at, id LIMIT 1",
    ).fetch_optional(&mut *transaction).await? else {
        transaction.commit().await?;
        return Ok(None);
    };
    let id = id.parse::<IdOfSimulation>().map_err(|error| {
        ErrorOfSimulationPersistence::InvalidStoredData(format!(
            "invalid queued simulation identifier: {error}"
        ))
    })?;
    let updated = sqlx::query(
        "UPDATE simulations SET status = 'running', \
         started_at = COALESCE(started_at, strftime('%Y-%m-%dT%H:%M:%fZ','now')), \
         updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') \
         WHERE id = ? AND status = 'queued'",
    )
    .bind(id.to_string())
    .execute(&mut *transaction)
    .await?;
    if updated.rows_affected() != 1 {
        return Err(ErrorOfSimulationPersistence::ConcurrentModification);
    }
    transaction.commit().await?;
    Ok(Some(id))
}

pub async fn get_simulation_queue_status(
    database: &SqlitePool,
) -> Result<Option<IdOfSimulation>, ErrorOfSimulationPersistence> {
    let active = sqlx::query_scalar::<_, String>(
        "SELECT id FROM simulations WHERE status IN ('running','pausing') LIMIT 1",
    )
    .fetch_optional(database)
    .await?;
    let id_of_active_simulation = active
        .map(|id| {
            id.parse::<IdOfSimulation>().map_err(|error| {
                ErrorOfSimulationPersistence::InvalidStoredData(format!(
                    "invalid active simulation identifier: {error}"
                ))
            })
        })
        .transpose()?;
    Ok(id_of_active_simulation)
}

/// Returns dispatchable queued simulations first, followed by paused simulations awaiting resume.
pub async fn list_queued_simulations_with_ancestry(
    database: &SqlitePool,
) -> Result<Vec<(u32, SimulationWithAncestry)>, ErrorOfSimulationPersistence> {
    let rows = sqlx::query_as::<_, RowOfSimulationWithAncestry>(
        "SELECT simulations.id, simulations.name, simulations.notes, \
         simulations.json_of_configuration, simulations.fingerprint_of_configuration, \
         simulations.status, simulations.message_of_failure, simulations.created_at, \
         simulations.updated_at, simulations.started_at, simulations.finished_at, \
         variants.id_of_prototype, prototypes.id_of_project \
         FROM simulations \
         INNER JOIN variants_of_prototype AS variants ON variants.id = simulations.id_of_variant \
         INNER JOIN prototypes ON prototypes.id = variants.id_of_prototype \
         WHERE simulations.status IN ('queued', 'paused') \
         ORDER BY CASE simulations.status WHEN 'queued' THEN 0 ELSE 1 END, \
                  simulations.queued_at, simulations.created_at, simulations.id",
    )
    .fetch_all(database)
    .await?;

    rows.into_iter()
        .enumerate()
        .map(|(index, row)| {
            let position = u32::try_from(index + 1).map_err(|_| {
                ErrorOfSimulationPersistence::InvalidStoredData(
                    "The simulation queue position exceeds the supported range".to_owned(),
                )
            })?;
            Ok((position, build_simulation_with_ancestry(row)?))
        })
        .collect()
}
