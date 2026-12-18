use crate::shared::domain::ids::IdOfTrialAttempt;

use super::mapping::{parse_simulation_status, parse_termination_reason, parse_trial_status};

use super::*;

#[cfg(test)]
pub async fn list_trials_of_simulation(
    database: &SqlitePool,
    id_of_simulation: IdOfSimulation,
) -> Result<Vec<Trial>, ErrorOfSimulationPersistence> {
    // This full-history loader remains for domain tests and explicit internal use.
    // User-facing history uses get_trial_summaries() and never joins result payloads.
    let rows = sqlx::query_as::<_, RowOfTrial>(
        "SELECT trial.id, trial.id_of_simulation, trial.number_of_trial, trial.seed_of_game, \
         trial.status, trial.termination_reason, payload.json_of_result, trial.message_of_failure, \
         trial.created_at, trial.started_at, trial.finished_at \
         FROM trials_of_simulation AS trial \
         LEFT JOIN trial_result_payloads AS payload ON payload.id_of_trial = trial.id \
         WHERE trial.id_of_simulation = ? ORDER BY trial.number_of_trial",
    )
    .bind(id_of_simulation.to_string())
    .fetch_all(database)
    .await?;
    rows.into_iter().map(build_trial_from_row).collect()
}

#[derive(Debug, sqlx::FromRow)]
struct RowOfTrialSummary {
    id: String,
    id_of_simulation: String,
    number_of_trial: i64,
    status: String,
    termination_reason: Option<String>,
    number_of_winning_player: Option<i64>,
    duration_in_milliseconds: Option<i64>,
    count_of_moves: Option<i64>,
    message_of_failure: Option<String>,
    created_at: String,
    started_at: Option<String>,
    finished_at: Option<String>,
}

/// Returns compact, paginated Trial history. The query intentionally does not
/// join or deserialize trial_result_payloads.
pub async fn get_trial_summaries(
    database: &SqlitePool,
    id_of_simulation: IdOfSimulation,
    limit: u32,
    offset: u32,
) -> Result<PageOfTrialSummaries, ErrorOfSimulationPersistence> {
    let limit = limit.clamp(1, 100);
    let rows = sqlx::query_as::<_, RowOfTrialSummary>(
        "SELECT id, id_of_simulation, number_of_trial, status, termination_reason, \
         number_of_winning_player, duration_in_milliseconds, count_of_moves, \
         message_of_failure, created_at, started_at, finished_at \
         FROM trials_of_simulation WHERE id_of_simulation = ? \
         ORDER BY number_of_trial LIMIT ? OFFSET ?",
    )
    .bind(id_of_simulation.to_string())
    .bind(i64::from(limit) + 1)
    .bind(i64::from(offset))
    .fetch_all(database)
    .await?;

    let has_more = rows.len() > limit as usize;
    let items = rows
        .into_iter()
        .take(limit as usize)
        .map(|row| {
            let id = row.id.parse::<IdOfTrial>().map_err(|error| {
                ErrorOfSimulationPersistence::InvalidStoredData(format!(
                    "invalid Trial identifier: {error}"
                ))
            })?;
            let id_of_simulation =
                row.id_of_simulation
                    .parse::<IdOfSimulation>()
                    .map_err(|error| {
                        ErrorOfSimulationPersistence::InvalidStoredData(format!(
                            "invalid Simulation identifier: {error}"
                        ))
                    })?;
            let number = u32::try_from(row.number_of_trial).map_err(|_| {
                ErrorOfSimulationPersistence::InvalidStoredData(
                    "Trial number is outside the supported range".to_owned(),
                )
            })?;
            let number_of_winning_player = row
                .number_of_winning_player
                .map(u32::try_from)
                .transpose()
                .map_err(|_| {
                    ErrorOfSimulationPersistence::InvalidStoredData(
                        "Winning player number is outside the supported range".to_owned(),
                    )
                })?;
            let duration_in_milliseconds = row
                .duration_in_milliseconds
                .map(u64::try_from)
                .transpose()
                .map_err(|_| {
                    ErrorOfSimulationPersistence::InvalidStoredData(
                        "Trial duration is negative".to_owned(),
                    )
                })?;
            let count_of_moves =
                row.count_of_moves
                    .map(u64::try_from)
                    .transpose()
                    .map_err(|_| {
                        ErrorOfSimulationPersistence::InvalidStoredData(
                            "Trial move count is negative".to_owned(),
                        )
                    })?;
            Ok(TrialSummary {
                id,
                id_of_simulation,
                number,
                status: parse_trial_status(&row.status)?,
                termination_reason: row
                    .termination_reason
                    .as_deref()
                    .map(parse_termination_reason)
                    .transpose()?,
                number_of_winning_player,
                duration_in_milliseconds,
                count_of_moves,
                message_of_failure: row.message_of_failure,
                created_at: row.created_at,
                started_at: row.started_at,
                finished_at: row.finished_at,
            })
        })
        .collect::<Result<Vec<_>, ErrorOfSimulationPersistence>>()?;

    Ok(PageOfTrialSummaries {
        items,
        next_offset: has_more.then_some(offset.saturating_add(limit)),
    })
}

pub async fn get_trial_result_payload(
    database: &SqlitePool,
    id_of_trial: IdOfTrial,
) -> Result<Option<String>, ErrorOfSimulationPersistence> {
    let result = sqlx::query_as::<_, (Option<String>,)>(
        "SELECT payload.json_of_result FROM trials_of_simulation AS trial \
         LEFT JOIN trial_result_payloads AS payload ON payload.id_of_trial = trial.id \
         WHERE trial.id = ?",
    )
    .bind(id_of_trial.to_string())
    .fetch_optional(database)
    .await?
    .ok_or(ErrorOfSimulationPersistence::TrialNotFound)?;
    Ok(result.0)
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct CountsOfTrialProgress {
    pub status: StatusOfSimulation,
    pub count_of_trials_requested: u32,
    pub pending: u32,
    pub running: u32,
    pub completed: u32,
    pub truncated: u32,
    pub cancelled: u32,
    pub failed: u32,
    pub skipped: u32,
}

#[derive(Debug, sqlx::FromRow)]
struct RowOfTrialProgressCounts {
    status: String,
    count_of_trials_requested: i64,
    pending: i64,
    running: i64,
    completed: i64,
    truncated: i64,
    cancelled: i64,
    failed: i64,
    skipped: i64,
}

/// Reads only compact Simulation and Trial columns for coalesced live progress events.
/// It deliberately does not deserialize the frozen Simulation configuration or result payloads.
pub async fn get_trial_progress_counts(
    database: &SqlitePool,
    id_of_simulation: IdOfSimulation,
) -> Result<CountsOfTrialProgress, ErrorOfSimulationPersistence> {
    let row = sqlx::query_as::<_, RowOfTrialProgressCounts>(
        "SELECT simulation.status, simulation.count_of_trials_requested, \
           COUNT(trial.id) FILTER (WHERE trial.status = 'pending') AS pending, \
           COUNT(trial.id) FILTER (WHERE trial.status = 'running') AS running, \
           COUNT(trial.id) FILTER (WHERE trial.status = 'completed') AS completed, \
           COUNT(trial.id) FILTER (WHERE trial.status = 'truncated') AS truncated, \
           COUNT(trial.id) FILTER (WHERE trial.status = 'cancelled') AS cancelled, \
           COUNT(trial.id) FILTER (WHERE trial.status = 'failed') AS failed, \
           COUNT(trial.id) FILTER (WHERE trial.status = 'skipped') AS skipped \
         FROM simulations AS simulation \
         LEFT JOIN trials_of_simulation AS trial \
           ON trial.id_of_simulation = simulation.id \
         WHERE simulation.id = ? GROUP BY simulation.id",
    )
    .bind(id_of_simulation.to_string())
    .fetch_optional(database)
    .await?
    .ok_or(ErrorOfSimulationPersistence::SimulationNotFound)?;

    let to_count = |value: i64, label: &str| {
        u32::try_from(value).map_err(|_| {
            ErrorOfSimulationPersistence::InvalidStoredData(format!(
                "{label} exceeds the supported range",
            ))
        })
    };

    Ok(CountsOfTrialProgress {
        status: parse_simulation_status(&row.status)?,
        count_of_trials_requested: to_count(
            row.count_of_trials_requested,
            "Requested Trial count",
        )?,
        pending: to_count(row.pending, "Pending Trial count")?,
        running: to_count(row.running, "Running Trial count")?,
        completed: to_count(row.completed, "Completed Trial count")?,
        truncated: to_count(row.truncated, "Truncated Trial count")?,
        cancelled: to_count(row.cancelled, "Cancelled Trial count")?,
        failed: to_count(row.failed, "Failed Trial count")?,
        skipped: to_count(row.skipped, "Skipped Trial count")?,
    })
}

#[derive(Debug, sqlx::FromRow)]
struct RowOfTrialAggregates {
    count_of_pending: i64,
    count_of_running: i64,
    count_of_completed: i64,
    count_of_truncated: i64,
    count_of_cancelled: i64,
    count_of_failed: i64,
    count_of_skipped: i64,
    count_without_unique_winner: i64,
    average_duration_in_milliseconds: Option<f64>,
    average_count_of_moves: Option<f64>,
}

pub async fn get_trial_aggregates(
    database: &SqlitePool,
    id_of_simulation: IdOfSimulation,
) -> Result<(AggregateOfTrials, Vec<AggregateOfPlayerOutcomes>), ErrorOfSimulationPersistence> {
    let row = sqlx::query_as::<_, RowOfTrialAggregates>(
        "SELECT \
           COUNT(*) FILTER (WHERE status = 'pending') AS count_of_pending, \
           COUNT(*) FILTER (WHERE status = 'running') AS count_of_running, \
           COUNT(*) FILTER (WHERE status = 'completed') AS count_of_completed, \
           COUNT(*) FILTER (WHERE status = 'truncated') AS count_of_truncated, \
           COUNT(*) FILTER (WHERE status = 'cancelled') AS count_of_cancelled, \
           COUNT(*) FILTER (WHERE status = 'failed') AS count_of_failed, \
           COUNT(*) FILTER (WHERE status = 'skipped') AS count_of_skipped, \
           COUNT(*) FILTER (WHERE status = 'completed' AND number_of_winning_player IS NULL) AS count_without_unique_winner, \
           AVG(duration_in_milliseconds) AS average_duration_in_milliseconds, \
           AVG(count_of_moves) AS average_count_of_moves \
         FROM trials_of_simulation WHERE id_of_simulation = ?",
    ).bind(id_of_simulation.to_string()).fetch_one(database).await?;

    let to_u32 = |value: i64| {
        u32::try_from(value).map_err(|_| {
            ErrorOfSimulationPersistence::InvalidStoredData(
                "A Trial aggregate exceeds the supported range".to_owned(),
            )
        })
    };
    let aggregate = AggregateOfTrials {
        count_of_pending: to_u32(row.count_of_pending)?,
        count_of_running: to_u32(row.count_of_running)?,
        count_of_completed: to_u32(row.count_of_completed)?,
        count_of_truncated: to_u32(row.count_of_truncated)?,
        count_of_cancelled: to_u32(row.count_of_cancelled)?,
        count_of_failed: to_u32(row.count_of_failed)?,
        count_of_skipped: to_u32(row.count_of_skipped)?,
        count_without_unique_winner: to_u32(row.count_without_unique_winner)?,
        average_duration_in_milliseconds: row.average_duration_in_milliseconds,
        average_count_of_moves: row.average_count_of_moves,
    };

    let rows = sqlx::query_as::<_, (i64, i64, i64, i64, Option<f64>)>(
        "SELECT outcome.number_of_player, COUNT(*), SUM(outcome.is_winner), \
         SUM(outcome.is_first_place), AVG(outcome.rank) \
         FROM trial_player_outcomes AS outcome \
         INNER JOIN trials_of_simulation AS trial ON trial.id = outcome.id_of_trial \
         WHERE trial.id_of_simulation = ? AND trial.status = 'completed' \
         GROUP BY outcome.number_of_player ORDER BY outcome.number_of_player",
    )
    .bind(id_of_simulation.to_string())
    .fetch_all(database)
    .await?;
    let players = rows
        .into_iter()
        .map(|(player, count, wins, first_places, average_rank)| {
            Ok(AggregateOfPlayerOutcomes {
                number_of_player: to_u32(player)?,
                count_of_completed_trials: to_u32(count)?,
                count_of_wins: to_u32(wins)?,
                count_of_first_places: to_u32(first_places)?,
                average_rank,
            })
        })
        .collect::<Result<Vec<_>, ErrorOfSimulationPersistence>>()?;
    Ok((aggregate, players))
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
    runtime_instance_id: &str,
) -> Result<Option<ClaimOfTrial>, ErrorOfSimulationPersistence> {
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
    let id_of_attempt = insert_trial_attempt(
        &mut transaction,
        id_of_simulation,
        u32::try_from(number_of_trial).map_err(|_| {
            ErrorOfSimulationPersistence::InvalidStoredData(
                "Trial number is outside the supported range".to_owned(),
            )
        })?,
        runtime_instance_id,
    )
    .await?;

    let row = sqlx::query_as::<_, RowOfTrial>(
        "SELECT trial.id, trial.id_of_simulation, trial.number_of_trial, trial.seed_of_game, \n         trial.status, trial.termination_reason, NULL AS json_of_result, trial.message_of_failure, \n         trial.created_at, trial.started_at, trial.finished_at \n         FROM trials_of_simulation AS trial \n         WHERE trial.id_of_simulation = ? AND trial.number_of_trial = ?",
    )
    .bind(id_of_simulation.to_string())
    .bind(number_of_trial)
    .fetch_one(&mut *transaction)
    .await?;
    let trial = build_trial_from_row(row)?;
    transaction.commit().await?;
    Ok(Some(ClaimOfTrial {
        trial,
        id_of_attempt,
    }))
}

struct RequestToFinishTrial<'a> {
    id_of_simulation: IdOfSimulation,
    id_of_attempt: IdOfTrialAttempt,
    number_of_trial: u32,
    requested_status: StatusOfTrial,
    result_of_trial: Option<&'a ResultOfTrial>,
    message_of_failure: Option<&'a str>,
    attempt_status_override: Option<&'static str>,
}

pub async fn finish_trial(
    database: &SqlitePool,
    id_of_simulation: IdOfSimulation,
    id_of_attempt: IdOfTrialAttempt,
    number_of_trial: u32,
    requested_status: StatusOfTrial,
    result_of_trial: Option<&ResultOfTrial>,
    message_of_failure: Option<&str>,
) -> Result<(), ErrorOfSimulationPersistence> {
    finish_trial_with_attempt_status(
        database,
        RequestToFinishTrial {
            id_of_simulation,
            id_of_attempt,
            number_of_trial,
            requested_status,
            result_of_trial,
            message_of_failure,
            attempt_status_override: None,
        },
    )
    .await
}

pub async fn interrupt_trial(
    database: &SqlitePool,
    id_of_simulation: IdOfSimulation,
    id_of_attempt: IdOfTrialAttempt,
    number_of_trial: u32,
    message_of_failure: &str,
) -> Result<(), ErrorOfSimulationPersistence> {
    finish_trial_with_attempt_status(
        database,
        RequestToFinishTrial {
            id_of_simulation,
            id_of_attempt,
            number_of_trial,
            requested_status: StatusOfTrial::Failed,
            result_of_trial: None,
            message_of_failure: Some(message_of_failure),
            attempt_status_override: Some("interrupted"),
        },
    )
    .await
}

async fn finish_trial_with_attempt_status(
    database: &SqlitePool,
    request: RequestToFinishTrial<'_>,
) -> Result<(), ErrorOfSimulationPersistence> {
    let RequestToFinishTrial {
        id_of_simulation,
        id_of_attempt,
        number_of_trial,
        requested_status,
        result_of_trial,
        message_of_failure,
        attempt_status_override,
    } = request;
    // The configuration is immutable. Read it once for result validation, then
    // acquire the SQLite writer before inspecting lifecycle state and updating the
    // trial. This makes an already-committed cancellation win over a late runtime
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
        "SELECT trial.id, trial.id_of_simulation, trial.number_of_trial, trial.seed_of_game, \
         trial.status, trial.termination_reason, NULL AS json_of_result, trial.message_of_failure, \
         trial.created_at, trial.started_at, trial.finished_at \
         FROM trials_of_simulation AS trial \
         WHERE trial.id_of_simulation = ? AND trial.number_of_trial = ?",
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
    let result = trial.result();
    let json_of_result = result.map(serde_json::to_string).transpose()?;
    let number_of_winning_player = result.and_then(|value| value.number_of_winning_player);
    let duration_in_milliseconds = result
        .map(|value| i64::try_from(value.duration_in_milliseconds))
        .transpose()
        .map_err(|_| {
            ErrorOfSimulationPersistence::InvalidStoredData(
                "Trial duration exceeds SQLite INTEGER".to_owned(),
            )
        })?;
    let count_of_moves = result.map(|value| {
        i64::from(
            value
                .count_of_setup_moves
                .saturating_add(value.count_of_playout_moves),
        )
    });

    let updated = sqlx::query(
        "UPDATE trials_of_simulation SET status = ?, termination_reason = ?, \
         number_of_winning_player = ?, duration_in_milliseconds = ?, count_of_moves = ?, \
         message_of_failure = ?, finished_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') \
         WHERE id_of_simulation = ? AND number_of_trial = ? AND status = 'running'",
    )
    .bind(database_status_of_trial(trial.status()))
    .bind(termination_reason)
    .bind(number_of_winning_player.map(i64::from))
    .bind(duration_in_milliseconds)
    .bind(count_of_moves)
    .bind(trial.message_of_failure())
    .bind(id_of_simulation.to_string())
    .bind(i64::from(number_of_trial))
    .execute(&mut *transaction)
    .await?;

    if updated.rows_affected() != 1 {
        return Err(ErrorOfSimulationPersistence::ConcurrentModification);
    }
    if let Some(json) = json_of_result {
        let id_of_trial = sqlx::query_scalar::<_, String>(
            "SELECT id FROM trials_of_simulation WHERE id_of_simulation = ? AND number_of_trial = ?",
        ).bind(id_of_simulation.to_string()).bind(i64::from(number_of_trial))
            .fetch_one(&mut *transaction).await?;
        sqlx::query(
            "INSERT INTO trial_result_payloads (id_of_trial, json_of_result) VALUES (?, ?)",
        )
        .bind(&id_of_trial)
        .bind(json)
        .execute(&mut *transaction)
        .await?;
        if let Some(result) = result {
            for rank in &result.ranking {
                sqlx::query(
                    "INSERT INTO trial_player_outcomes (id_of_trial, number_of_player, rank, is_winner, is_first_place) VALUES (?, ?, ?, ?, ?)",
                ).bind(&id_of_trial)
                    .bind(i64::from(rank.number_of_player))
                    .bind(rank.rank)
                    .bind(i64::from(result.number_of_winning_player == Some(rank.number_of_player)))
                    .bind(i64::from((rank.rank - 1.0).abs() < f64::EPSILON))
                    .execute(&mut *transaction).await?;
            }
        }
    }
    let status_of_attempt = attempt_status_override.unwrap_or(match status {
        StatusOfTrial::Completed | StatusOfTrial::Truncated => "completed",
        StatusOfTrial::Cancelled => "cancelled",
        StatusOfTrial::Failed => "failed",
        _ => return Err(ErrorOfSimulationPersistence::ConcurrentModification),
    });
    let updated_attempt = sqlx::query(
        "UPDATE trial_attempts SET status = ?, finished_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now'), \
         failure_code = CASE WHEN ? = 'interrupted' THEN 'process_interrupted' \
                             WHEN ? = 'failed' THEN 'execution_failure' ELSE NULL END, \
         message_of_failure = ? \
         WHERE id = ? AND id_of_trial = (SELECT id FROM trials_of_simulation WHERE id_of_simulation = ? AND number_of_trial = ?) \
           AND status = 'running'",
    )
    .bind(status_of_attempt)
    .bind(status_of_attempt)
    .bind(status_of_attempt)
    .bind(message_of_failure)
    .bind(id_of_attempt.to_string())
    .bind(id_of_simulation.to_string())
    .bind(i64::from(number_of_trial))
    .execute(&mut *transaction)
    .await?;
    if updated_attempt.rows_affected() != 1 {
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
    runtime_instance_id: &str,
) -> Result<IdOfTrialAttempt, ErrorOfSimulationPersistence> {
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
    let id_of_attempt = IdOfTrialAttempt::new_v4();
    sqlx::query(
        "INSERT INTO trial_attempts (id, id_of_trial, attempt_number, status, runtime_instance_id) \
         VALUES (?, ?, ?, 'running', ?)",
    )
    .bind(id_of_attempt.to_string())
    .bind(id_of_trial)
    .bind(attempt_number)
    .bind(runtime_instance_id)
    .execute(&mut **transaction)
    .await?;
    Ok(id_of_attempt)
}

pub async fn list_running_trial_attempts(
    database: &SqlitePool,
    id_of_simulation: IdOfSimulation,
) -> Result<Vec<RunningTrialAttempt>, ErrorOfSimulationPersistence> {
    let rows = sqlx::query_as::<_, (i64, String)>(
        "SELECT trial.number_of_trial, attempt.id \
         FROM trials_of_simulation AS trial \
         INNER JOIN trial_attempts AS attempt ON attempt.id_of_trial = trial.id \
         WHERE trial.id_of_simulation = ? AND trial.status = 'running' AND attempt.status = 'running' \
         ORDER BY trial.number_of_trial",
    )
    .bind(id_of_simulation.to_string())
    .fetch_all(database)
    .await?;

    rows.into_iter()
        .map(|(number_of_trial, id)| {
            let number_of_trial = u32::try_from(number_of_trial).map_err(|_| {
                ErrorOfSimulationPersistence::InvalidStoredData(
                    "Trial number is outside the supported range".to_owned(),
                )
            })?;
            let id_of_attempt = id.parse::<IdOfTrialAttempt>().map_err(|error| {
                ErrorOfSimulationPersistence::InvalidStoredData(format!(
                    "invalid trial attempt identifier: {error}"
                ))
            })?;
            Ok(RunningTrialAttempt {
                number_of_trial,
                id_of_attempt,
            })
        })
        .collect()
}
