use super::*;
use crate::features::simulations::test_support::{DatabaseFixture, database_with_variant};

async fn simulation_for_variant(
    databases: &DatabaseFixture,
    id_of_variant: IdOfVariant,
    count_of_trials: u32,
) -> Simulation {
    use crate::features::simulations::model::{
        AssessmentOfRandomSource, AssignmentOfAgentToPlayer, AttributesOfSimulation,
        ConfigurationOfAgent, DefaultsOfAgent, SeedabilityOfRandomSource, SnapshotOfVariant,
    };

    let stored_variant = get_variant_snapshot(&databases.workspace_database, id_of_variant)
        .await
        .expect("the fixture Variant should exist");
    Simulation::build(AttributesOfSimulation {
        name: "Persistence test Simulation".to_owned(),
        notes: String::new(),
        variant: SnapshotOfVariant {
            id: stored_variant.id,
            content_of_source: stored_variant.content_of_source,
            fingerprint_of_source_content: stored_variant.fingerprint_of_source_content,
            fingerprint: stored_variant.fingerprint,
            selections: stored_variant.selections,
        },
        count_of_trials_requested: count_of_trials,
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
    .expect("test Simulation should be valid")
}

#[tokio::test]
async fn progress_counts_read_only_compact_trial_statuses() {
    let (_directory, database, id_of_variant) = database_with_variant().await;
    let simulation = simulation_for_variant(&database, id_of_variant, 3).await;
    let id_of_simulation = *simulation.id();
    insert_simulation(&database.execution_database, &simulation)
        .await
        .unwrap();
    crate::features::simulations::operations::transition_simulation(
        &database.execution_database,
        id_of_simulation,
        crate::features::simulations::model::EventOfSimulationLifecycle::Start,
        None,
    )
    .await
    .unwrap();

    crate::features::simulations::operations::claim_next_pending_trial(
        &database.execution_database,
        id_of_simulation,
        "progress-test-runtime",
    )
    .await
    .unwrap()
    .expect("the first pending Trial should be claimable");

    let counts = get_trial_progress_counts(&database.execution_database, id_of_simulation)
        .await
        .unwrap();
    assert_eq!(counts.status, StatusOfSimulation::Running);
    assert_eq!(counts.count_of_trials_requested, 3);
    assert_eq!(counts.pending, 2);
    assert_eq!(counts.running, 1);
    assert_eq!(counts.completed, 0);
}

#[tokio::test]
async fn persists_frozen_configuration_and_trial_identities_atomically() {
    let (_directory, database, id_of_variant) = database_with_variant().await;
    let simulation = simulation_for_variant(&database, id_of_variant, 2).await;
    let id_of_simulation = *simulation.id();
    let expected_trial_ids = vec![IdOfTrial::new_v4(), IdOfTrial::new_v4()];
    let expected_trial_seeds = vec![-20_261_214, i64::MAX];

    insert_simulation_with_trial_ids_and_seeds(
        &database.execution_database,
        &simulation,
        &expected_trial_ids,
        &expected_trial_seeds,
    )
    .await
    .unwrap();

    let reloaded = get_simulation(&database.execution_database, id_of_simulation)
        .await
        .unwrap();
    assert_eq!(
        reloaded.configuration().variant.content_of_source,
        "(game \"test\")",
        "the execution snapshot must contain the source required by the worker",
    );
    let persisted_trials =
        list_trials_of_simulation(&database.execution_database, id_of_simulation)
            .await
            .unwrap();
    assert_eq!(
        persisted_trials.iter().map(Trial::id).collect::<Vec<_>>(),
        expected_trial_ids.iter().collect::<Vec<_>>(),
    );
    assert_eq!(
        persisted_trials
            .iter()
            .map(Trial::seed_of_game)
            .collect::<Vec<_>>(),
        expected_trial_seeds,
    );
}

#[tokio::test]
async fn frozen_simulation_remains_readable_after_workspace_variant_is_deleted() {
    let (_directory, database, id_of_variant) = database_with_variant().await;
    let simulation = simulation_for_variant(&database, id_of_variant, 1).await;
    let id_of_simulation = *simulation.id();
    insert_simulation(&database.execution_database, &simulation)
        .await
        .unwrap();

    sqlx::query("DELETE FROM variants_of_prototype WHERE id = ?")
        .bind(id_of_variant.to_string())
        .execute(&database.workspace_database)
        .await
        .unwrap();

    let reloaded = get_simulation(&database.execution_database, id_of_simulation)
        .await
        .unwrap();
    assert_eq!(reloaded.configuration().variant.id, id_of_variant);
    assert_eq!(
        reloaded.configuration().variant.content_of_source,
        "(game \"test\")"
    );
}

#[tokio::test]
async fn trial_history_is_compact_paginated_and_payload_is_loaded_separately() {
    let (_directory, database, id_of_variant) = database_with_variant().await;
    let simulation = simulation_for_variant(&database, id_of_variant, 3).await;
    let id_of_simulation = *simulation.id();
    insert_simulation(&database.execution_database, &simulation)
        .await
        .unwrap();

    let trial_ids = sqlx::query_scalar::<_, String>(
        "SELECT id FROM trials_of_simulation WHERE id_of_simulation = ? ORDER BY number_of_trial",
    )
    .bind(id_of_simulation.to_string())
    .fetch_all(&database.execution_database)
    .await
    .unwrap();

    sqlx::query(
        "UPDATE trials_of_simulation SET status='completed', termination_reason='gameEnded', \
         number_of_winning_player=1, duration_in_milliseconds=500, count_of_moves=10, \
         finished_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=?",
    )
    .bind(&trial_ids[0])
    .execute(&database.execution_database)
    .await
    .unwrap();
    sqlx::query(
        "INSERT INTO trial_result_payloads (id_of_trial, json_of_result) VALUES (?, '{\"moves\":[]}')",
    )
    .bind(&trial_ids[0])
    .execute(&database.execution_database)
    .await
    .unwrap();

    let first_page = get_trial_summaries(&database.execution_database, id_of_simulation, 2, 0)
        .await
        .unwrap();
    assert_eq!(first_page.items.len(), 2);
    assert_eq!(first_page.items[0].number_of_winning_player, Some(1));
    assert_eq!(first_page.items[0].duration_in_milliseconds, Some(500));
    assert_eq!(first_page.items[0].count_of_moves, Some(10));
    assert_eq!(first_page.next_offset, Some(2));

    let last_page = get_trial_summaries(&database.execution_database, id_of_simulation, 2, 2)
        .await
        .unwrap();
    assert_eq!(last_page.items.len(), 1);
    assert_eq!(last_page.next_offset, None);

    assert_eq!(
        get_trial_result_payload(&database.execution_database, trial_ids[0].parse().unwrap())
            .await
            .unwrap()
            .as_deref(),
        Some("{\"moves\":[]}"),
    );
    assert_eq!(
        get_trial_result_payload(&database.execution_database, trial_ids[1].parse().unwrap())
            .await
            .unwrap(),
        None,
        "a Trial without a finished payload still exists and returns no result",
    );
}

#[tokio::test]
async fn simulation_summary_uses_compact_trial_and_player_aggregates() {
    let (_directory, database, id_of_variant) = database_with_variant().await;
    let simulation = simulation_for_variant(&database, id_of_variant, 3).await;
    let id_of_simulation = *simulation.id();
    insert_simulation(&database.execution_database, &simulation)
        .await
        .unwrap();

    let trial_ids = sqlx::query_scalar::<_, String>(
        "SELECT id FROM trials_of_simulation WHERE id_of_simulation = ? ORDER BY number_of_trial",
    )
    .bind(id_of_simulation.to_string())
    .fetch_all(&database.execution_database)
    .await
    .unwrap();
    sqlx::query(
        "UPDATE trials_of_simulation SET status='completed', termination_reason='gameEnded', \
         number_of_winning_player=1, duration_in_milliseconds=500, count_of_moves=10 WHERE id=?",
    )
    .bind(&trial_ids[0])
    .execute(&database.execution_database)
    .await
    .unwrap();
    sqlx::query(
        "UPDATE trials_of_simulation SET status='truncated', termination_reason='maxTurnLimitReached', \
         duration_in_milliseconds=800, count_of_moves=20 WHERE id=?",
    )
    .bind(&trial_ids[1])
    .execute(&database.execution_database)
    .await
    .unwrap();
    sqlx::query(
        "INSERT INTO trial_player_outcomes (id_of_trial, number_of_player, rank, is_winner, is_first_place) \
         VALUES (?, 1, 1, 1, 1), (?, 2, 2, 0, 0)",
    )
    .bind(&trial_ids[0])
    .bind(&trial_ids[0])
    .execute(&database.execution_database)
    .await
    .unwrap();

    let (aggregate, players) = get_trial_aggregates(&database.execution_database, id_of_simulation)
        .await
        .unwrap();
    assert_eq!(aggregate.count_of_pending, 1);
    assert_eq!(aggregate.count_of_completed, 1);
    assert_eq!(aggregate.count_of_truncated, 1);
    assert_eq!(aggregate.average_duration_in_milliseconds, Some(650.0));
    assert_eq!(aggregate.average_count_of_moves, Some(15.0));
    assert_eq!(players.len(), 2);
    assert_eq!(players[0].count_of_wins, 1);
    assert_eq!(players[1].count_of_wins, 0);
    assert_eq!(players[1].average_rank, Some(2.0));
}

#[tokio::test]
async fn durable_queue_is_derived_from_simulation_status_and_fifo_timestamp() {
    let (_directory, database, id_of_variant) = database_with_variant().await;
    let first = simulation_for_variant(&database, id_of_variant, 1).await;
    let second = simulation_for_variant(&database, id_of_variant, 1).await;
    insert_simulation(&database.execution_database, &first)
        .await
        .unwrap();
    insert_simulation(&database.execution_database, &second)
        .await
        .unwrap();

    sqlx::query("UPDATE simulations SET queued_at='2026-01-01T00:00:00.000Z' WHERE id=?")
        .bind(first.id().to_string())
        .execute(&database.execution_database)
        .await
        .unwrap();
    sqlx::query("UPDATE simulations SET queued_at='2026-01-01T00:00:01.000Z' WHERE id=?")
        .bind(second.id().to_string())
        .execute(&database.execution_database)
        .await
        .unwrap();

    let queued = list_queued_simulations(&database.execution_database)
        .await
        .unwrap();
    assert_eq!(queued.len(), 2);
    assert_eq!(*queued[0].1.id(), *first.id());
    assert_eq!(*queued[1].1.id(), *second.id());
    assert_eq!(
        activate_next_queued_simulation(&database.execution_database)
            .await
            .unwrap(),
        Some(*first.id())
    );
    // Option A: one Simulation owns the active execution window. The next FIFO
    // item remains queued until the active Simulation reaches a terminal state.
    assert_eq!(
        activate_next_queued_simulation(&database.execution_database)
            .await
            .unwrap(),
        None
    );
    let status = get_simulation_queue_status(&database.execution_database)
        .await
        .unwrap();
    assert_eq!(status.id_of_active_simulation, Some(*first.id()));
    assert_eq!(status.count_of_queued_simulations, 1);
}

#[tokio::test]
async fn rejects_deletion_of_non_terminal_simulations_and_cascades_terminal_history() {
    let (_directory, database, id_of_variant) = database_with_variant().await;
    let simulation = simulation_for_variant(&database, id_of_variant, 1).await;
    let id_of_simulation = *simulation.id();
    insert_simulation(&database.execution_database, &simulation)
        .await
        .unwrap();
    let trial_id = sqlx::query_scalar::<_, String>(
        "SELECT id FROM trials_of_simulation WHERE id_of_simulation = ?",
    )
    .bind(id_of_simulation.to_string())
    .fetch_one(&database.execution_database)
    .await
    .unwrap();

    assert!(matches!(
        delete_simulation(&database.execution_database, id_of_simulation).await,
        Err(ErrorOfSimulationPersistence::SimulationNotInactive)
    ));
    sqlx::query("UPDATE simulations SET status='completed' WHERE id=?")
        .bind(id_of_simulation.to_string())
        .execute(&database.execution_database)
        .await
        .unwrap();
    delete_simulation(&database.execution_database, id_of_simulation)
        .await
        .unwrap();

    let remaining =
        sqlx::query_scalar::<_, i64>("SELECT COUNT(*) FROM trials_of_simulation WHERE id=?")
            .bind(trial_id)
            .fetch_one(&database.execution_database)
            .await
            .unwrap();
    assert_eq!(remaining, 0);
}

#[tokio::test]
async fn execution_database_has_no_cross_database_foreign_keys_or_workflow_triggers() {
    let (_directory, database, _id_of_variant) = database_with_variant().await;
    let foreign_key_violations = sqlx::query("PRAGMA foreign_key_check")
        .fetch_all(&database.execution_database)
        .await
        .unwrap();
    assert!(foreign_key_violations.is_empty());
    let triggers = sqlx::query_scalar::<_, i64>(
        "SELECT COUNT(*) FROM sqlite_master WHERE type='trigger' AND tbl_name IN \
         ('simulations','trials_of_simulation','trial_attempts')",
    )
    .fetch_one(&database.execution_database)
    .await
    .unwrap();
    assert_eq!(triggers, 0);
}
