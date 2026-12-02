use sqlx::{FromRow, SqlitePool};
use thiserror::Error;

use crate::{
    features::variants::model::MetadataOfGame,
    shared::domain::ids::{IdOfSimulation, IdOfTrial, IdOfVariant},
};

use super::model::{
    AttributesOfReconstitutedSimulation, AttributesOfReconstitutedTrial, ConfigurationOfSimulation,
    FingerprintOfSimulationConfiguration, ReproducibilityOfSimulation, ResultOfTrial, Simulation,
    StatusOfSimulation, StatusOfTrial, TerminationReasonOfTrial, Trial,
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

#[derive(Debug, FromRow)]
struct RowOfSimulation {
    id: String,
    name: String,
    notes: String,
    json_of_configuration: String,
    reproducibility: String,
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
    #[error("The same guaranteed-reproducible configuration and seed already exist.")]
    DuplicateGuaranteedConfigurationAndSeed,
    #[error("The simulation was not found.")]
    SimulationNotFound,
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
    // Acquire SQLite's write reservation before reading. With WAL, two deferred
    // read-then-write transactions can otherwise race into SQLITE_BUSY_SNAPSHOT.
    let mut transaction = database.begin_with("BEGIN IMMEDIATE").await?;
    let json_of_configuration = serde_json::to_string(simulation.configuration())?;

    if simulation.reproducibility() == ReproducibilityOfSimulation::Guaranteed {
        let already_exists = sqlx::query_scalar::<_, i64>(
            "SELECT EXISTS(SELECT 1 FROM simulations \
             WHERE fingerprint_of_configuration = ? AND seed = ?)",
        )
        .bind(simulation.fingerprint_of_configuration().0.as_str())
        .bind(simulation.configuration().seed)
        .fetch_one(&mut *transaction)
        .await?;
        if already_exists != 0 {
            return Err(ErrorOfSimulationPersistence::DuplicateGuaranteedConfigurationAndSeed);
        }
    }

    let insert_result = sqlx::query(
        "INSERT INTO simulations \
         (id, name, notes, id_of_variant, seed, status, reproducibility, fingerprint_of_configuration, \
          version_of_fingerprint_algorithm, json_of_configuration, count_of_trials_requested) \
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
    )
    .bind(simulation.id().to_string())
    .bind(simulation.name().as_ref())
    .bind(simulation.notes().as_ref())
    .bind(simulation.configuration().variant.id.to_string())
    .bind(simulation.configuration().seed)
    .bind(database_status_of_simulation(simulation.status()))
    .bind(database_reproducibility(simulation.reproducibility()))
    .bind(simulation.fingerprint_of_configuration().0.as_str())
    .bind(super::model::VERSION_OF_SIMULATION_CONFIGURATION_FINGERPRINT)
    .bind(json_of_configuration)
    .bind(i64::from(simulation.configuration().count_of_trials_requested))
    .execute(&mut *transaction)
    .await;

    match insert_result {
        Ok(_) => {}
        Err(error)
            if simulation.reproducibility() == ReproducibilityOfSimulation::Guaranteed
                && error.as_database_error().is_some_and(|database_error| {
                    database_error
                        .message()
                        .contains("Duplicate guaranteed configuration and seed")
                        || (database_error.is_unique_violation()
                            && database_error
                                .message()
                                .contains("fingerprint_of_configuration")
                            && database_error.message().contains("seed"))
                }) =>
        {
            return Err(ErrorOfSimulationPersistence::DuplicateGuaranteedConfigurationAndSeed);
        }
        Err(error) => return Err(ErrorOfSimulationPersistence::Storage(error)),
    }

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
        "SELECT id, name, notes, json_of_configuration, reproducibility, fingerprint_of_configuration, \
         version_of_fingerprint_algorithm, status, message_of_failure, created_at, updated_at, started_at, finished_at \
         FROM simulations WHERE id = ?",
    )
    .bind(id_of_simulation.to_string())
    .fetch_optional(database)
    .await?
    .ok_or(ErrorOfSimulationPersistence::SimulationNotFound)?;
    build_simulation_from_row(row)
}

pub async fn list_simulations_of_variant(
    database: &SqlitePool,
    id_of_variant: IdOfVariant,
) -> Result<Vec<Simulation>, ErrorOfSimulationPersistence> {
    let rows = sqlx::query_as::<_, RowOfSimulation>(
        "SELECT id, name, notes, json_of_configuration, reproducibility, fingerprint_of_configuration, \
         version_of_fingerprint_algorithm, status, message_of_failure, created_at, updated_at, started_at, finished_at \
         FROM simulations WHERE id_of_variant = ? ORDER BY created_at DESC, id",
    )
    .bind(id_of_variant.to_string())
    .fetch_all(database)
    .await?;
    rows.into_iter().map(build_simulation_from_row).collect()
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
         message_of_failure, created_at, started_at, finished_at \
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
) -> Result<(), ErrorOfSimulationPersistence> {
    // Reserve the writer before checking status/trial ordering; deferred WAL
    // transactions can fail when upgraded after another simulation writes.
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

    let next_pending_trial = sqlx::query_scalar::<_, Option<i64>>(
        "SELECT MIN(number_of_trial) FROM trials_of_simulation WHERE id_of_simulation = ? AND status = 'pending'",
    )
    .bind(id_of_simulation.to_string())
    .fetch_one(&mut *transaction)
    .await?;
    if next_pending_trial != Some(i64::from(number_of_trial)) {
        return Err(ErrorOfSimulationPersistence::ConcurrentModification);
    }

    let count_of_unresolved_preceding_trials = sqlx::query_scalar::<_, i64>(
        "SELECT COUNT(*) FROM trials_of_simulation \
         WHERE id_of_simulation = ? AND number_of_trial < ? \
           AND status NOT IN ('completed', 'truncated')",
    )
    .bind(id_of_simulation.to_string())
    .bind(i64::from(number_of_trial))
    .fetch_one(&mut *transaction)
    .await?;
    if count_of_unresolved_preceding_trials > 0 {
        return Err(ErrorOfSimulationPersistence::ConcurrentModification);
    }

    let count_of_running_trials = sqlx::query_scalar::<_, i64>(
        "SELECT COUNT(*) FROM trials_of_simulation WHERE id_of_simulation = ? AND status = 'running'",
    )
    .bind(id_of_simulation.to_string())
    .fetch_one(&mut *transaction)
    .await?;
    if count_of_running_trials > 0 {
        return Err(ErrorOfSimulationPersistence::ConcurrentModification);
    }

    let result = sqlx::query(
        "UPDATE trials_of_simulation SET status = 'running', \
         started_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') \
         WHERE id_of_simulation = ? AND number_of_trial = ? AND status = 'pending'",
    )
    .bind(id_of_simulation.to_string())
    .bind(i64::from(number_of_trial))
    .execute(&mut *transaction)
    .await;
    let result = match result {
        Ok(result) => result,
        Err(error)
            if error.as_database_error().is_some_and(|database_error| {
                database_error.is_unique_violation()
                    && database_error.message().contains("id_of_simulation")
            }) =>
        {
            return Err(ErrorOfSimulationPersistence::ConcurrentModification);
        }
        Err(error) => return Err(ErrorOfSimulationPersistence::Storage(error)),
    };
    if result.rows_affected() == 0 {
        return Err(ErrorOfSimulationPersistence::ConcurrentModification);
    }
    transaction.commit().await?;
    Ok(())
}

pub async fn finish_trial(
    database: &SqlitePool,
    id_of_simulation: IdOfSimulation,
    number_of_trial: u32,
    status: StatusOfTrial,
    result_of_trial: Option<&ResultOfTrial>,
    message_of_failure: Option<&str>,
) -> Result<(), ErrorOfSimulationPersistence> {
    let simulation = get_simulation(database, id_of_simulation).await?;
    if let Some(result) = result_of_trial {
        super::model::validate_result_for_configuration(
            simulation.configuration(),
            status,
            result,
        )?;
    }

    let mut trial = get_trial_of_simulation(database, id_of_simulation, number_of_trial).await?;
    match status {
        StatusOfTrial::Completed => {
            trial.complete(result_of_trial.cloned().ok_or_else(|| {
                ErrorOfSimulationPersistence::Domain(
                    super::model::ErrorOfSimulation::InvalidTrialResult,
                )
            })?)?
        }
        StatusOfTrial::Truncated => {
            trial.truncate(result_of_trial.cloned().ok_or_else(|| {
                ErrorOfSimulationPersistence::Domain(
                    super::model::ErrorOfSimulation::InvalidTrialResult,
                )
            })?)?
        }
        StatusOfTrial::Cancelled => trial.cancel(result_of_trial.cloned())?,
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

    let result = sqlx::query(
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
    .execute(database)
    .await?;

    if result.rows_affected() == 0 {
        return Err(ErrorOfSimulationPersistence::ConcurrentModification);
    }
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
         message_of_failure, created_at, started_at, finished_at \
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
    let reproducibility = parse_reproducibility(&row.reproducibility)?;
    let fingerprint = FingerprintOfSimulationConfiguration(row.fingerprint_of_configuration);
    let status = parse_simulation_status(&row.status)?;
    Ok(Simulation::reconstitute(
        id,
        AttributesOfReconstitutedSimulation {
            name: row.name,
            notes: row.notes,
            configuration,
            reproducibility,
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

fn parse_reproducibility(
    value: &str,
) -> Result<ReproducibilityOfSimulation, ErrorOfSimulationPersistence> {
    serde_json::from_str(&format!("\"{value}\"")).map_err(|error| {
        ErrorOfSimulationPersistence::InvalidStoredData(format!(
            "invalid reproducibility classification: {error}"
        ))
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

fn database_reproducibility(value: ReproducibilityOfSimulation) -> &'static str {
    match value {
        ReproducibilityOfSimulation::Guaranteed => "guaranteed",
        ReproducibilityOfSimulation::BestEffort => "bestEffort",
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
    async fn only_guaranteed_reproducible_configurations_are_unique() {
        let (_directory, database, _id_of_variant) = database_with_variant().await;
        let index_is_partial = sqlx::query_scalar::<_, i64>(
            "SELECT partial FROM pragma_index_list('simulations') WHERE name = 'ux_simulations_guaranteed_configuration_and_seed'",
        )
        .fetch_one(&database)
        .await
        .unwrap();
        assert_eq!(index_is_partial, 1);
    }

    #[tokio::test]
    async fn database_rejects_new_guaranteed_run_when_prior_best_effort_run_used_same_seed_and_configuration()
     {
        let (_directory, database, id_of_variant) = database_with_variant().await;
        let insert = "INSERT INTO simulations \
            (id, name, notes, id_of_variant, seed, status, reproducibility, fingerprint_of_configuration, \
             version_of_fingerprint_algorithm, json_of_configuration, count_of_trials_requested) \
            VALUES (?, 'Simulation', '', ?, 42, 'queued', ?, 'same-configuration', 1, '{}', 1)";

        sqlx::query(insert)
            .bind(IdOfSimulation::new_v4().to_string())
            .bind(id_of_variant.to_string())
            .bind("bestEffort")
            .execute(&database)
            .await
            .unwrap();

        let guaranteed_duplicate = sqlx::query(insert)
            .bind(IdOfSimulation::new_v4().to_string())
            .bind(id_of_variant.to_string())
            .bind("guaranteed")
            .execute(&database)
            .await;
        assert!(guaranteed_duplicate.is_err());

        sqlx::query(insert)
            .bind(IdOfSimulation::new_v4().to_string())
            .bind(id_of_variant.to_string())
            .bind("bestEffort")
            .execute(&database)
            .await
            .unwrap();
    }
}
