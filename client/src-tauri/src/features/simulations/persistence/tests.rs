use super::*;
use crate::features::simulations::test_support::database_with_variant;

#[tokio::test]
async fn deletes_terminal_simulation_and_cascades_its_trial_history() {
    let (_directory, database, id_of_variant) = database_with_variant().await;
    let id_of_simulation = IdOfSimulation::new_v4();
    sqlx::query(
        "INSERT INTO simulations \
         (id, name, notes, id_of_variant, master_seed, status, fingerprint_of_configuration, \
          version_of_fingerprint_algorithm, json_of_configuration, count_of_trials_requested) \
         VALUES (?, 'Simulation to delete', '', ?, 42, 'queued', 'fingerprint', 5, '{}', 1)",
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
    let standalone_trial_deletion = sqlx::query("DELETE FROM trials_of_simulation WHERE id = ?")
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
         VALUES (?, 'Queued simulation', '', ?, 42, 'queued', 'fingerprint', 5, '{}', 1)",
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
    assert!(snapshot.selections.is_empty());
    let expected_fingerprint =
        crate::features::variants::fingerprint::FingerprintOfConfiguration::from_selections(&[]);
    assert_eq!(snapshot.fingerprint, expected_fingerprint.to_string());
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
        VALUES (?, 'Simulation', '', ?, 42, 'queued', 'same-configuration', 5, '{}', 1)";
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
async fn database_rejects_removed_simulation_lifecycle_states_and_has_valid_foreign_keys() {
    let (_directory, database, id_of_variant) = database_with_variant().await;

    for removed_status in ["stopping", "stopped", "cancelling"] {
        let result = sqlx::query(
            "INSERT INTO simulations \
             (id, name, notes, id_of_variant, master_seed, status, fingerprint_of_configuration, \
              version_of_fingerprint_algorithm, json_of_configuration, count_of_trials_requested) \
             VALUES (?, 'Invalid lifecycle state', '', ?, 42, ?, 'fingerprint', 5, '{}', 1)",
        )
        .bind(IdOfSimulation::new_v4().to_string())
        .bind(id_of_variant.to_string())
        .bind(removed_status)
        .execute(&database)
        .await;
        assert!(
            result.is_err(),
            "SQLite accepted removed status {removed_status}"
        );
    }

    let foreign_key_violations = sqlx::query("PRAGMA foreign_key_check")
        .fetch_all(&database)
        .await
        .unwrap();
    assert!(foreign_key_violations.is_empty());
}

#[tokio::test]
async fn database_requires_new_simulations_to_enter_through_the_queue() {
    let (_directory, database, id_of_variant) = database_with_variant().await;
    let direct_active_insert = sqlx::query(
        "INSERT INTO simulations \
         (id, name, notes, id_of_variant, master_seed, status, fingerprint_of_configuration, \
          version_of_fingerprint_algorithm, json_of_configuration, count_of_trials_requested) \
         VALUES (?, 'Simulation', '', ?, 42, 'running', 'fingerprint', 5, '{}', 1)",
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
        VALUES (?, 'Simulation', '', ?, 42, 'queued', 'same-configuration', 5, '{}', 1)";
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
        VALUES (?, 'Simulation', '', ?, 42, ?, 'same-configuration', 5, '{}', 1)";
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
    let lease_after_pause = sqlx::query_scalar::<_, i64>(
        "SELECT COUNT(*) FROM simulation_execution_lease WHERE id_of_simulation = ?",
    )
    .bind(first.to_string())
    .fetch_one(&database)
    .await
    .unwrap();
    assert_eq!(lease_after_pause, 0);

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
        VALUES (?, 'Simulation', '', ?, 42, 'queued', 'same-configuration', 5, '{}', 1)";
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
async fn independent_process_pools_racing_to_activate_the_queue_acquire_only_one_lease() {
    let (directory, database_of_first_process, id_of_variant) = database_with_variant().await;
    let database_of_second_process = crate::infrastructure::database::connect_database(
        directory.path().join("volvelle.sqlite3"),
    )
    .await
    .expect("a second process should open the same local database");

    let insert = "INSERT INTO simulations \
        (id, name, notes, id_of_variant, master_seed, status, fingerprint_of_configuration, \
         version_of_fingerprint_algorithm, json_of_configuration, count_of_trials_requested) \
        VALUES (?, 'Simulation', '', ?, 42, 'queued', 'same-configuration', 5, '{}', 1)";
    let first = IdOfSimulation::new_v4();
    let second = IdOfSimulation::new_v4();
    for id in [first, second] {
        sqlx::query(insert)
            .bind(id.to_string())
            .bind(id_of_variant.to_string())
            .execute(&database_of_first_process)
            .await
            .unwrap();
    }

    let (first_activation, second_activation) = tokio::join!(
        activate_next_queued_simulation(&database_of_first_process),
        activate_next_queued_simulation(&database_of_second_process),
    );
    let activated = [first_activation.unwrap(), second_activation.unwrap()]
        .into_iter()
        .flatten()
        .collect::<Vec<_>>();
    assert_eq!(activated.len(), 1);

    let lease_owner = sqlx::query_scalar::<_, String>(
        "SELECT id_of_simulation FROM simulation_execution_lease WHERE singleton = 1",
    )
    .fetch_one(&database_of_first_process)
    .await
    .unwrap();
    assert_eq!(lease_owner, activated[0].to_string());

    let remaining_queue = sqlx::query_scalar::<_, String>(
        "SELECT id_of_simulation FROM simulation_queue ORDER BY queue_sequence",
    )
    .fetch_all(&database_of_first_process)
    .await
    .unwrap();
    assert_eq!(remaining_queue.len(), 1);
    assert_ne!(remaining_queue[0], lease_owner);
}

#[tokio::test]
async fn database_allows_multiple_running_trials_on_the_same_worker_process() {
    let (_directory, database, id_of_variant) = database_with_variant().await;
    let insert = "INSERT INTO simulations \
        (id, name, notes, id_of_variant, master_seed, status, fingerprint_of_configuration, \
         version_of_fingerprint_algorithm, json_of_configuration, count_of_trials_requested) \
        VALUES (?, 'Simulation', '', ?, 42, 'queued', 'same-configuration', 5, '{}', 3)";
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

    // A process may own several concurrent logical Trial slots. The worker ID
    // identifies the JVM shard, so duplicate active worker IDs are expected.
    sqlx::query(
        "UPDATE trials_of_simulation SET status = 'running', worker_id = 'worker-1', \
         started_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') \
         WHERE id_of_simulation = ? AND number_of_trial = 3",
    )
    .bind(id_of_simulation.to_string())
    .execute(&database)
    .await
    .unwrap();

    let running_on_worker_one = sqlx::query_scalar::<_, i64>(
        "SELECT COUNT(*) FROM trials_of_simulation \
         WHERE id_of_simulation = ? AND status = 'running' AND worker_id = 'worker-1'",
    )
    .bind(id_of_simulation.to_string())
    .fetch_one(&database)
    .await
    .unwrap();
    assert_eq!(running_on_worker_one, 2);

    // A worker remains attributable to the process even after a Trial finishes.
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
    let reassignment = sqlx::query(
        "UPDATE trials_of_simulation SET worker_id = 'worker-other' \
         WHERE id_of_simulation = ? AND number_of_trial = 2",
    )
    .bind(id_of_simulation.to_string())
    .execute(&database)
    .await;
    assert!(reassignment.is_err());
}
