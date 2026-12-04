use sqlx::{FromRow, SqlitePool};
use thiserror::Error;

use crate::{
    features::variants::model::MetadataOfGame,
    shared::domain::ids::{IdOfProject, IdOfSimulation, IdOfTrial, IdOfVariant},
};

use super::model::{
    AttributesOfReconstitutedSimulation, AttributesOfReconstitutedTrial, ConfigurationOfSimulation,
    FingerprintOfSimulationConfiguration, ResultOfTrial, Simulation, StatusOfSimulation,
    StatusOfTrial, TerminationReasonOfTrial, Trial,
};

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct SnapshotOfVariantFromStorage {
    pub id: IdOfVariant,
    pub content_of_source: String,
    pub fingerprint_of_source_content: String,
    pub fingerprint: String,
    pub options_in_effect: Vec<String>,
    pub metadata_of_game: MetadataOfGame,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct StatusOfSimulationQueue {
    pub id_of_active_simulation: Option<IdOfSimulation>,
    pub count_of_queued_simulations: u32,
}

#[derive(Debug, FromRow)]
struct RowOfSimulation {
    id: String,
    name: String,
    notes: String,
    master_seed: i64,
    json_of_configuration: String,
    fingerprint_of_configuration: String,
    version_of_fingerprint_algorithm: i64,
    status: String,
    message_of_failure: Option<String>,
    created_at: String,
    updated_at: String,
    started_at: Option<String>,
    finished_at: Option<String>,
}

#[derive(Debug, FromRow)]
struct RowOfTrial {
    id: String,
    id_of_simulation: String,
    number_of_trial: i64,
    status: String,
    termination_reason: Option<String>,
    json_of_result: Option<String>,
    message_of_failure: Option<String>,
    worker_id: Option<String>,
    created_at: String,
    started_at: Option<String>,
    finished_at: Option<String>,
}

#[derive(Debug, Error)]
pub enum ErrorOfSimulationPersistence {
    #[error("Simulation database operation failed: {0}")]
    Storage(#[from] sqlx::Error),
    #[error("Simulation JSON serialization failed: {0}")]
    Serialization(#[from] serde_json::Error),
    #[error("Stored simulation data is invalid: {0}")]
    InvalidStoredData(String),
    #[error("The requested variant does not exist.")]
    VariantNotFound,
    #[error("The simulation was not found.")]
    SimulationNotFound,
    #[error("The simulation must reach a terminal state before it can be deleted.")]
    SimulationNotInactive,
    #[error("The trial was not found.")]
    TrialNotFound,
    #[error("The simulation or trial changed concurrently. Reload it and retry.")]
    ConcurrentModification,
    #[error("A simulation cannot pause or finalize while trial execution is unresolved.")]
    InvalidFinalization,
    #[error("Stored simulation uses unsupported configuration fingerprint version {0}.")]
    UnsupportedVersionOfFingerprint(i64),
    #[error("The simulation domain operation failed: {0}")]
    Domain(#[from] super::model::ErrorOfSimulation),
}

pub async fn get_variant_snapshot(
    database: &SqlitePool,
    id_of_variant: IdOfVariant,
) -> Result<SnapshotOfVariantFromStorage, ErrorOfSimulationPersistence> {
    let row = sqlx::query_as::<_, (String, String, String, String)>(
        "SELECT variants.fingerprint, variants.json_of_options_in_effect, \
         variants.json_of_metadata_of_game, prototypes.content \
         FROM variants_of_prototype AS variants \
         INNER JOIN prototypes ON prototypes.id = variants.id_of_prototype \
         WHERE variants.id = ?",
    )
    .bind(id_of_variant.to_string())
    .fetch_optional(database)
    .await?
    .ok_or(ErrorOfSimulationPersistence::VariantNotFound)?;

    let options_in_effect = serde_json::from_str(&row.1)?;
    let metadata_of_game: MetadataOfGame = serde_json::from_str(&row.2)?;
    if metadata_of_game.count_of_players.unwrap_or_default() <= 0 {
        return Err(ErrorOfSimulationPersistence::InvalidStoredData(
            "Variant has no valid player count".to_owned(),
        ));
    }

    Ok(SnapshotOfVariantFromStorage {
        id: id_of_variant,
        content_of_source: row.3.clone(),
        fingerprint_of_source_content: super::model::fingerprint_of_ludii_source(&row.3),
        fingerprint: row.0,
        options_in_effect,
        metadata_of_game,
    })
}

pub async fn insert_simulation(
    database: &SqlitePool,
    simulation: &Simulation,
) -> Result<(), ErrorOfSimulationPersistence> {
    // Acquire SQLite's writer reservation before inserting the simulation and its
    // trials. The migration's AFTER INSERT trigger appends queued simulations to
    // the persistent FIFO queue in this same transaction.
    let mut transaction = database.begin_with("BEGIN IMMEDIATE").await?;
    let json_of_configuration = serde_json::to_string(simulation.configuration())?;

    sqlx::query(
        "INSERT INTO simulations \
         (id, name, notes, id_of_variant, master_seed, status, fingerprint_of_configuration, \
          version_of_fingerprint_algorithm, json_of_configuration, count_of_trials_requested) \
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
    )
    .bind(simulation.id().to_string())
    .bind(simulation.name().as_ref())
    .bind(simulation.notes().as_ref())
    .bind(simulation.configuration().variant.id.to_string())
    .bind(simulation.configuration().master_seed)
    .bind(database_status_of_simulation(simulation.status()))
    .bind(simulation.fingerprint_of_configuration().0.as_str())
    .bind(super::model::VERSION_OF_SIMULATION_CONFIGURATION_FINGERPRINT)
    .bind(json_of_configuration)
    .bind(i64::from(
        simulation.configuration().count_of_trials_requested,
    ))
    .execute(&mut *transaction)
    .await?;

    for number in 1..=simulation.configuration().count_of_trials_requested {
        let id_of_trial = IdOfTrial::new_v4();
        sqlx::query(
            "INSERT INTO trials_of_simulation (id, id_of_simulation, number_of_trial, status) \
             VALUES (?, ?, ?, 'pending')",
        )
        .bind(id_of_trial.to_string())
        .bind(simulation.id().to_string())
        .bind(i64::from(number))
        .execute(&mut *transaction)
        .await?;
    }

    transaction.commit().await?;
    Ok(())
}

pub async fn get_simulation(
    database: &SqlitePool,
    id_of_simulation: IdOfSimulation,
) -> Result<Simulation, ErrorOfSimulationPersistence> {
    let row = sqlx::query_as::<_, RowOfSimulation>(
        "SELECT id, name, notes, master_seed, json_of_configuration, fingerprint_of_configuration, \
         version_of_fingerprint_algorithm, status, message_of_failure, created_at, updated_at, started_at, finished_at \
         FROM simulations WHERE id = ?",
    )
    .bind(id_of_simulation.to_string())
    .fetch_optional(database)
    .await?
    .ok_or(ErrorOfSimulationPersistence::SimulationNotFound)?;
    build_simulation_from_row(row)
}

pub async fn update_annotations_of_simulation(
    database: &SqlitePool,
    simulation: &Simulation,
) -> Result<(), ErrorOfSimulationPersistence> {
    let result = sqlx::query(
        "UPDATE simulations SET name = ?, notes = ?, \
         updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE id = ?",
    )
    .bind(simulation.name().as_ref())
    .bind(simulation.notes().as_ref())
    .bind(simulation.id().to_string())
    .execute(database)
    .await?;

    if result.rows_affected() == 0 {
        return Err(ErrorOfSimulationPersistence::SimulationNotFound);
    }

    Ok(())
}

pub async fn delete_simulation(
    database: &SqlitePool,
    id_of_simulation: IdOfSimulation,
) -> Result<(), ErrorOfSimulationPersistence> {
    let mut transaction = database.begin_with("BEGIN IMMEDIATE").await?;
    let status = sqlx::query_scalar::<_, String>("SELECT status FROM simulations WHERE id = ?")
        .bind(id_of_simulation.to_string())
        .fetch_optional(&mut *transaction)
        .await?
        .ok_or(ErrorOfSimulationPersistence::SimulationNotFound)?;

    if !matches!(
        status.as_str(),
        "completed" | "stopped" | "cancelled" | "failed"
    ) {
        return Err(ErrorOfSimulationPersistence::SimulationNotInactive);
    }

    let result = sqlx::query("DELETE FROM simulations WHERE id = ?")
        .bind(id_of_simulation.to_string())
        .execute(&mut *transaction)
        .await?;

    if result.rows_affected() == 0 {
        return Err(ErrorOfSimulationPersistence::SimulationNotFound);
    }

    transaction.commit().await?;
    Ok(())
}

pub async fn list_ids_of_simulations_of_project(
    database: &SqlitePool,
    id_of_project: IdOfProject,
) -> Result<Vec<IdOfSimulation>, ErrorOfSimulationPersistence> {
    let ids = sqlx::query_scalar::<_, String>(
        "SELECT simulations.id \
         FROM simulations \
         INNER JOIN variants_of_prototype ON variants_of_prototype.id = simulations.id_of_variant \
         INNER JOIN prototypes ON prototypes.id = variants_of_prototype.id_of_prototype \
         WHERE prototypes.id_of_project = ? \
         ORDER BY simulations.created_at, simulations.id",
    )
    .bind(id_of_project.to_string())
    .fetch_all(database)
    .await?;

    ids.into_iter()
        .map(|id| {
            id.parse::<IdOfSimulation>().map_err(|error| {
                ErrorOfSimulationPersistence::InvalidStoredData(format!(
                    "invalid simulation identifier while listing project descendants: {error}"
                ))
            })
        })
        .collect()
}

pub async fn list_simulations_of_variant(
    database: &SqlitePool,
    id_of_variant: IdOfVariant,
) -> Result<Vec<Simulation>, ErrorOfSimulationPersistence> {
    let rows = sqlx::query_as::<_, RowOfSimulation>(
        "SELECT id, name, notes, master_seed, json_of_configuration, fingerprint_of_configuration, \
         version_of_fingerprint_algorithm, status, message_of_failure, created_at, updated_at, started_at, finished_at \
         FROM simulations WHERE id_of_variant = ? ORDER BY created_at DESC, id",
    )
    .bind(id_of_variant.to_string())
    .fetch_all(database)
    .await?;
    rows.into_iter().map(build_simulation_from_row).collect()
}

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

pub async fn update_lifecycle_status(
    database: &SqlitePool,
    id_of_simulation: IdOfSimulation,
    expected_status: StatusOfSimulation,
    simulation_after_transition: &Simulation,
) -> Result<(), ErrorOfSimulationPersistence> {
    let next_status = simulation_after_transition.status();
    let is_terminal = next_status.is_terminal();
    let reason_to_skip = match next_status {
        StatusOfSimulation::Stopped => Some(TerminationReasonOfTrial::SimulationStopped),
        StatusOfSimulation::Cancelled => Some(TerminationReasonOfTrial::SimulationCancelled),
        StatusOfSimulation::Failed => Some(TerminationReasonOfTrial::SimulationFailed),
        _ => None,
    };
    // Keep lifecycle validation and its write atomic across concurrent simulations.
    let mut transaction = database.begin_with("BEGIN IMMEDIATE").await?;

    if is_terminal || next_status == StatusOfSimulation::Paused {
        let count_of_running_trials = sqlx::query_scalar::<_, i64>(
            "SELECT COUNT(*) FROM trials_of_simulation WHERE id_of_simulation = ? AND status = 'running'",
        )
        .bind(id_of_simulation.to_string())
        .fetch_one(&mut *transaction)
        .await?;
        if count_of_running_trials > 0 {
            return Err(ErrorOfSimulationPersistence::InvalidFinalization);
        }

        if next_status == StatusOfSimulation::Completed {
            let count_of_unresolved_trials = sqlx::query_scalar::<_, i64>(
                "SELECT COUNT(*) FROM trials_of_simulation WHERE id_of_simulation = ? AND status NOT IN ('completed', 'truncated')",
            )
            .bind(id_of_simulation.to_string())
            .fetch_one(&mut *transaction)
            .await?;
            if count_of_unresolved_trials > 0 {
                return Err(ErrorOfSimulationPersistence::InvalidFinalization);
            }
        }
    }

    let result = sqlx::query(
        "UPDATE simulations SET status = ?, message_of_failure = ?, \
         started_at = CASE WHEN ? = 'running' THEN COALESCE(started_at, strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) ELSE started_at END, \
         finished_at = CASE WHEN ? = 1 THEN strftime('%Y-%m-%dT%H:%M:%fZ', 'now') ELSE NULL END, \
         updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') \
         WHERE id = ? AND status = ?",
    )
    .bind(database_status_of_simulation(next_status))
    .bind(simulation_after_transition.message_of_failure())
    .bind(database_status_of_simulation(next_status))
    .bind(if is_terminal { 1_i64 } else { 0_i64 })
    .bind(id_of_simulation.to_string())
    .bind(database_status_of_simulation(expected_status))
    .execute(&mut *transaction)
    .await?;

    if result.rows_affected() == 0 {
        return Err(ErrorOfSimulationPersistence::ConcurrentModification);
    }

    if let Some(reason) = reason_to_skip {
        sqlx::query(
            "UPDATE trials_of_simulation SET status = 'skipped', termination_reason = ?, \
             finished_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') \
             WHERE id_of_simulation = ? AND status = 'pending'",
        )
        .bind(database_termination_reason(reason))
        .bind(id_of_simulation.to_string())
        .execute(&mut *transaction)
        .await?;
    }

    transaction.commit().await?;
    Ok(())
}

pub async fn list_trials_of_simulation(
    database: &SqlitePool,
    id_of_simulation: IdOfSimulation,
) -> Result<Vec<Trial>, ErrorOfSimulationPersistence> {
    let rows = sqlx::query_as::<_, RowOfTrial>(
        "SELECT id, id_of_simulation, number_of_trial, status, termination_reason, json_of_result, \
         message_of_failure, worker_id, created_at, started_at, finished_at \
         FROM trials_of_simulation WHERE id_of_simulation = ? ORDER BY number_of_trial",
    )
    .bind(id_of_simulation.to_string())
    .fetch_all(database)
    .await?;
    rows.into_iter().map(build_trial_from_row).collect()
}

pub async fn start_trial(
    database: &SqlitePool,
    id_of_simulation: IdOfSimulation,
    number_of_trial: u32,
    worker_id: Option<&str>,
) -> Result<(), ErrorOfSimulationPersistence> {
    // Reserve SQLite's writer before checking the simulation and claiming the trial.
    // Multiple distinct trials may be claimed concurrently by the dispatcher;
    // the conditional update makes duplicate claims fail atomically.
    let mut transaction = database.begin_with("BEGIN IMMEDIATE").await?;
    let status_of_simulation =
        sqlx::query_scalar::<_, String>("SELECT status FROM simulations WHERE id = ?")
            .bind(id_of_simulation.to_string())
            .fetch_optional(&mut *transaction)
            .await?
            .ok_or(ErrorOfSimulationPersistence::SimulationNotFound)?;
    if status_of_simulation != "running" {
        return Err(ErrorOfSimulationPersistence::ConcurrentModification);
    }

    let result = sqlx::query(
        "UPDATE trials_of_simulation SET status = 'running', worker_id = ?, \
         started_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') \
         WHERE id_of_simulation = ? AND number_of_trial = ? AND status = 'pending'",
    )
    .bind(worker_id)
    .bind(id_of_simulation.to_string())
    .bind(i64::from(number_of_trial))
    .execute(&mut *transaction)
    .await?;
    if result.rows_affected() == 0 {
        return Err(ErrorOfSimulationPersistence::ConcurrentModification);
    }
    transaction.commit().await?;
    Ok(())
}

pub async fn has_pending_trial(
    database: &SqlitePool,
    id_of_simulation: IdOfSimulation,
) -> Result<bool, ErrorOfSimulationPersistence> {
    let exists = sqlx::query_scalar::<_, i64>(
        "SELECT EXISTS(SELECT 1 FROM trials_of_simulation \n         WHERE id_of_simulation = ? AND status = 'pending')",
    )
    .bind(id_of_simulation.to_string())
    .fetch_one(database)
    .await?;
    Ok(exists != 0)
}

/// Atomically claims the next pending trial for the active simulation.
/// The writer reservation is acquired before selecting a trial, so concurrent
/// claimers cannot observe and claim the same pending row.
pub async fn claim_next_pending_trial(
    database: &SqlitePool,
    id_of_simulation: IdOfSimulation,
    worker_id: &str,
) -> Result<Option<Trial>, ErrorOfSimulationPersistence> {
    let mut transaction = database.begin_with("BEGIN IMMEDIATE").await?;
    let status_of_simulation =
        sqlx::query_scalar::<_, String>("SELECT status FROM simulations WHERE id = ?")
            .bind(id_of_simulation.to_string())
            .fetch_optional(&mut *transaction)
            .await?
            .ok_or(ErrorOfSimulationPersistence::SimulationNotFound)?;
    if status_of_simulation != "running" {
        return Err(ErrorOfSimulationPersistence::ConcurrentModification);
    }

    let number_of_trial = sqlx::query_scalar::<_, i64>(
        "SELECT number_of_trial FROM trials_of_simulation \n         WHERE id_of_simulation = ? AND status = 'pending' \n         ORDER BY number_of_trial LIMIT 1",
    )
    .bind(id_of_simulation.to_string())
    .fetch_optional(&mut *transaction)
    .await?;
    let Some(number_of_trial) = number_of_trial else {
        transaction.commit().await?;
        return Ok(None);
    };

    let claimed = sqlx::query(
        "UPDATE trials_of_simulation SET status = 'running', worker_id = ?, \n         started_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') \n         WHERE id_of_simulation = ? AND number_of_trial = ? AND status = 'pending'",
    )
    .bind(worker_id)
    .bind(id_of_simulation.to_string())
    .bind(number_of_trial)
    .execute(&mut *transaction)
    .await?;
    if claimed.rows_affected() != 1 {
        return Err(ErrorOfSimulationPersistence::ConcurrentModification);
    }

    let row = sqlx::query_as::<_, RowOfTrial>(
        "SELECT id, id_of_simulation, number_of_trial, status, termination_reason, json_of_result, \n         message_of_failure, worker_id, created_at, started_at, finished_at \n         FROM trials_of_simulation WHERE id_of_simulation = ? AND number_of_trial = ?",
    )
    .bind(id_of_simulation.to_string())
    .bind(number_of_trial)
    .fetch_one(&mut *transaction)
    .await?;
    transaction.commit().await?;
    Ok(Some(build_trial_from_row(row)?))
}

pub async fn finish_trial(
    database: &SqlitePool,
    id_of_simulation: IdOfSimulation,
    number_of_trial: u32,
    requested_status: StatusOfTrial,
    result_of_trial: Option<&ResultOfTrial>,
    message_of_failure: Option<&str>,
) -> Result<(), ErrorOfSimulationPersistence> {
    // The configuration is immutable. Read it once for result validation, then
    // acquire the SQLite writer before inspecting lifecycle state and updating the
    // trial. This makes an already-committed cancellation win over a late worker
    // response without allowing a stale response to overwrite a terminal trial.
    let simulation = get_simulation(database, id_of_simulation).await?;
    let mut transaction = database.begin_with("BEGIN IMMEDIATE").await?;

    let status_of_simulation =
        sqlx::query_scalar::<_, String>("SELECT status FROM simulations WHERE id = ?")
            .bind(id_of_simulation.to_string())
            .fetch_optional(&mut *transaction)
            .await?
            .ok_or(ErrorOfSimulationPersistence::SimulationNotFound)?;

    if !matches!(
        status_of_simulation.as_str(),
        "running" | "pausing" | "stopping" | "cancelling"
    ) {
        return Err(ErrorOfSimulationPersistence::ConcurrentModification);
    }

    // Cancellation is forceful: once its lifecycle transition commits, every
    // still-running trial is cancelled even if its worker returns a success or
    // failure response at almost the same time. The transaction serializes this
    // decision against RequestCancel in update_lifecycle_status.
    let status = if status_of_simulation == "cancelling" {
        StatusOfTrial::Cancelled
    } else {
        requested_status
    };
    let result_of_trial = if status == StatusOfTrial::Cancelled {
        None
    } else {
        result_of_trial.cloned()
    };

    if let Some(result) = result_of_trial.as_ref() {
        super::model::validate_result_for_configuration(
            simulation.configuration(),
            status,
            result,
        )?;
    }

    let row = sqlx::query_as::<_, RowOfTrial>(
        "SELECT id, id_of_simulation, number_of_trial, status, termination_reason, json_of_result, \
         message_of_failure, worker_id, created_at, started_at, finished_at \
         FROM trials_of_simulation WHERE id_of_simulation = ? AND number_of_trial = ?",
    )
    .bind(id_of_simulation.to_string())
    .bind(i64::from(number_of_trial))
    .fetch_optional(&mut *transaction)
    .await?
    .ok_or(ErrorOfSimulationPersistence::TrialNotFound)?;
    let mut trial = build_trial_from_row(row)?;

    match status {
        StatusOfTrial::Completed => {
            trial.complete(result_of_trial.ok_or_else(|| {
                ErrorOfSimulationPersistence::Domain(
                    super::model::ErrorOfSimulation::InvalidTrialResult,
                )
            })?)?;
        }
        StatusOfTrial::Truncated => {
            trial.truncate(result_of_trial.ok_or_else(|| {
                ErrorOfSimulationPersistence::Domain(
                    super::model::ErrorOfSimulation::InvalidTrialResult,
                )
            })?)?;
        }
        StatusOfTrial::Cancelled => trial.cancel(result_of_trial)?,
        StatusOfTrial::Failed => trial.fail(
            message_of_failure
                .unwrap_or("Trial execution failed")
                .to_owned(),
        )?,
        _ => {
            return Err(ErrorOfSimulationPersistence::Domain(
                super::model::ErrorOfSimulation::InvalidTrialResult,
            ));
        }
    }

    let termination_reason = trial.termination_reason().map(database_termination_reason);
    let json_of_result = trial.result().map(serde_json::to_string).transpose()?;

    let updated = sqlx::query(
        "UPDATE trials_of_simulation SET status = ?, termination_reason = ?, json_of_result = ?, \
         message_of_failure = ?, finished_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') \
         WHERE id_of_simulation = ? AND number_of_trial = ? AND status = 'running'",
    )
    .bind(database_status_of_trial(trial.status()))
    .bind(termination_reason)
    .bind(json_of_result)
    .bind(trial.message_of_failure())
    .bind(id_of_simulation.to_string())
    .bind(i64::from(number_of_trial))
    .execute(&mut *transaction)
    .await?;

    if updated.rows_affected() != 1 {
        return Err(ErrorOfSimulationPersistence::ConcurrentModification);
    }
    transaction.commit().await?;
    Ok(())
}

pub async fn skip_pending_trials(
    database: &SqlitePool,
    id_of_simulation: IdOfSimulation,
    reason: TerminationReasonOfTrial,
) -> Result<u64, ErrorOfSimulationPersistence> {
    if !matches!(
        reason,
        TerminationReasonOfTrial::SimulationStopped
            | TerminationReasonOfTrial::SimulationCancelled
            | TerminationReasonOfTrial::SimulationFailed
    ) {
        return Err(ErrorOfSimulationPersistence::Domain(
            super::model::ErrorOfSimulation::InvalidTrialTransition,
        ));
    }
    let result = sqlx::query(
        "UPDATE trials_of_simulation SET status = 'skipped', termination_reason = ?, \
         finished_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') \
         WHERE id_of_simulation = ? AND status = 'pending'",
    )
    .bind(database_termination_reason(reason))
    .bind(id_of_simulation.to_string())
    .execute(database)
    .await?;
    Ok(result.rows_affected())
}

pub async fn get_trial_of_simulation(
    database: &SqlitePool,
    id_of_simulation: IdOfSimulation,
    number_of_trial: u32,
) -> Result<Trial, ErrorOfSimulationPersistence> {
    let row = sqlx::query_as::<_, RowOfTrial>(
        "SELECT id, id_of_simulation, number_of_trial, status, termination_reason, json_of_result, \
         message_of_failure, worker_id, created_at, started_at, finished_at \
         FROM trials_of_simulation WHERE id_of_simulation = ? AND number_of_trial = ?",
    )
    .bind(id_of_simulation.to_string())
    .bind(i64::from(number_of_trial))
    .fetch_optional(database)
    .await?
    .ok_or(ErrorOfSimulationPersistence::TrialNotFound)?;
    build_trial_from_row(row)
}

fn build_simulation_from_row(
    row: RowOfSimulation,
) -> Result<Simulation, ErrorOfSimulationPersistence> {
    let id = row.id.parse::<IdOfSimulation>().map_err(|error| {
        ErrorOfSimulationPersistence::InvalidStoredData(format!(
            "invalid simulation identifier: {error}"
        ))
    })?;
    if row.version_of_fingerprint_algorithm
        != super::model::VERSION_OF_SIMULATION_CONFIGURATION_FINGERPRINT
    {
        return Err(
            ErrorOfSimulationPersistence::UnsupportedVersionOfFingerprint(
                row.version_of_fingerprint_algorithm,
            ),
        );
    }
    let configuration: ConfigurationOfSimulation =
        serde_json::from_str(&row.json_of_configuration)?;
    if configuration.master_seed != row.master_seed {
        return Err(ErrorOfSimulationPersistence::InvalidStoredData(
            "The stored master seed column does not match the immutable configuration snapshot"
                .to_owned(),
        ));
    }
    let fingerprint = FingerprintOfSimulationConfiguration(row.fingerprint_of_configuration);
    let status = parse_simulation_status(&row.status)?;
    Ok(Simulation::reconstitute(
        id,
        AttributesOfReconstitutedSimulation {
            name: row.name,
            notes: row.notes,
            configuration,
            stored_fingerprint_of_configuration: fingerprint,
            status,
            message_of_failure: row.message_of_failure,
            created_at: row.created_at,
            updated_at: row.updated_at,
            started_at: row.started_at,
            finished_at: row.finished_at,
        },
    )?)
}

fn build_trial_from_row(row: RowOfTrial) -> Result<Trial, ErrorOfSimulationPersistence> {
    let id = row.id.parse::<IdOfTrial>().map_err(|error| {
        ErrorOfSimulationPersistence::InvalidStoredData(format!(
            "invalid trial identifier: {error}"
        ))
    })?;
    let id_of_simulation = row
        .id_of_simulation
        .parse::<IdOfSimulation>()
        .map_err(|error| {
            ErrorOfSimulationPersistence::InvalidStoredData(format!(
                "invalid owning simulation identifier: {error}"
            ))
        })?;
    let number = u32::try_from(row.number_of_trial).map_err(|_| {
        ErrorOfSimulationPersistence::InvalidStoredData(
            "Trial number is outside the supported range".to_owned(),
        )
    })?;
    let result = row
        .json_of_result
        .map(|json| serde_json::from_str(&json))
        .transpose()?;
    Ok(Trial::reconstitute(
        id,
        AttributesOfReconstitutedTrial {
            id_of_simulation,
            number,
            status: parse_trial_status(&row.status)?,
            termination_reason: row
                .termination_reason
                .as_deref()
                .map(parse_termination_reason)
                .transpose()?,
            result,
            message_of_failure: row.message_of_failure,
            worker_id: row.worker_id,
            created_at: row.created_at,
            started_at: row.started_at,
            finished_at: row.finished_at,
        },
    )?)
}

fn parse_simulation_status(
    value: &str,
) -> Result<StatusOfSimulation, ErrorOfSimulationPersistence> {
    serde_json::from_str(&format!("\"{value}\"")).map_err(|error| {
        ErrorOfSimulationPersistence::InvalidStoredData(format!(
            "invalid simulation status: {error}"
        ))
    })
}

fn parse_trial_status(value: &str) -> Result<StatusOfTrial, ErrorOfSimulationPersistence> {
    serde_json::from_str(&format!("\"{value}\"")).map_err(|error| {
        ErrorOfSimulationPersistence::InvalidStoredData(format!("invalid trial status: {error}"))
    })
}

fn parse_termination_reason(
    value: &str,
) -> Result<TerminationReasonOfTrial, ErrorOfSimulationPersistence> {
    serde_json::from_str(&format!("\"{value}\"")).map_err(|error| {
        ErrorOfSimulationPersistence::InvalidStoredData(format!(
            "invalid trial termination reason: {error}"
        ))
    })
}

fn database_status_of_simulation(status: StatusOfSimulation) -> &'static str {
    match status {
        StatusOfSimulation::Queued => "queued",
        StatusOfSimulation::Running => "running",
        StatusOfSimulation::Pausing => "pausing",
        StatusOfSimulation::Paused => "paused",
        StatusOfSimulation::Stopping => "stopping",
        StatusOfSimulation::Cancelling => "cancelling",
        StatusOfSimulation::Completed => "completed",
        StatusOfSimulation::Stopped => "stopped",
        StatusOfSimulation::Cancelled => "cancelled",
        StatusOfSimulation::Failed => "failed",
    }
}

fn database_status_of_trial(status: StatusOfTrial) -> &'static str {
    match status {
        StatusOfTrial::Pending => "pending",
        StatusOfTrial::Running => "running",
        StatusOfTrial::Completed => "completed",
        StatusOfTrial::Truncated => "truncated",
        StatusOfTrial::Cancelled => "cancelled",
        StatusOfTrial::Failed => "failed",
        StatusOfTrial::Skipped => "skipped",
    }
}

fn database_termination_reason(value: TerminationReasonOfTrial) -> &'static str {
    match value {
        TerminationReasonOfTrial::GameEnded => "gameEnded",
        TerminationReasonOfTrial::MaxTurnLimitReached => "maxTurnLimitReached",
        TerminationReasonOfTrial::ForceCancelled => "forceCancelled",
        TerminationReasonOfTrial::ExecutionFailure => "executionFailure",
        TerminationReasonOfTrial::SimulationStopped => "simulationStopped",
        TerminationReasonOfTrial::SimulationCancelled => "simulationCancelled",
        TerminationReasonOfTrial::SimulationFailed => "simulationFailed",
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::infrastructure::database::connect_database;
    use crate::shared::domain::ids::IdOfPrototype;
    use tempfile::tempdir;

    async fn database_with_variant() -> (tempfile::TempDir, SqlitePool, IdOfVariant) {
        let directory = tempdir().unwrap();
        let database = connect_database(directory.path().join("volvelle.sqlite3"))
            .await
            .unwrap();
        let id_of_project = "project-1";
        let id_of_prototype = IdOfPrototype::new_v4().to_string();
        let id_of_variant = IdOfVariant::new_v4();

        sqlx::query("INSERT INTO projects (id, name, key_of_name, notes) VALUES (?, 'Project', 'project', '')")
            .bind(id_of_project).execute(&database).await.unwrap();
        sqlx::query("INSERT INTO prototypes (id, id_of_project, name, key_of_name, notes, name_of_source_file, content) VALUES (?, ?, 'Prototype', 'prototype', '', 'game.lud', '(game \"test\")')")
            .bind(&id_of_prototype).bind(id_of_project).execute(&database).await.unwrap();
        sqlx::query("INSERT INTO catalogues_of_variants_of_prototype (id_of_prototype, json_of_inspection, count_of_candidates, count_of_successful_candidates, count_of_failed_candidates, version_of_fingerprint_algorithm) VALUES (?, '{}', 1, 1, 0, 1)")
            .bind(&id_of_prototype).execute(&database).await.unwrap();
        sqlx::query("INSERT INTO variants_of_prototype (id, id_of_prototype, name, key_of_name, notes, fingerprint, version_of_fingerprint, json_of_options_in_effect, json_of_primary_origin, json_of_metadata_of_game) VALUES (?, ?, NULL, NULL, '', 'variant-fingerprint', 1, '[]', '{\"kind\":\"defaultGame\"}', '{\"name\":\"Tic-Tac-Toe\",\"countOfPlayers\":2,\"countOfBoardSites\":9}')")
            .bind(id_of_variant.to_string()).bind(&id_of_prototype).execute(&database).await.unwrap();
        (directory, database, id_of_variant)
    }

    #[tokio::test]
    async fn deletes_terminal_simulation_and_cascades_its_trial_history() {
        let (_directory, database, id_of_variant) = database_with_variant().await;
        let id_of_simulation = IdOfSimulation::new_v4();
        sqlx::query(
            "INSERT INTO simulations \
             (id, name, notes, id_of_variant, master_seed, status, fingerprint_of_configuration, \
              version_of_fingerprint_algorithm, json_of_configuration, count_of_trials_requested) \
             VALUES (?, 'Simulation to delete', '', ?, 42, 'queued', 'fingerprint', 4, '{}', 1)",
        )
        .bind(id_of_simulation.to_string())
        .bind(id_of_variant.to_string())
        .execute(&database)
        .await
        .unwrap();
        sqlx::query(
            "INSERT INTO trials_of_simulation (id, id_of_simulation, number_of_trial, status) \
             VALUES (?, ?, 1, 'pending')",
        )
        .bind(IdOfTrial::new_v4().to_string())
        .bind(id_of_simulation.to_string())
        .execute(&database)
        .await
        .unwrap();

        let trial_id = sqlx::query_scalar::<_, String>(
            "SELECT id FROM trials_of_simulation WHERE id_of_simulation = ?",
        )
        .bind(id_of_simulation.to_string())
        .fetch_one(&database)
        .await
        .unwrap();
        let standalone_trial_deletion =
            sqlx::query("DELETE FROM trials_of_simulation WHERE id = ?")
                .bind(trial_id)
                .execute(&database)
                .await;
        assert!(standalone_trial_deletion.is_err());

        sqlx::query("UPDATE simulations SET status = 'cancelled' WHERE id = ?")
            .bind(id_of_simulation.to_string())
            .execute(&database)
            .await
            .unwrap();

        delete_simulation(&database, id_of_simulation)
            .await
            .unwrap();

        let simulation_count =
            sqlx::query_scalar::<_, i64>("SELECT COUNT(*) FROM simulations WHERE id = ?")
                .bind(id_of_simulation.to_string())
                .fetch_one(&database)
                .await
                .unwrap();
        let trial_count = sqlx::query_scalar::<_, i64>(
            "SELECT COUNT(*) FROM trials_of_simulation WHERE id_of_simulation = ?",
        )
        .bind(id_of_simulation.to_string())
        .fetch_one(&database)
        .await
        .unwrap();
        assert_eq!(simulation_count, 0);
        assert_eq!(trial_count, 0);
    }

    #[tokio::test]
    async fn refuses_to_delete_a_queued_simulation_before_lifecycle_cancellation() {
        let (_directory, database, id_of_variant) = database_with_variant().await;
        let id_of_simulation = IdOfSimulation::new_v4();
        sqlx::query(
            "INSERT INTO simulations \
             (id, name, notes, id_of_variant, master_seed, status, fingerprint_of_configuration, \
              version_of_fingerprint_algorithm, json_of_configuration, count_of_trials_requested) \
             VALUES (?, 'Queued simulation', '', ?, 42, 'queued', 'fingerprint', 4, '{}', 1)",
        )
        .bind(id_of_simulation.to_string())
        .bind(id_of_variant.to_string())
        .execute(&database)
        .await
        .unwrap();

        let result = delete_simulation(&database, id_of_simulation).await;

        assert!(matches!(
            result,
            Err(ErrorOfSimulationPersistence::SimulationNotInactive)
        ));
        let queue_count = sqlx::query_scalar::<_, i64>(
            "SELECT COUNT(*) FROM simulation_queue WHERE id_of_simulation = ?",
        )
        .bind(id_of_simulation.to_string())
        .fetch_one(&database)
        .await
        .unwrap();
        assert_eq!(queue_count, 1);
    }

    #[tokio::test]
    async fn reads_variant_snapshot_and_hashes_the_exact_source_content() {
        let (_directory, database, id_of_variant) = database_with_variant().await;
        let snapshot = get_variant_snapshot(&database, id_of_variant)
            .await
            .unwrap();
        assert_eq!(snapshot.metadata_of_game.count_of_players, Some(2));
        assert_eq!(snapshot.options_in_effect, Vec::<String>::new());
        assert_eq!(snapshot.fingerprint, "variant-fingerprint");
        assert_eq!(
            snapshot.fingerprint_of_source_content,
            super::super::model::fingerprint_of_ludii_source("(game \"test\")"),
        );
    }

    #[tokio::test]
    async fn schema_enqueues_simulations_in_fifo_order() {
        let (_directory, database, id_of_variant) = database_with_variant().await;
        let insert = "INSERT INTO simulations \
            (id, name, notes, id_of_variant, master_seed, status, fingerprint_of_configuration, \
             version_of_fingerprint_algorithm, json_of_configuration, count_of_trials_requested) \
            VALUES (?, 'Simulation', '', ?, 42, 'queued', 'same-configuration', 4, '{}', 1)";
        let first = IdOfSimulation::new_v4();
        let second = IdOfSimulation::new_v4();

        for id in [first, second] {
            sqlx::query(insert)
                .bind(id.to_string())
                .bind(id_of_variant.to_string())
                .execute(&database)
                .await
                .unwrap();
        }

        let queued = sqlx::query_as::<_, (String, i64)>(
            "SELECT id_of_simulation, queue_sequence FROM simulation_queue ORDER BY queue_sequence",
        )
        .fetch_all(&database)
        .await
        .unwrap();
        assert_eq!(queued.len(), 2);
        assert_eq!(queued[0].0, first.to_string());
        assert_eq!(queued[1].0, second.to_string());
        assert!(queued[0].1 < queued[1].1);
    }

    #[tokio::test]
    async fn database_requires_new_simulations_to_enter_through_the_queue() {
        let (_directory, database, id_of_variant) = database_with_variant().await;
        let direct_active_insert = sqlx::query(
            "INSERT INTO simulations \
             (id, name, notes, id_of_variant, master_seed, status, fingerprint_of_configuration, \
              version_of_fingerprint_algorithm, json_of_configuration, count_of_trials_requested) \
             VALUES (?, 'Simulation', '', ?, 42, 'running', 'fingerprint', 4, '{}', 1)",
        )
        .bind(IdOfSimulation::new_v4().to_string())
        .bind(id_of_variant.to_string())
        .execute(&database)
        .await;
        assert!(direct_active_insert.is_err());
    }

    #[tokio::test]
    async fn database_rejects_starting_a_later_simulation_before_the_fifo_head() {
        let (_directory, database, id_of_variant) = database_with_variant().await;
        let insert = "INSERT INTO simulations \
            (id, name, notes, id_of_variant, master_seed, status, fingerprint_of_configuration, \
             version_of_fingerprint_algorithm, json_of_configuration, count_of_trials_requested) \
            VALUES (?, 'Simulation', '', ?, 42, 'queued', 'same-configuration', 4, '{}', 1)";
        let first = IdOfSimulation::new_v4();
        let second = IdOfSimulation::new_v4();
        for id in [first, second] {
            sqlx::query(insert)
                .bind(id.to_string())
                .bind(id_of_variant.to_string())
                .execute(&database)
                .await
                .unwrap();
        }

        let start_of_second = sqlx::query("UPDATE simulations SET status = 'running' WHERE id = ?")
            .bind(second.to_string())
            .execute(&database)
            .await;
        assert!(start_of_second.is_err());

        let queued = sqlx::query_scalar::<_, String>(
            "SELECT id_of_simulation FROM simulation_queue ORDER BY queue_sequence",
        )
        .fetch_all(&database)
        .await
        .unwrap();
        assert_eq!(queued, vec![first.to_string(), second.to_string()]);
    }

    #[tokio::test]
    async fn paused_simulation_reenters_the_queue_at_the_tail() {
        let (_directory, database, id_of_variant) = database_with_variant().await;
        let insert = "INSERT INTO simulations \
            (id, name, notes, id_of_variant, master_seed, status, fingerprint_of_configuration, \
             version_of_fingerprint_algorithm, json_of_configuration, count_of_trials_requested) \
            VALUES (?, 'Simulation', '', ?, 42, ?, 'same-configuration', 4, '{}', 1)";
        let first = IdOfSimulation::new_v4();
        let second = IdOfSimulation::new_v4();
        for (id, status) in [(first, "queued"), (second, "queued")] {
            sqlx::query(insert)
                .bind(id.to_string())
                .bind(id_of_variant.to_string())
                .bind(status)
                .execute(&database)
                .await
                .unwrap();
        }

        sqlx::query("UPDATE simulations SET status = 'running' WHERE id = ?")
            .bind(first.to_string())
            .execute(&database)
            .await
            .unwrap();
        sqlx::query("UPDATE simulations SET status = 'pausing' WHERE id = ?")
            .bind(first.to_string())
            .execute(&database)
            .await
            .unwrap();
        sqlx::query("UPDATE simulations SET status = 'paused' WHERE id = ?")
            .bind(first.to_string())
            .execute(&database)
            .await
            .unwrap();

        let bypass_of_queue = sqlx::query("UPDATE simulations SET status = 'running' WHERE id = ?")
            .bind(first.to_string())
            .execute(&database)
            .await;
        assert!(bypass_of_queue.is_err());

        sqlx::query("UPDATE simulations SET status = 'queued' WHERE id = ?")
            .bind(first.to_string())
            .execute(&database)
            .await
            .unwrap();

        let queued = sqlx::query_scalar::<_, String>(
            "SELECT id_of_simulation FROM simulation_queue ORDER BY queue_sequence",
        )
        .fetch_all(&database)
        .await
        .unwrap();
        assert_eq!(queued, vec![second.to_string(), first.to_string()]);
    }

    #[tokio::test]
    async fn database_enforces_a_single_active_simulation_lease() {
        let (_directory, database, id_of_variant) = database_with_variant().await;
        let insert = "INSERT INTO simulations \
            (id, name, notes, id_of_variant, master_seed, status, fingerprint_of_configuration, \
             version_of_fingerprint_algorithm, json_of_configuration, count_of_trials_requested) \
            VALUES (?, 'Simulation', '', ?, 42, 'queued', 'same-configuration', 4, '{}', 1)";
        let first = IdOfSimulation::new_v4();
        let second = IdOfSimulation::new_v4();
        for id in [first, second] {
            sqlx::query(insert)
                .bind(id.to_string())
                .bind(id_of_variant.to_string())
                .execute(&database)
                .await
                .unwrap();
        }

        sqlx::query("UPDATE simulations SET status = 'running' WHERE id = ?")
            .bind(first.to_string())
            .execute(&database)
            .await
            .unwrap();
        let second_start = sqlx::query("UPDATE simulations SET status = 'running' WHERE id = ?")
            .bind(second.to_string())
            .execute(&database)
            .await;
        assert!(second_start.is_err());

        let lease_owner = sqlx::query_scalar::<_, String>(
            "SELECT id_of_simulation FROM simulation_execution_lease WHERE singleton = 1",
        )
        .fetch_one(&database)
        .await
        .unwrap();
        assert_eq!(lease_owner, first.to_string());

        let delete_active_lease =
            sqlx::query("DELETE FROM simulation_execution_lease WHERE singleton = 1")
                .execute(&database)
                .await;
        assert!(delete_active_lease.is_err());
    }

    #[tokio::test]
    async fn database_allows_parallel_trials_but_only_one_running_trial_per_worker() {
        let (_directory, database, id_of_variant) = database_with_variant().await;
        let insert = "INSERT INTO simulations \
            (id, name, notes, id_of_variant, master_seed, status, fingerprint_of_configuration, \
             version_of_fingerprint_algorithm, json_of_configuration, count_of_trials_requested) \
            VALUES (?, 'Simulation', '', ?, 42, 'queued', 'same-configuration', 4, '{}', 3)";
        let id_of_simulation = IdOfSimulation::new_v4();
        sqlx::query(insert)
            .bind(id_of_simulation.to_string())
            .bind(id_of_variant.to_string())
            .execute(&database)
            .await
            .unwrap();
        sqlx::query("UPDATE simulations SET status = 'running' WHERE id = ?")
            .bind(id_of_simulation.to_string())
            .execute(&database)
            .await
            .unwrap();

        for number in 1..=3 {
            sqlx::query(
                "INSERT INTO trials_of_simulation (id, id_of_simulation, number_of_trial, status) \
                 VALUES (?, ?, ?, 'pending')",
            )
            .bind(IdOfTrial::new_v4().to_string())
            .bind(id_of_simulation.to_string())
            .bind(number)
            .execute(&database)
            .await
            .unwrap();
        }
        for number in 1..=2 {
            sqlx::query(
                "UPDATE trials_of_simulation SET status = 'running', worker_id = ?, \
                 started_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') \
                 WHERE id_of_simulation = ? AND number_of_trial = ?",
            )
            .bind(format!("worker-{number}"))
            .bind(id_of_simulation.to_string())
            .bind(number)
            .execute(&database)
            .await
            .unwrap();
        }

        let running = sqlx::query_as::<_, (i64, String)>(
            "SELECT number_of_trial, worker_id FROM trials_of_simulation \
             WHERE id_of_simulation = ? AND status = 'running' ORDER BY number_of_trial",
        )
        .bind(id_of_simulation.to_string())
        .fetch_all(&database)
        .await
        .unwrap();
        assert_eq!(running.len(), 2);
        assert_eq!(running[0], (1, "worker-1".to_owned()));
        assert_eq!(running[1], (2, "worker-2".to_owned()));

        let duplicate_worker = sqlx::query(
            "UPDATE trials_of_simulation SET status = 'running', worker_id = 'worker-1' \
             WHERE id_of_simulation = ? AND number_of_trial = 3",
        )
        .bind(id_of_simulation.to_string())
        .execute(&database)
        .await;
        assert!(duplicate_worker.is_err());

        // A worker becomes available again only after its current trial is terminal.
        sqlx::query(
            "UPDATE trials_of_simulation SET status = 'completed', \
             termination_reason = 'gameEnded', json_of_result = '{}', \
             finished_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') \
             WHERE id_of_simulation = ? AND number_of_trial = 1",
        )
        .bind(id_of_simulation.to_string())
        .execute(&database)
        .await
        .unwrap();
        sqlx::query(
            "UPDATE trials_of_simulation SET status = 'running', worker_id = 'worker-1', \
             started_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') \
             WHERE id_of_simulation = ? AND number_of_trial = 3",
        )
        .bind(id_of_simulation.to_string())
        .execute(&database)
        .await
        .unwrap();

        let reassignment = sqlx::query(
            "UPDATE trials_of_simulation SET worker_id = 'worker-other' \
             WHERE id_of_simulation = ? AND number_of_trial = 2",
        )
        .bind(id_of_simulation.to_string())
        .execute(&database)
        .await;
        assert!(reassignment.is_err());
    }
}
