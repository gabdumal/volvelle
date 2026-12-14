use super::*;
use crate::features::simulations::test_support::database_with_variant;

#[tokio::test]
async fn inserts_trial_ids_and_random_seeds_without_mutating_immutable_rows() {
    use crate::features::simulations::model::{
        AssessmentOfRandomSource, AssignmentOfAgentToPlayer, AttributesOfSimulation,
        ConfigurationOfAgent, DefaultsOfAgent, SeedabilityOfRandomSource, SnapshotOfVariant,
    };

    let (_directory, database, id_of_variant) = database_with_variant().await;
    let stored_variant = get_variant_snapshot(&database, id_of_variant)
        .await
        .unwrap();
    let simulation = Simulation::build(AttributesOfSimulation {
        name: "Phase 6 persistence test".to_owned(),
        notes: String::new(),
        variant: SnapshotOfVariant {
            id: stored_variant.id,
            content_of_source: stored_variant.content_of_source,
            fingerprint_of_source_content: stored_variant.fingerprint_of_source_content,
            fingerprint: stored_variant.fingerprint,
            selections: stored_variant.selections,
        },
        count_of_trials_requested: 2,
        max_turns_per_player: None,
        assignments: vec![AssignmentOfAgentToPlayer {
            number_of_player: 1,
            slot_of_agent: 1,
            registered_agent_name: "Random".to_owned(),
            configuration: ConfigurationOfAgent::default(),
            defaults_of_agent: DefaultsOfAgent {
                max_seconds_per_move: None,
                max_iterations_per_move: None,
                max_search_depth_per_move: None,
                leniency: None,
            },
            assessment_of_randomness: AssessmentOfRandomSource {
                seedability: SeedabilityOfRandomSource::Guaranteed,
                details: Vec::new(),
            },
        }],
        assessment_of_game_randomness: AssessmentOfRandomSource {
            seedability: SeedabilityOfRandomSource::Guaranteed,
            details: Vec::new(),
        },
        version_of_ludii: "1.3.14".to_owned(),
        version_of_java: "25.0.5".to_owned(),
    })
    .unwrap();
    let id_of_simulation = *simulation.id();
    let expected_trial_ids = vec![IdOfTrial::new_v4(), IdOfTrial::new_v4()];
    let expected_trial_seeds = vec![-20_261_214, i64::MAX];

    insert_simulation_with_trial_ids_and_seeds(
        &database,
        &simulation,
        &expected_trial_ids,
        &expected_trial_seeds,
    )
    .await
    .unwrap();

    let _persisted = get_simulation(&database, id_of_simulation).await.unwrap();
    let actual_trial_ids = sqlx::query_scalar::<_, String>(
        "SELECT id FROM trials_of_simulation WHERE id_of_simulation = ? ORDER BY number_of_trial",
    )
    .bind(id_of_simulation.to_string())
    .fetch_all(&database)
    .await
    .unwrap();
    let expected_trial_ids = expected_trial_ids
        .iter()
        .map(ToString::to_string)
        .collect::<Vec<_>>();
    assert_eq!(actual_trial_ids, expected_trial_ids);
    let persisted_trials = list_trials_of_simulation(&database, id_of_simulation)
        .await
        .unwrap();
    assert_eq!(
        persisted_trials
            .iter()
            .map(Trial::seed_of_game)
            .collect::<Vec<_>>(),
        expected_trial_seeds,
    );
}

#[tokio::test]
async fn normal_simulation_insertion_generates_unique_seeds_for_every_trial() {
    use crate::features::simulations::model::{
        AssessmentOfRandomSource, AssignmentOfAgentToPlayer, AttributesOfSimulation,
        ConfigurationOfAgent, DefaultsOfAgent, SeedabilityOfRandomSource, SnapshotOfVariant,
    };

    let (_directory, database, id_of_variant) = database_with_variant().await;
    let stored_variant = get_variant_snapshot(&database, id_of_variant)
        .await
        .unwrap();
    let simulation = Simulation::build(AttributesOfSimulation {
        name: "Randomly seeded Simulation".to_owned(),
        notes: String::new(),
        variant: SnapshotOfVariant {
            id: stored_variant.id,
            content_of_source: stored_variant.content_of_source,
            fingerprint_of_source_content: stored_variant.fingerprint_of_source_content,
            fingerprint: stored_variant.fingerprint,
            selections: stored_variant.selections,
        },
        count_of_trials_requested: 128,
        max_turns_per_player: None,
        assignments: vec![AssignmentOfAgentToPlayer {
            number_of_player: 1,
            slot_of_agent: 1,
            registered_agent_name: "Random".to_owned(),
            configuration: ConfigurationOfAgent::default(),
            defaults_of_agent: DefaultsOfAgent {
                max_seconds_per_move: None,
                max_iterations_per_move: None,
                max_search_depth_per_move: None,
                leniency: None,
            },
            assessment_of_randomness: AssessmentOfRandomSource {
                seedability: SeedabilityOfRandomSource::Guaranteed,
                details: Vec::new(),
            },
        }],
        assessment_of_game_randomness: AssessmentOfRandomSource {
            seedability: SeedabilityOfRandomSource::Guaranteed,
            details: Vec::new(),
        },
        version_of_ludii: "1.3.14".to_owned(),
        version_of_java: "25".to_owned(),
    })
    .unwrap();
    let id_of_simulation = *simulation.id();
    insert_simulation(&database, &simulation).await.unwrap();

    let trials = list_trials_of_simulation(&database, id_of_simulation)
        .await
        .unwrap();
    let seeds = trials.iter().map(Trial::seed_of_game).collect::<Vec<_>>();
    assert_eq!(seeds.len(), 128);
    assert_eq!(
        seeds.iter().collect::<std::collections::HashSet<_>>().len(),
        128
    );
}

#[tokio::test]
async fn deletes_terminal_simulation_and_cascades_its_trial_history() {
    let (_directory, database, id_of_variant) = database_with_variant().await;
    let id_of_simulation = IdOfSimulation::new_v4();
    sqlx::query(
        "INSERT INTO simulations \
         (id, name, notes, id_of_variant, status, fingerprint_of_configuration, \
          json_of_configuration, count_of_trials_requested) \
         VALUES (?, 'Simulation to delete', '', ?, 'queued', 'fingerprint', '{}', 1)",
    )
    .bind(id_of_simulation.to_string())
    .bind(id_of_variant.to_string())
    .execute(&database)
    .await
    .unwrap();
    sqlx::query(
        "INSERT INTO trials_of_simulation (id, id_of_simulation, number_of_trial, seed_of_game, status) \
         VALUES (?, ?, 1, 101, 'pending')",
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
    sqlx::query("UPDATE simulations SET status = 'running' WHERE id = ?")
        .bind(id_of_simulation.to_string())
        .execute(&database)
        .await
        .unwrap();
    sqlx::query(
        "UPDATE trials_of_simulation SET status = 'running', \
         started_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE id = ?",
    )
    .bind(&trial_id)
    .execute(&database)
    .await
    .unwrap();
    sqlx::query(
        "INSERT INTO trial_attempts \
         (id, id_of_trial, attempt_number, status, runtime_instance_id, slot_index) \
         VALUES ('attempt-delete-test', ?, 1, 'running', 'runtime-delete-test', 0)",
    )
    .bind(&trial_id)
    .execute(&database)
    .await
    .unwrap();

    let standalone_trial_deletion = sqlx::query("DELETE FROM trials_of_simulation WHERE id = ?")
        .bind(&trial_id)
        .execute(&database)
        .await;
    assert!(standalone_trial_deletion.is_err());

    sqlx::query(
        "UPDATE trials_of_simulation SET status = 'failed', termination_reason = 'executionFailure', \
         finished_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE id = ?",
    )
    .bind(&trial_id)
    .execute(&database)
    .await
    .unwrap();
    sqlx::query(
        "UPDATE trial_attempts SET status = 'failed', \
         finished_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE id = 'attempt-delete-test'",
    )
    .execute(&database)
    .await
    .unwrap();
    sqlx::query("UPDATE simulations SET status = 'failed' WHERE id = ?")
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
    let attempt_count =
        sqlx::query_scalar::<_, i64>("SELECT COUNT(*) FROM trial_attempts WHERE id_of_trial = ?")
            .bind(trial_id)
            .fetch_one(&database)
            .await
            .unwrap();
    assert_eq!(simulation_count, 0);
    assert_eq!(trial_count, 0);
    assert_eq!(attempt_count, 0);
}

#[tokio::test]
async fn refuses_to_delete_a_queued_simulation_before_lifecycle_cancellation() {
    let (_directory, database, id_of_variant) = database_with_variant().await;
    let id_of_simulation = IdOfSimulation::new_v4();
    sqlx::query(
        "INSERT INTO simulations \
         (id, name, notes, id_of_variant, status, fingerprint_of_configuration, \
          json_of_configuration, count_of_trials_requested) \
         VALUES (?, 'Queued simulation', '', ?, 'queued', 'fingerprint', '{}', 1)",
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
        (id, name, notes, id_of_variant, status, fingerprint_of_configuration, \
         json_of_configuration, count_of_trials_requested) \
        VALUES (?, 'Simulation', '', ?, 'queued', 'same-configuration', '{}', 1)";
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
             (id, name, notes, id_of_variant, status, fingerprint_of_configuration, \
              json_of_configuration, count_of_trials_requested) \
             VALUES (?, 'Invalid lifecycle state', '', ?, ?, 'fingerprint', '{}', 1)",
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
         (id, name, notes, id_of_variant, status, fingerprint_of_configuration, \
          json_of_configuration, count_of_trials_requested) \
         VALUES (?, 'Simulation', '', ?, 'running', 'fingerprint', '{}', 1)",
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
        (id, name, notes, id_of_variant, status, fingerprint_of_configuration, \
         json_of_configuration, count_of_trials_requested) \
        VALUES (?, 'Simulation', '', ?, 'queued', 'same-configuration', '{}', 1)";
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
        (id, name, notes, id_of_variant, status, fingerprint_of_configuration, \
         json_of_configuration, count_of_trials_requested) \
        VALUES (?, 'Simulation', '', ?, ?, 'same-configuration', '{}', 1)";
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
        (id, name, notes, id_of_variant, status, fingerprint_of_configuration, \
         json_of_configuration, count_of_trials_requested) \
        VALUES (?, 'Simulation', '', ?, 'queued', 'same-configuration', '{}', 1)";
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
        (id, name, notes, id_of_variant, status, fingerprint_of_configuration, \
         json_of_configuration, count_of_trials_requested) \
        VALUES (?, 'Simulation', '', ?, 'queued', 'same-configuration', '{}', 1)";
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
async fn database_records_active_slots_and_historical_runtime_generations() {
    let (_directory, database, id_of_variant) = database_with_variant().await;
    let insert = "INSERT INTO simulations \
        (id, name, notes, id_of_variant, status, fingerprint_of_configuration, \
         json_of_configuration, count_of_trials_requested) \
        VALUES (?, 'Simulation', '', ?, 'queued', 'same-configuration', '{}', 4)";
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

    for number in 1..=4 {
        sqlx::query(
            "INSERT INTO trials_of_simulation (id, id_of_simulation, number_of_trial, seed_of_game, status) \
             VALUES (?, ?, ?, ?, 'pending')",
        )
        .bind(IdOfTrial::new_v4().to_string())
        .bind(id_of_simulation.to_string())
        .bind(number)
        .bind(10_000 + number)
        .execute(&database)
        .await
        .unwrap();
    }

    for (number, runtime_instance_id, slot_index, attempt_status, finished_at) in [
        (1_i64, "runtime-A", 0_i64, "running", None),
        (2_i64, "runtime-A", 1_i64, "running", None),
        (
            3_i64,
            "runtime-B",
            0_i64,
            "interrupted",
            Some("2026-01-01T00:00:00Z"),
        ),
    ] {
        sqlx::query(
            "UPDATE trials_of_simulation SET status = 'running', \
             started_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') \
             WHERE id_of_simulation = ? AND number_of_trial = ?",
        )
        .bind(id_of_simulation.to_string())
        .bind(number)
        .execute(&database)
        .await
        .unwrap();
        let id_of_trial = sqlx::query_scalar::<_, String>(
            "SELECT id FROM trials_of_simulation WHERE id_of_simulation = ? AND number_of_trial = ?",
        )
        .bind(id_of_simulation.to_string())
        .bind(number)
        .fetch_one(&database)
        .await
        .unwrap();
        sqlx::query(
            "INSERT INTO trial_attempts \
             (id, id_of_trial, attempt_number, status, runtime_instance_id, slot_index, finished_at) \
             VALUES (?, ?, 1, ?, ?, ?, ?)",
        )
        .bind(format!("attempt-{number}"))
        .bind(&id_of_trial)
        .bind(attempt_status)
        .bind(runtime_instance_id)
        .bind(slot_index)
        .bind(finished_at)
        .execute(&database)
        .await
        .unwrap();
        if attempt_status == "interrupted" {
            sqlx::query(
                "UPDATE trials_of_simulation SET status = 'failed', \
                 termination_reason = 'executionFailure', \
                 message_of_failure = 'Previous runtime generation was interrupted', \
                 finished_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') \
                 WHERE id = ?",
            )
            .bind(id_of_trial)
            .execute(&database)
            .await
            .unwrap();
        }
    }

    let running_on_runtime_a = sqlx::query_scalar::<_, i64>(
        "SELECT COUNT(*) FROM trial_attempts \
         WHERE runtime_instance_id = 'runtime-A' AND status = 'running'",
    )
    .fetch_one(&database)
    .await
    .unwrap();
    assert_eq!(running_on_runtime_a, 2);
    let interrupted_previous_generation = sqlx::query_scalar::<_, i64>(
        "SELECT COUNT(*) FROM trial_attempts \
         WHERE runtime_instance_id = 'runtime-B' AND status = 'interrupted'",
    )
    .fetch_one(&database)
    .await
    .unwrap();
    assert_eq!(interrupted_previous_generation, 1);

    let id_of_first_trial = sqlx::query_scalar::<_, String>(
        "SELECT id FROM trials_of_simulation WHERE id_of_simulation = ? AND number_of_trial = 1",
    )
    .bind(id_of_simulation.to_string())
    .fetch_one(&database)
    .await
    .unwrap();
    let duplicate_active_attempt = sqlx::query(
        "INSERT INTO trial_attempts \
         (id, id_of_trial, attempt_number, status, runtime_instance_id, slot_index) \
         VALUES ('duplicate-active-attempt', ?, 2, 'running', 'runtime-A', 2)",
    )
    .bind(id_of_first_trial)
    .execute(&database)
    .await;
    assert!(
        duplicate_active_attempt.is_err(),
        "one logical trial cannot have two active physical Attempts",
    );

    let id_of_fourth_trial = sqlx::query_scalar::<_, String>(
        "SELECT id FROM trials_of_simulation WHERE id_of_simulation = ? AND number_of_trial = 4",
    )
    .bind(id_of_simulation.to_string())
    .fetch_one(&database)
    .await
    .unwrap();
    sqlx::query("UPDATE trials_of_simulation SET status = 'running' WHERE id = ?")
        .bind(&id_of_fourth_trial)
        .execute(&database)
        .await
        .unwrap();
    let duplicate_running_slot = sqlx::query(
        "INSERT INTO trial_attempts \
         (id, id_of_trial, attempt_number, status, runtime_instance_id, slot_index) \
         VALUES ('duplicate-running-slot', ?, 1, 'running', 'runtime-A', 0)",
    )
    .bind(id_of_fourth_trial)
    .execute(&database)
    .await;
    assert!(
        duplicate_running_slot.is_err(),
        "one JVM slot cannot be assigned to two active Attempts",
    );

    let attempts_on_runtime_a = sqlx::query_as::<_, (i64, i64)>(
        "SELECT trial.number_of_trial, attempt.slot_index \
         FROM trial_attempts AS attempt \
         INNER JOIN trials_of_simulation AS trial ON trial.id = attempt.id_of_trial \
         WHERE attempt.runtime_instance_id = 'runtime-A' AND attempt.status = 'running' \
         ORDER BY trial.number_of_trial",
    )
    .fetch_all(&database)
    .await
    .unwrap();
    assert_eq!(attempts_on_runtime_a, vec![(1, 0), (2, 1)]);

    // One current runtime may own multiple active slot Attempts. Historical Attempts keep
    // the identity of the runtime generation that originally executed them.
    let reassignment = sqlx::query(
        "UPDATE trial_attempts SET runtime_instance_id = 'runtime-other' \
         WHERE id = 'attempt-2'",
    )
    .execute(&database)
    .await;
    assert!(reassignment.is_err());
}
