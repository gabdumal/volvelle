use super::*;

pub async fn get_variant_snapshot(
    database: &SqlitePool,
    id_of_variant: IdOfVariant,
) -> Result<SnapshotOfVariantFromDatabase, ErrorOfSimulationPersistence> {
    let mut transaction = database.begin().await?;
    let row = sqlx::query_as::<_, (String, String)>(
        "SELECT variants.fingerprint, prototypes.content \
         FROM variants_of_prototype AS variants \
         INNER JOIN prototypes ON prototypes.id = variants.id_of_prototype \
         WHERE variants.id = ?",
    )
    .bind(id_of_variant.to_string())
    .fetch_optional(&mut *transaction)
    .await?
    .ok_or(ErrorOfSimulationPersistence::VariantNotFound)?;
    let selection_rows = sqlx::query_as::<_, (String, String)>(
        "SELECT option.name, item.name \
         FROM option_selections_of_variant AS selection \
         INNER JOIN options_of_prototype AS option \
           ON option.id = selection.id_of_option \
          AND option.id_of_prototype = selection.id_of_prototype \
         INNER JOIN items_of_option AS item \
           ON item.id = selection.id_of_option_item \
          AND item.id_of_option = selection.id_of_option \
          AND item.id_of_prototype = selection.id_of_prototype \
         WHERE selection.id_of_variant = ? \
         ORDER BY option.declaration_order, option.id",
    )
    .bind(id_of_variant.to_string())
    .fetch_all(&mut *transaction)
    .await?;
    let selections = selection_rows
        .into_iter()
        .map(|(name_of_option, name_of_item)| {
            crate::features::variants::materialization::SelectionOfOption {
                name_of_option,
                name_of_item,
            }
        })
        .collect();

    transaction.commit().await?;

    Ok(SnapshotOfVariantFromDatabase {
        id: id_of_variant,
        content_of_source: row.1.clone(),
        fingerprint_of_source_content: super::super::model::fingerprint_of_ludii_source(&row.1),
        fingerprint: row.0,
        selections,
    })
}

pub async fn insert_simulation(
    database: &SqlitePool,
    simulation: &Simulation,
) -> Result<(), ErrorOfSimulationPersistence> {
    let trial_ids = (0..simulation.configuration().count_of_trials_requested)
        .map(|_| IdOfTrial::new_v4())
        .collect::<Vec<_>>();
    let trial_seeds = super::super::model::generate_unique_trial_seeds(
        simulation.configuration().count_of_trials_requested,
    )?;
    insert_simulation_with_trial_ids_and_seeds(database, simulation, &trial_ids, &trial_seeds).await
}

/// Persists the immutable Simulation snapshot and all initial Trial identities atomically.
async fn insert_simulation_with_trial_ids_and_seeds(
    database: &SqlitePool,
    simulation: &Simulation,
    trial_ids: &[IdOfTrial],
    trial_seeds: &[i64],
) -> Result<(), ErrorOfSimulationPersistence> {
    let expected_trial_count = simulation.configuration().count_of_trials_requested as usize;
    if trial_ids.len() != expected_trial_count {
        return Err(ErrorOfSimulationPersistence::InvalidStoredData(format!(
            "Expected {expected_trial_count} trial identities, received {}.",
            trial_ids.len()
        )));
    }
    if trial_seeds.len() != expected_trial_count {
        return Err(ErrorOfSimulationPersistence::InvalidStoredData(format!(
            "Expected {expected_trial_count} trial game seeds, received {}.",
            trial_seeds.len()
        )));
    }
    let unique_seeds = trial_seeds.iter().collect::<std::collections::HashSet<_>>();
    if unique_seeds.len() != trial_seeds.len() {
        return Err(ErrorOfSimulationPersistence::InvalidStoredData(
            "Trial game seeds must be unique within a Simulation.".to_owned(),
        ));
    }

    // Acquire SQLite's writer reservation before inserting the Simulation and its
    // Trials. Queue order is derived from queued_at; no trigger or mirror queue is needed.
    let mut transaction = database.begin_with("BEGIN IMMEDIATE").await?;
    let json_of_configuration = serde_json::to_string(simulation.configuration())?;

    sqlx::query(
        "INSERT INTO simulations \
         (id, name, notes, id_of_variant, status, fingerprint_of_configuration, \
          json_of_configuration, count_of_trials_requested) \
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
    )
    .bind(simulation.id().to_string())
    .bind(simulation.name().as_ref())
    .bind(simulation.notes().as_ref())
    .bind(simulation.configuration().variant.id.to_string())
    .bind(database_status_of_simulation(simulation.status()))
    .bind(simulation.fingerprint_of_configuration().0.as_str())
    .bind(json_of_configuration)
    .bind(i64::from(
        simulation.configuration().count_of_trials_requested,
    ))
    .execute(&mut *transaction)
    .await?;

    for ((number, id_of_trial), seed_of_game) in
        (1..=simulation.configuration().count_of_trials_requested)
            .zip(trial_ids.iter())
            .zip(trial_seeds.iter())
    {
        sqlx::query(
            "INSERT INTO trials_of_simulation \
             (id, id_of_simulation, number_of_trial, seed_of_game, status) \
             VALUES (?, ?, ?, ?, 'pending')",
        )
        .bind(id_of_trial.to_string())
        .bind(simulation.id().to_string())
        .bind(i64::from(number))
        .bind(seed_of_game)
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
        "SELECT id, name, notes, json_of_configuration, fingerprint_of_configuration, \
         status, message_of_failure, created_at, updated_at, started_at, finished_at \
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

    if !matches!(status.as_str(), "completed" | "cancelled" | "failed") {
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

pub async fn list_ids_of_simulations_of_variant(
    database: &SqlitePool,
    id_of_variant: IdOfVariant,
) -> Result<Vec<IdOfSimulation>, ErrorOfSimulationPersistence> {
    let ids = sqlx::query_scalar::<_, String>(
        "SELECT id FROM simulations WHERE id_of_variant = ? \
         ORDER BY CASE status \
             WHEN 'queued' THEN 0 WHEN 'paused' THEN 1 \
             WHEN 'pausing' THEN 2 WHEN 'running' THEN 3 ELSE 4 END, \
             created_at, id",
    )
    .bind(id_of_variant.to_string())
    .fetch_all(database)
    .await?;

    ids.into_iter()
        .map(|id| {
            id.parse::<IdOfSimulation>().map_err(|error| {
                ErrorOfSimulationPersistence::InvalidStoredData(format!(
                    "invalid simulation identifier while listing variant descendants: {error}"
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
        "SELECT id, name, notes, json_of_configuration, fingerprint_of_configuration, \
         status, message_of_failure, created_at, updated_at, started_at, finished_at \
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
         queued_at = CASE WHEN ? = 'queued' AND ? = 'paused' THEN strftime('%Y-%m-%dT%H:%M:%fZ', 'now') ELSE queued_at END, \
         finished_at = CASE WHEN ? = 1 THEN strftime('%Y-%m-%dT%H:%M:%fZ', 'now') ELSE NULL END, \
         updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') \
         WHERE id = ? AND status = ?",
    )
    .bind(database_status_of_simulation(next_status))
    .bind(simulation_after_transition.message_of_failure())
    .bind(database_status_of_simulation(next_status))
    .bind(database_status_of_simulation(next_status))
    .bind(database_status_of_simulation(expected_status))
    .bind(if is_terminal { 1_i64 } else { 0_i64 })
    .bind(id_of_simulation.to_string())
    .bind(database_status_of_simulation(expected_status))
    .execute(&mut *transaction)
    .await?;

    if result.rows_affected() == 0 {
        return Err(ErrorOfSimulationPersistence::ConcurrentModification);
    }

    // Pending work is resolved in the same transaction as the terminal parent
    // transition, so callers cannot observe a cancelled/failed Simulation with
    // still-pending Trials. There is no separate pending-Trial cleanup operation.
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

/// Loads a Simulation together with the workspace ancestry used by its navigation links.
pub async fn get_simulation_with_ancestry(
    database: &SqlitePool,
    id_of_simulation: IdOfSimulation,
) -> Result<SimulationWithAncestry, ErrorOfSimulationPersistence> {
    let row = sqlx::query_as::<_, RowOfSimulationWithAncestry>(
        "SELECT simulations.id, simulations.name, simulations.notes, \
         simulations.json_of_configuration, simulations.fingerprint_of_configuration, \
         simulations.status, simulations.message_of_failure, simulations.created_at, \
         simulations.updated_at, simulations.started_at, simulations.finished_at, \
         variants.id_of_prototype, prototypes.id_of_project \
         FROM simulations \
         INNER JOIN variants_of_prototype AS variants ON variants.id = simulations.id_of_variant \
         INNER JOIN prototypes ON prototypes.id = variants.id_of_prototype \
         WHERE simulations.id = ?",
    )
    .bind(id_of_simulation.to_string())
    .fetch_optional(database)
    .await?
    .ok_or(ErrorOfSimulationPersistence::SimulationNotFound)?;
    build_simulation_with_ancestry(row)
}

pub async fn list_ids_of_simulations_of_project(
    database: &SqlitePool,
    id_of_project: IdOfProject,
) -> Result<Vec<IdOfSimulation>, ErrorOfSimulationPersistence> {
    let ids = sqlx::query_scalar::<_, String>(
        "SELECT simulations.id FROM simulations \
         INNER JOIN variants_of_prototype AS variants ON variants.id = simulations.id_of_variant \
         INNER JOIN prototypes ON prototypes.id = variants.id_of_prototype \
         WHERE prototypes.id_of_project = ? \
         ORDER BY CASE simulations.status WHEN 'queued' THEN 0 WHEN 'paused' THEN 1 WHEN 'pausing' THEN 2 WHEN 'running' THEN 3 ELSE 4 END, simulations.created_at, simulations.id",
    )
    .bind(id_of_project.to_string())
    .fetch_all(database)
    .await?;
    ids.into_iter()
        .map(|id| {
            id.parse::<IdOfSimulation>().map_err(|error| {
                ErrorOfSimulationPersistence::InvalidStoredData(format!(
                    "invalid simulation identifier: {error}"
                ))
            })
        })
        .collect()
}

pub async fn list_ids_of_simulations_of_prototype(
    database: &SqlitePool,
    id_of_prototype: IdOfPrototype,
) -> Result<Vec<IdOfSimulation>, ErrorOfSimulationPersistence> {
    let ids = sqlx::query_scalar::<_, String>(
        "SELECT id FROM simulations WHERE id_of_variant IN ( \
         SELECT id FROM variants_of_prototype WHERE id_of_prototype = ? \
         ) ORDER BY CASE status WHEN 'queued' THEN 0 WHEN 'paused' THEN 1 WHEN 'pausing' THEN 2 WHEN 'running' THEN 3 ELSE 4 END, created_at, id",
    )
    .bind(id_of_prototype.to_string())
    .fetch_all(database)
    .await?;
    ids.into_iter()
        .map(|id| {
            id.parse::<IdOfSimulation>().map_err(|error| {
                ErrorOfSimulationPersistence::InvalidStoredData(format!(
                    "invalid Simulation identifier: {error}"
                ))
            })
        })
        .collect()
}
