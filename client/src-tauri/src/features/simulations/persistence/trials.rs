use crate::shared::domain::ids::IdOfTrialAttempt;

use super::*;

pub async fn list_trials_of_simulation(
    database: &SqlitePool,
    id_of_simulation: IdOfSimulation,
) -> Result<Vec<Trial>, ErrorOfSimulationPersistence> {
    let rows = sqlx::query_as::<_, RowOfTrial>(
        "SELECT id, id_of_simulation, number_of_trial, status, termination_reason, json_of_result, \
         message_of_failure, \
         (SELECT attempt.worker_instance_id FROM trial_attempts AS attempt \
          WHERE attempt.id_of_trial = trials_of_simulation.id ORDER BY attempt.attempt_number DESC LIMIT 1) AS worker_id, \
         created_at, started_at, finished_at \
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
        "UPDATE trials_of_simulation SET status = 'running', \
         started_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') \
         WHERE id_of_simulation = ? AND number_of_trial = ? AND status = 'pending'",
    )
    .bind(id_of_simulation.to_string())
    .bind(i64::from(number_of_trial))
    .execute(&mut *transaction)
    .await?;
    if result.rows_affected() == 0 {
        return Err(ErrorOfSimulationPersistence::ConcurrentModification);
    }
    if let Some(worker_id) = worker_id {
        insert_trial_attempt(
            &mut transaction,
            id_of_simulation,
            number_of_trial,
            worker_id,
            0,
        )
        .await?;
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
    slot_index: u32,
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
        "UPDATE trials_of_simulation SET status = 'running', \n         started_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') \n         WHERE id_of_simulation = ? AND number_of_trial = ? AND status = 'pending'",
    )
    .bind(id_of_simulation.to_string())
    .bind(number_of_trial)
    .execute(&mut *transaction)
    .await?;
    if claimed.rows_affected() != 1 {
        return Err(ErrorOfSimulationPersistence::ConcurrentModification);
    }
    insert_trial_attempt(
        &mut transaction,
        id_of_simulation,
        u32::try_from(number_of_trial).map_err(|_| {
            ErrorOfSimulationPersistence::InvalidStoredData(
                "Trial number is outside the supported range".to_owned(),
            )
        })?,
        worker_id,
        slot_index,
    )
    .await?;

    let row = sqlx::query_as::<_, RowOfTrial>(
        "SELECT id, id_of_simulation, number_of_trial, status, termination_reason, json_of_result, \n         message_of_failure, \
         (SELECT attempt.worker_instance_id FROM trial_attempts AS attempt \
          WHERE attempt.id_of_trial = trials_of_simulation.id ORDER BY attempt.attempt_number DESC LIMIT 1) AS worker_id, \
         created_at, started_at, finished_at \n         FROM trials_of_simulation WHERE id_of_simulation = ? AND number_of_trial = ?",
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
    finish_trial_with_attempt_status(
        database,
        id_of_simulation,
        number_of_trial,
        requested_status,
        result_of_trial,
        message_of_failure,
        None,
    )
    .await
}

pub async fn interrupt_trial(
    database: &SqlitePool,
    id_of_simulation: IdOfSimulation,
    number_of_trial: u32,
    message_of_failure: &str,
) -> Result<(), ErrorOfSimulationPersistence> {
    finish_trial_with_attempt_status(
        database,
        id_of_simulation,
        number_of_trial,
        StatusOfTrial::Failed,
        None,
        Some(message_of_failure),
        Some("interrupted"),
    )
    .await
}

async fn finish_trial_with_attempt_status(
    database: &SqlitePool,
    id_of_simulation: IdOfSimulation,
    number_of_trial: u32,
    requested_status: StatusOfTrial,
    result_of_trial: Option<&ResultOfTrial>,
    message_of_failure: Option<&str>,
    attempt_status_override: Option<&str>,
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

    if !matches!(status_of_simulation.as_str(), "running" | "pausing") {
        return Err(ErrorOfSimulationPersistence::ConcurrentModification);
    }

    // Pause is cooperative: already-running RPCs are allowed to return naturally
    // while the simulation is `pausing`, and their complete results are persisted.
    let status = requested_status;
    let result_of_trial = result_of_trial.cloned();

    if let Some(result) = result_of_trial.as_ref() {
        super::super::model::validate_result_for_configuration(
            simulation.configuration(),
            status,
            result,
        )?;
    }

    let row = sqlx::query_as::<_, RowOfTrial>(
        "SELECT id, id_of_simulation, number_of_trial, status, termination_reason, json_of_result, \
         message_of_failure, \
         (SELECT attempt.worker_instance_id FROM trial_attempts AS attempt \
          WHERE attempt.id_of_trial = trials_of_simulation.id ORDER BY attempt.attempt_number DESC LIMIT 1) AS worker_id, \
         created_at, started_at, finished_at \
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
                    super::super::model::ErrorOfSimulation::InvalidTrialResult,
                )
            })?)?;
        }
        StatusOfTrial::Truncated => {
            trial.truncate(result_of_trial.ok_or_else(|| {
                ErrorOfSimulationPersistence::Domain(
                    super::super::model::ErrorOfSimulation::InvalidTrialResult,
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
                super::super::model::ErrorOfSimulation::InvalidTrialResult,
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
    let status_of_attempt = attempt_status_override.unwrap_or(match status {
        StatusOfTrial::Completed | StatusOfTrial::Truncated => "completed",
        StatusOfTrial::Cancelled => "cancelled",
        StatusOfTrial::Failed => "failed",
        _ => return Err(ErrorOfSimulationPersistence::ConcurrentModification),
    });
    sqlx::query(
        "UPDATE trial_attempts SET status = ?, finished_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now'), \
         failure_code = CASE WHEN ? = 'interrupted' THEN 'process_interrupted' \
                             WHEN ? = 'failed' THEN 'execution_failure' ELSE NULL END, \
         message_of_failure = ? \
         WHERE id_of_trial = (SELECT id FROM trials_of_simulation WHERE id_of_simulation = ? AND number_of_trial = ?) \
           AND status = 'running'",
    )
    .bind(status_of_attempt)
    .bind(status_of_attempt)
    .bind(status_of_attempt)
    .bind(message_of_failure)
    .bind(id_of_simulation.to_string())
    .bind(i64::from(number_of_trial))
    .execute(&mut *transaction)
    .await?;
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
        TerminationReasonOfTrial::SimulationCancelled | TerminationReasonOfTrial::SimulationFailed
    ) {
        return Err(ErrorOfSimulationPersistence::Domain(
            super::super::model::ErrorOfSimulation::InvalidTrialTransition,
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

async fn insert_trial_attempt(
    transaction: &mut sqlx::Transaction<'_, sqlx::Sqlite>,
    id_of_simulation: IdOfSimulation,
    number_of_trial: u32,
    worker_instance_id: &str,
    slot_index: u32,
) -> Result<(), ErrorOfSimulationPersistence> {
    let id_of_trial = sqlx::query_scalar::<_, String>(
        "SELECT id FROM trials_of_simulation WHERE id_of_simulation = ? AND number_of_trial = ?",
    )
    .bind(id_of_simulation.to_string())
    .bind(i64::from(number_of_trial))
    .fetch_optional(&mut **transaction)
    .await?
    .ok_or(ErrorOfSimulationPersistence::TrialNotFound)?;
    let attempt_number = sqlx::query_scalar::<_, i64>(
        "SELECT COALESCE(MAX(attempt_number), 0) + 1 FROM trial_attempts WHERE id_of_trial = ?",
    )
    .bind(&id_of_trial)
    .fetch_one(&mut **transaction)
    .await?;
    let id_of_attempt = IdOfTrialAttempt::new_v4().to_string();
    sqlx::query(
        "INSERT INTO trial_attempts (id, id_of_trial, attempt_number, status, worker_instance_id, slot_index) \
         VALUES (?, ?, ?, 'running', ?, ?)",
    )
    .bind(id_of_attempt)
    .bind(id_of_trial)
    .bind(attempt_number)
    .bind(worker_instance_id)
    .bind(i64::from(slot_index))
    .execute(&mut **transaction)
    .await?;
    Ok(())
}

pub async fn get_trial_of_simulation(
    database: &SqlitePool,
    id_of_simulation: IdOfSimulation,
    number_of_trial: u32,
) -> Result<Trial, ErrorOfSimulationPersistence> {
    let row = sqlx::query_as::<_, RowOfTrial>(
        "SELECT id, id_of_simulation, number_of_trial, status, termination_reason, json_of_result, \
         message_of_failure, \
         (SELECT attempt.worker_instance_id FROM trial_attempts AS attempt \
          WHERE attempt.id_of_trial = trials_of_simulation.id ORDER BY attempt.attempt_number DESC LIMIT 1) AS worker_id, \
         created_at, started_at, finished_at \
         FROM trials_of_simulation WHERE id_of_simulation = ? AND number_of_trial = ?",
    )
    .bind(id_of_simulation.to_string())
    .bind(i64::from(number_of_trial))
    .fetch_optional(database)
    .await?
    .ok_or(ErrorOfSimulationPersistence::TrialNotFound)?;
    build_trial_from_row(row)
}
