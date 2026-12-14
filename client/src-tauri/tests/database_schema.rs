mod support;

use std::collections::HashSet;

use sqlx::SqlitePool;

async fn names_of_database_objects(database: &SqlitePool, object_type: &str) -> HashSet<String> {
    sqlx::query_scalar::<_, String>("SELECT name FROM sqlite_master WHERE type = ?")
        .bind(object_type)
        .fetch_all(database)
        .await
        .unwrap()
        .into_iter()
        .collect()
}

async fn names_of_table_columns(database: &SqlitePool, table_name: &str) -> HashSet<String> {
    sqlx::query_scalar::<_, String>("SELECT name FROM pragma_table_info(?)")
        .bind(table_name)
        .fetch_all(database)
        .await
        .unwrap()
        .into_iter()
        .collect()
}

async fn seed_prototype(database: &SqlitePool) {
    sqlx::query(
        "INSERT INTO projects (id, name, key_of_name, notes) \
         VALUES ('project-1', 'Project', 'project', '')",
    )
    .execute(database)
    .await
    .unwrap();
    sqlx::query(
        "INSERT INTO prototypes \
         (id, id_of_project, name, key_of_name, notes, name_of_source_file, content) \
         VALUES ('prototype-1', 'project-1', 'Prototype', 'prototype', '', 'game.lud', \
                 '(game \"test\")')",
    )
    .execute(database)
    .await
    .unwrap();
}

async fn seed_options(database: &SqlitePool) {
    for (id, name, declaration_order) in [
        ("option-board", "Board Size", 0),
        ("option-players", "Players", 1),
    ] {
        sqlx::query(
            "INSERT INTO options_of_prototype (id, id_of_prototype, name, declaration_order) \
             VALUES (?, 'prototype-1', ?, ?)",
        )
        .bind(id)
        .bind(name)
        .bind(declaration_order)
        .execute(database)
        .await
        .unwrap();
    }

    for (id, option_id, name, declaration_order) in [
        ("item-board-3", "option-board", "3x3", 0),
        ("item-board-5", "option-board", "5x5", 1),
        ("item-board-7", "option-board", "7x7", 2),
        ("item-players-2", "option-players", "2 players", 0),
        ("item-players-3", "option-players", "3 players", 1),
    ] {
        sqlx::query(
            "INSERT INTO items_of_option \
             (id, id_of_option, id_of_prototype, name, description, declaration_order) \
             VALUES (?, ?, 'prototype-1', ?, NULL, ?)",
        )
        .bind(id)
        .bind(option_id)
        .bind(name)
        .bind(declaration_order)
        .execute(database)
        .await
        .unwrap();
    }
}

async fn seed_origins(database: &SqlitePool) {
    for (id, kind, display_name, declaration_order) in [
        ("origin-default", "defaultGame", "Default game", 0),
        ("origin-tournament", "ruleset", "Tournament", 1),
    ] {
        sqlx::query(
            "INSERT INTO origin_definitions_of_prototype \
             (id, id_of_prototype, kind, display_name, declaration_order) \
             VALUES (?, 'prototype-1', ?, ?, ?)",
        )
        .bind(id)
        .bind(kind)
        .bind(display_name)
        .bind(declaration_order)
        .execute(database)
        .await
        .unwrap();
    }

    for (origin_id, option_id, selection_mode, base_item_id) in [
        ("origin-default", "option-board", "fixed", "item-board-3"),
        (
            "origin-default",
            "option-players",
            "fixed",
            "item-players-2",
        ),
        (
            "origin-tournament",
            "option-board",
            "variation",
            "item-board-5",
        ),
        (
            "origin-tournament",
            "option-players",
            "variation",
            "item-players-3",
        ),
    ] {
        sqlx::query(
            "INSERT INTO options_of_origin_definition \
             (id_of_origin_definition, id_of_option, id_of_prototype, selection_mode, id_of_base_item) \
             VALUES (?, ?, 'prototype-1', ?, ?)",
        )
        .bind(origin_id)
        .bind(option_id)
        .bind(selection_mode)
        .bind(base_item_id)
        .execute(database)
        .await
        .unwrap();
    }

    // A variation permits its base Item and any additional declared variation Items.
    sqlx::query(
        "INSERT INTO items_allowed_by_origin_option \
         (id_of_origin_definition, id_of_option, id_of_option_item, id_of_prototype) \
         VALUES ('origin-tournament', 'option-board', 'item-board-3', 'prototype-1')",
    )
    .execute(database)
    .await
    .unwrap();
    sqlx::query(
        "INSERT INTO items_allowed_by_origin_option \
         (id_of_origin_definition, id_of_option, id_of_option_item, id_of_prototype) \
         VALUES ('origin-tournament', 'option-players', 'item-players-2', 'prototype-1')",
    )
    .execute(database)
    .await
    .unwrap();
}

async fn insert_variant(database: &SqlitePool, id: &str, fingerprint: &str) {
    sqlx::query(
        "INSERT INTO variants_of_prototype \
         (id, id_of_prototype, name, key_of_name, notes, fingerprint) \
         VALUES (?, 'prototype-1', NULL, NULL, '', ?)",
    )
    .bind(id)
    .bind(fingerprint)
    .execute(database)
    .await
    .unwrap();
}

async fn insert_selection(database: &SqlitePool, variant_id: &str, option_id: &str, item_id: &str) {
    sqlx::query(
        "INSERT INTO option_selections_of_variant \
         (id_of_variant, id_of_option, id_of_option_item, id_of_prototype) \
         VALUES (?, ?, ?, 'prototype-1')",
    )
    .bind(variant_id)
    .bind(option_id)
    .bind(item_id)
    .execute(database)
    .await
    .unwrap();
}

async fn activate_variant(database: &SqlitePool, variant_id: &str) -> Result<(), sqlx::Error> {
    sqlx::query("UPDATE variants_of_prototype SET is_active = 1 WHERE id = ?")
        .bind(variant_id)
        .execute(database)
        .await
        .map(|_| ())
}

async fn associate_variant_with_origin(
    database: &SqlitePool,
    variant_id: &str,
    origin_id: &str,
) -> Result<(), sqlx::Error> {
    sqlx::query(
        "INSERT INTO origins_of_variant \
         (id_of_variant, id_of_origin_definition, id_of_prototype) \
         VALUES (?, ?, 'prototype-1')",
    )
    .bind(variant_id)
    .bind(origin_id)
    .execute(database)
    .await
    .map(|_| ())
}

#[tokio::test]
async fn current_schema_contains_the_option_item_origin_and_variant_model() {
    let (_directory, database) = support::temporary_database().await;

    let applied_migrations: Vec<(i64, String)> =
        sqlx::query_as("SELECT version, description FROM _sqlx_migrations ORDER BY version")
            .fetch_all(&database)
            .await
            .unwrap();
    assert_eq!(applied_migrations, vec![(1, "initial schema".to_owned())]);

    let tables = names_of_database_objects(&database, "table").await;
    assert!(
        !tables.contains("activation_of_variant"),
        "Variant activation is stored directly on the Variant row",
    );
    for table in [
        "projects",
        "prototypes",
        "options_of_prototype",
        "items_of_option",
        "origin_definitions_of_prototype",
        "options_of_origin_definition",
        "items_allowed_by_origin_option",
        "variants_of_prototype",
        "option_selections_of_variant",
        "origins_of_variant",
        "simulations",
        "simulation_queue",
        "simulation_execution_lease",
        "trials_of_simulation",
        "trial_attempts",
    ] {
        assert!(tables.contains(table), "missing table {table}");
    }

    let columns_of_option = names_of_table_columns(&database, "options_of_prototype").await;
    assert_eq!(
        columns_of_option,
        ["id", "id_of_prototype", "name", "declaration_order"]
            .into_iter()
            .map(str::to_owned)
            .collect::<HashSet<String>>()
    );

    let columns_of_item = names_of_table_columns(&database, "items_of_option").await;
    assert_eq!(
        columns_of_item,
        [
            "id",
            "id_of_option",
            "id_of_prototype",
            "name",
            "description",
            "declaration_order",
        ]
        .into_iter()
        .map(str::to_owned)
        .collect::<HashSet<String>>()
    );

    let columns_of_origin =
        names_of_table_columns(&database, "origin_definitions_of_prototype").await;
    assert_eq!(
        columns_of_origin,
        [
            "id",
            "id_of_prototype",
            "kind",
            "display_name",
            "declaration_order",
        ]
        .into_iter()
        .map(str::to_owned)
        .collect::<HashSet<String>>()
    );

    let columns_of_origin_option =
        names_of_table_columns(&database, "options_of_origin_definition").await;
    assert_eq!(
        columns_of_origin_option,
        [
            "id_of_origin_definition",
            "id_of_option",
            "id_of_prototype",
            "selection_mode",
            "id_of_base_item",
        ]
        .into_iter()
        .map(str::to_owned)
        .collect::<HashSet<String>>()
    );

    let columns_of_allowed_item =
        names_of_table_columns(&database, "items_allowed_by_origin_option").await;
    assert_eq!(
        columns_of_allowed_item,
        [
            "id_of_origin_definition",
            "id_of_option",
            "id_of_option_item",
            "id_of_prototype",
        ]
        .into_iter()
        .map(str::to_owned)
        .collect::<HashSet<String>>()
    );

    let columns_of_variant = names_of_table_columns(&database, "variants_of_prototype").await;
    assert_eq!(
        columns_of_variant,
        [
            "id",
            "id_of_prototype",
            "name",
            "key_of_name",
            "notes",
            "fingerprint",
            "is_active",
        ]
        .into_iter()
        .map(str::to_owned)
        .collect::<HashSet<String>>()
    );

    let default_activation_state = sqlx::query_scalar::<_, Option<String>>(
        "SELECT dflt_value FROM pragma_table_info('variants_of_prototype') WHERE name = 'is_active'",
    )
    .fetch_one(&database)
    .await
    .unwrap();
    assert_eq!(default_activation_state.as_deref(), Some("0"));

    let columns_of_origin_attribution =
        names_of_table_columns(&database, "origins_of_variant").await;
    assert_eq!(
        columns_of_origin_attribution,
        [
            "id_of_variant",
            "id_of_origin_definition",
            "id_of_prototype"
        ]
        .into_iter()
        .map(str::to_owned)
        .collect::<HashSet<String>>()
    );

    let columns_of_selection =
        names_of_table_columns(&database, "option_selections_of_variant").await;
    assert_eq!(
        columns_of_selection,
        [
            "id_of_variant",
            "id_of_option",
            "id_of_option_item",
            "id_of_prototype",
        ]
        .into_iter()
        .map(str::to_owned)
        .collect::<HashSet<String>>()
    );

    let indexes = names_of_database_objects(&database, "index").await;
    for index in [
        "ux_projects_key_of_name",
        "ux_single_default_game_origin_definition",
        "ux_variants_of_prototype_id_of_prototype_key_of_name",
        "ux_single_active_simulation",
        "ux_one_running_attempt_per_trial",
        "ux_running_attempt_per_runtime_slot",
        "ix_trial_attempts_by_runtime",
        "ix_trial_attempts_by_runtime_slot",
    ] {
        assert!(indexes.contains(index), "missing index {index}");
    }
    assert!(
        !indexes.contains("ux_running_trial_per_runtime"),
        "the obsolete one-running-trial-per-JVM uniqueness index must be absent",
    );
    let is_unique_runtime_index = sqlx::query_scalar::<_, i64>(
        r#"SELECT "unique" FROM pragma_index_list('trial_attempts') WHERE name = 'ix_trial_attempts_by_runtime'"#,
    )
    .fetch_one(&database)
    .await
    .unwrap();
    assert_eq!(is_unique_runtime_index, 0);
    let is_unique_runtime_slot_index = sqlx::query_scalar::<_, i64>(
        r#"SELECT "unique" FROM pragma_index_list('trial_attempts') WHERE name = 'ux_running_attempt_per_runtime_slot'"#,
    )
    .fetch_one(&database)
    .await
    .unwrap();
    assert_eq!(is_unique_runtime_slot_index, 1);
    let trial_columns = names_of_table_columns(&database, "trials_of_simulation").await;
    assert!(
        trial_columns.contains("seed_of_game"),
        "each logical trial must persist its own game seed",
    );
    assert!(
        !trial_columns.contains("worker_id"),
        "JVM identity belongs to physical attempts, not logical Trials",
    );
    let attempt_columns = names_of_table_columns(&database, "trial_attempts").await;
    assert!(
        attempt_columns.contains("runtime_instance_id"),
        "physical Trial attempts must use the canonical runtime-generation identity",
    );
    assert!(
        !attempt_columns.contains("worker_instance_id"),
        "the pre-Phase-4 worker identity column is not part of the v1 schema",
    );
    assert_eq!(
        attempt_columns,
        [
            "id",
            "id_of_trial",
            "attempt_number",
            "status",
            "runtime_instance_id",
            "slot_index",
            "started_at",
            "finished_at",
            "failure_code",
            "message_of_failure",
        ]
        .into_iter()
        .map(str::to_owned)
        .collect::<HashSet<String>>()
    );

    let triggers = names_of_database_objects(&database, "trigger").await;
    for trigger in [
        "insert_base_item_into_allowed_items",
        "prevent_insert_of_origin_attribution_unless_variant_matches_origin",
        "prevent_direct_deletion_of_origin_attribution",
        "require_complete_origin_inspection_before_variant_creation",
        "require_new_simulation_to_enter_as_queued",
        "enqueue_new_queued_simulation",
        "acquire_or_retain_execution_lease_for_active_simulation",
        "prevent_deletion_of_nonterminal_simulation",
        "require_new_attempt_for_running_trial",
        "prevent_update_of_trial_attempt_identity",
        "prevent_update_of_identity_of_trial",
        "prevent_direct_deletion_of_trial_attempt",
        "require_completed_attempt_to_have_terminal_trial",
    ] {
        assert!(triggers.contains(trigger), "missing trigger {trigger}");
    }

    let foreign_key_violations = sqlx::query("PRAGMA foreign_key_check")
        .fetch_all(&database)
        .await
        .unwrap();
    assert!(foreign_key_violations.is_empty());
}

#[tokio::test]
async fn options_and_items_enforce_prototype_ownership_and_immutable_inspection() {
    let (_directory, database) = support::temporary_database().await;
    seed_prototype(&database).await;
    seed_options(&database).await;

    let duplicate_option_name = sqlx::query(
        "INSERT INTO options_of_prototype (id, id_of_prototype, name, declaration_order) \
         VALUES ('option-duplicate', 'prototype-1', 'Board Size', 2)",
    )
    .execute(&database)
    .await;
    assert!(duplicate_option_name.is_err());

    let duplicate_item_name = sqlx::query(
        "INSERT INTO items_of_option \
         (id, id_of_option, id_of_prototype, name, description, declaration_order) \
         VALUES ('item-duplicate', 'option-board', 'prototype-1', '3x3', NULL, 2)",
    )
    .execute(&database)
    .await;
    assert!(duplicate_item_name.is_err());

    let invalid_item_owner = sqlx::query(
        "INSERT INTO items_of_option \
         (id, id_of_option, id_of_prototype, name, description, declaration_order) \
         VALUES ('item-invalid', 'option-not-owned', 'prototype-1', 'Invalid', NULL, 0)",
    )
    .execute(&database)
    .await;
    assert!(invalid_item_owner.is_err());

    seed_origins(&database).await;

    let late_option = sqlx::query(
        "INSERT INTO options_of_prototype (id, id_of_prototype, name, declaration_order) \
         VALUES ('option-late', 'prototype-1', 'Late option', 2)",
    )
    .execute(&database)
    .await;
    assert!(late_option.is_err());

    let late_item = sqlx::query(
        "INSERT INTO items_of_option \
         (id, id_of_option, id_of_prototype, name, description, declaration_order) \
         VALUES ('item-late', 'option-board', 'prototype-1', 'Late item', NULL, 2)",
    )
    .execute(&database)
    .await;
    assert!(late_item.is_err());

    for statement in [
        "UPDATE options_of_prototype SET name = 'Changed' WHERE id = 'option-board'",
        "UPDATE items_of_option SET description = 'Changed' WHERE id = 'item-board-3'",
        "DELETE FROM options_of_prototype WHERE id = 'option-board'",
        "DELETE FROM items_of_option WHERE id = 'item-board-3'",
    ] {
        assert!(
            sqlx::query(statement).execute(&database).await.is_err(),
            "immutable inspection data must reject: {statement}"
        );
    }
}

#[tokio::test]
async fn origins_persist_base_items_fixed_rules_and_variation_items() {
    let (_directory, database) = support::temporary_database().await;
    seed_prototype(&database).await;
    seed_options(&database).await;
    seed_origins(&database).await;

    let duplicate_default_game = sqlx::query(
        "INSERT INTO origin_definitions_of_prototype \
         (id, id_of_prototype, kind, display_name, declaration_order) \
         VALUES ('origin-default-duplicate', 'prototype-1', 'defaultGame', 'Another default', 2)",
    )
    .execute(&database)
    .await;
    assert!(duplicate_default_game.is_err());

    let fixed_allowed_items = sqlx::query_scalar::<_, String>(
        "SELECT id_of_option_item FROM items_allowed_by_origin_option \
         WHERE id_of_origin_definition = 'origin-default' \
           AND id_of_option = 'option-board' ORDER BY id_of_option_item",
    )
    .fetch_all(&database)
    .await
    .unwrap();
    assert_eq!(fixed_allowed_items, vec!["item-board-3".to_owned()]);

    let variation_allowed_items = sqlx::query_scalar::<_, String>(
        "SELECT id_of_option_item FROM items_allowed_by_origin_option \
         WHERE id_of_origin_definition = 'origin-tournament' \
           AND id_of_option = 'option-board' ORDER BY id_of_option_item",
    )
    .fetch_all(&database)
    .await
    .unwrap();
    assert_eq!(
        variation_allowed_items,
        vec!["item-board-3".to_owned(), "item-board-5".to_owned()]
    );

    let variation_allowed_player_items = sqlx::query_scalar::<_, String>(
        "SELECT id_of_option_item FROM items_allowed_by_origin_option \
         WHERE id_of_origin_definition = 'origin-tournament' \
           AND id_of_option = 'option-players' ORDER BY id_of_option_item",
    )
    .fetch_all(&database)
    .await
    .unwrap();
    assert_eq!(
        variation_allowed_player_items,
        vec!["item-players-2".to_owned(), "item-players-3".to_owned()]
    );

    let base_item = sqlx::query_scalar::<_, String>(
        "SELECT id_of_base_item FROM options_of_origin_definition \
         WHERE id_of_origin_definition = 'origin-tournament' \
           AND id_of_option = 'option-board'",
    )
    .fetch_one(&database)
    .await
    .unwrap();
    assert_eq!(base_item, "item-board-5");

    let selection_mode = sqlx::query_scalar::<_, String>(
        "SELECT selection_mode FROM options_of_origin_definition \
         WHERE id_of_origin_definition = 'origin-tournament' \
           AND id_of_option = 'option-board'",
    )
    .fetch_one(&database)
    .await
    .unwrap();
    assert_eq!(selection_mode, "variation");

    let allowed_item_from_another_option = sqlx::query(
        "INSERT INTO items_allowed_by_origin_option \
         (id_of_origin_definition, id_of_option, id_of_option_item, id_of_prototype) \
         VALUES ('origin-tournament', 'option-board', 'item-players-2', 'prototype-1')",
    )
    .execute(&database)
    .await;
    assert!(allowed_item_from_another_option.is_err());

    sqlx::query(
        "INSERT INTO origin_definitions_of_prototype \
         (id, id_of_prototype, kind, display_name, declaration_order) \
         VALUES ('origin-invalid', 'prototype-1', 'ruleset', 'Invalid', 2)",
    )
    .execute(&database)
    .await
    .unwrap();

    let base_item_from_another_option = sqlx::query(
        "INSERT INTO options_of_origin_definition \
         (id_of_origin_definition, id_of_option, id_of_prototype, selection_mode, id_of_base_item) \
         VALUES ('origin-invalid', 'option-board', 'prototype-1', 'fixed', 'item-players-2')",
    )
    .execute(&database)
    .await;
    assert!(base_item_from_another_option.is_err());

    let add_non_base_item_to_fixed_origin = sqlx::query(
        "INSERT INTO items_allowed_by_origin_option \
         (id_of_origin_definition, id_of_option, id_of_option_item, id_of_prototype) \
         VALUES ('origin-default', 'option-board', 'item-board-5', 'prototype-1')",
    )
    .execute(&database)
    .await;
    assert!(add_non_base_item_to_fixed_origin.is_err());

    for statement in [
        "UPDATE options_of_origin_definition SET selection_mode = 'variation' \
         WHERE id_of_origin_definition = 'origin-default'",
        "UPDATE items_allowed_by_origin_option SET id_of_option_item = 'item-board-5' \
         WHERE id_of_origin_definition = 'origin-default'",
        "DELETE FROM items_allowed_by_origin_option \
         WHERE id_of_origin_definition = 'origin-default' \
           AND id_of_option = 'option-board' \
           AND id_of_option_item = 'item-board-3'",
        "DELETE FROM options_of_origin_definition \
         WHERE id_of_origin_definition = 'origin-default' AND id_of_option = 'option-board'",
        "DELETE FROM origin_definitions_of_prototype WHERE id = 'origin-default'",
    ] {
        assert!(
            sqlx::query(statement).execute(&database).await.is_err(),
            "Origin inspection must remain immutable: {statement}"
        );
    }
}

#[tokio::test]
async fn default_game_origin_definitions_must_be_fixed() {
    let (_directory, database) = support::temporary_database().await;
    seed_prototype(&database).await;
    seed_options(&database).await;
    sqlx::query(
        "INSERT INTO origin_definitions_of_prototype \
         (id, id_of_prototype, kind, display_name, declaration_order) \
         VALUES ('origin-default', 'prototype-1', 'defaultGame', 'Default game', 0)",
    )
    .execute(&database)
    .await
    .unwrap();

    let fixed_definition = sqlx::query(
        "INSERT INTO options_of_origin_definition \
         (id_of_origin_definition, id_of_option, id_of_prototype, selection_mode, id_of_base_item) \
         VALUES ('origin-default', 'option-board', 'prototype-1', 'fixed', 'item-board-3')",
    )
    .execute(&database)
    .await;
    assert!(fixed_definition.is_ok());

    let variation_definition = sqlx::query(
        "INSERT INTO options_of_origin_definition \
         (id_of_origin_definition, id_of_option, id_of_prototype, selection_mode, id_of_base_item) \
         VALUES ('origin-default', 'option-players', 'prototype-1', 'variation', 'item-players-2')",
    )
    .execute(&database)
    .await;
    assert!(variation_definition.is_err());
}

#[tokio::test]
async fn variant_creation_requires_complete_origin_options() {
    let (_directory, database) = support::temporary_database().await;
    seed_prototype(&database).await;
    seed_options(&database).await;

    sqlx::query(
        "INSERT INTO origin_definitions_of_prototype \
         (id, id_of_prototype, kind, display_name, declaration_order) \
         VALUES ('origin-default', 'prototype-1', 'defaultGame', 'Default game', 0)",
    )
    .execute(&database)
    .await
    .unwrap();
    for (option_id, base_item_id) in [
        ("option-board", "item-board-3"),
        ("option-players", "item-players-2"),
    ] {
        sqlx::query(
            "INSERT INTO options_of_origin_definition \
             (id_of_origin_definition, id_of_option, id_of_prototype, selection_mode, id_of_base_item) \
             VALUES ('origin-default', ?, 'prototype-1', 'fixed', ?)",
        )
        .bind(option_id)
        .bind(base_item_id)
        .execute(&database)
        .await
        .unwrap();
    }

    sqlx::query(
        "INSERT INTO origin_definitions_of_prototype \
         (id, id_of_prototype, kind, display_name, declaration_order) \
         VALUES ('origin-incomplete-ruleset', 'prototype-1', 'ruleset', 'Incomplete', 1)",
    )
    .execute(&database)
    .await
    .unwrap();
    sqlx::query(
        "INSERT INTO options_of_origin_definition \
         (id_of_origin_definition, id_of_option, id_of_prototype, selection_mode, id_of_base_item) \
         VALUES ('origin-incomplete-ruleset', 'option-board', 'prototype-1', 'fixed', 'item-board-3')",
    )
    .execute(&database)
    .await
    .unwrap();

    let incomplete_origin_variant = sqlx::query(
        "INSERT INTO variants_of_prototype \
         (id, id_of_prototype, name, key_of_name, notes, fingerprint) \
         VALUES ('variant-incomplete-origin', 'prototype-1', NULL, NULL, '', 'fingerprint')",
    )
    .execute(&database)
    .await;
    assert!(incomplete_origin_variant.is_err());

    sqlx::query(
        "INSERT INTO options_of_origin_definition \
         (id_of_origin_definition, id_of_option, id_of_prototype, selection_mode, id_of_base_item) \
         VALUES ('origin-incomplete-ruleset', 'option-players', 'prototype-1', 'fixed', 'item-players-2')",
    )
    .execute(&database)
    .await
    .unwrap();
    sqlx::query(
        "INSERT INTO variants_of_prototype \
         (id, id_of_prototype, name, key_of_name, notes, fingerprint) \
         VALUES ('variant-complete-origin', 'prototype-1', NULL, NULL, '', 'fingerprint-complete')",
    )
    .execute(&database)
    .await
    .unwrap();
}

#[tokio::test]
async fn variant_creation_requires_a_default_game_origin() {
    let (_directory, database) = support::temporary_database().await;
    seed_prototype(&database).await;
    seed_options(&database).await;

    sqlx::query(
        "INSERT INTO origin_definitions_of_prototype \
         (id, id_of_prototype, kind, display_name, declaration_order) \
         VALUES ('origin-ruleset-only', 'prototype-1', 'ruleset', 'Only ruleset', 0)",
    )
    .execute(&database)
    .await
    .unwrap();
    for (option_id, base_item_id) in [
        ("option-board", "item-board-3"),
        ("option-players", "item-players-2"),
    ] {
        sqlx::query(
            "INSERT INTO options_of_origin_definition \
             (id_of_origin_definition, id_of_option, id_of_prototype, selection_mode, id_of_base_item) \
             VALUES ('origin-ruleset-only', ?, 'prototype-1', 'fixed', ?)",
        )
        .bind(option_id)
        .bind(base_item_id)
        .execute(&database)
        .await
        .unwrap();
    }

    let missing_default_game_variant = sqlx::query(
        "INSERT INTO variants_of_prototype \
         (id, id_of_prototype, name, key_of_name, notes, fingerprint) \
         VALUES ('variant-no-default', 'prototype-1', NULL, NULL, '', 'fingerprint-no-default')",
    )
    .execute(&database)
    .await;
    assert!(missing_default_game_variant.is_err());
}

#[tokio::test]
async fn variants_require_complete_selections_and_only_matching_origin_attributions() {
    let (_directory, database) = support::temporary_database().await;
    seed_prototype(&database).await;
    seed_options(&database).await;
    seed_origins(&database).await;

    let inserted_active_variant = sqlx::query(
        "INSERT INTO variants_of_prototype \
         (id, id_of_prototype, name, key_of_name, notes, fingerprint, is_active) \
         VALUES ('variant-inserted-active', 'prototype-1', NULL, NULL, '', 'fingerprint-inserted-active', 1)",
    )
    .execute(&database)
    .await;
    assert!(inserted_active_variant.is_err());

    insert_variant(&database, "variant-incomplete", "fingerprint-incomplete").await;
    let initial_activation_state = sqlx::query_scalar::<_, i64>(
        "SELECT is_active FROM variants_of_prototype WHERE id = 'variant-incomplete'",
    )
    .fetch_one(&database)
    .await
    .unwrap();
    assert_eq!(initial_activation_state, 0);

    insert_selection(
        &database,
        "variant-incomplete",
        "option-board",
        "item-board-3",
    )
    .await;
    assert!(
        activate_variant(&database, "variant-incomplete")
            .await
            .is_err()
    );
    let activation_state_after_rejection = sqlx::query_scalar::<_, i64>(
        "SELECT is_active FROM variants_of_prototype WHERE id = 'variant-incomplete'",
    )
    .fetch_one(&database)
    .await
    .unwrap();
    assert_eq!(activation_state_after_rejection, 0);

    // A selected Item must belong to the selected Option.
    let selection_with_item_from_another_option = sqlx::query(
        "INSERT INTO option_selections_of_variant \
         (id_of_variant, id_of_option, id_of_option_item, id_of_prototype) \
         VALUES ('variant-incomplete', 'option-players', 'item-board-3', 'prototype-1')",
    )
    .execute(&database)
    .await;
    assert!(selection_with_item_from_another_option.is_err());

    insert_selection(
        &database,
        "variant-incomplete",
        "option-players",
        "item-players-2",
    )
    .await;
    activate_variant(&database, "variant-incomplete")
        .await
        .unwrap();

    let late_allowed_item = sqlx::query(
        "INSERT INTO items_allowed_by_origin_option \
         (id_of_origin_definition, id_of_option, id_of_option_item, id_of_prototype) \
         VALUES ('origin-tournament', 'option-board', 'item-board-7', 'prototype-1')",
    )
    .execute(&database)
    .await;
    assert!(late_allowed_item.is_err());

    associate_variant_with_origin(&database, "variant-incomplete", "origin-default")
        .await
        .unwrap();
    associate_variant_with_origin(&database, "variant-incomplete", "origin-tournament")
        .await
        .unwrap();

    sqlx::query(
        "UPDATE variants_of_prototype SET name = 'Named variant', \
         key_of_name = 'named-variant', notes = 'Editable notes' \
         WHERE id = 'variant-incomplete'",
    )
    .execute(&database)
    .await
    .unwrap();
    let compiled_data_update = sqlx::query(
        "UPDATE variants_of_prototype SET fingerprint = 'changed' \
         WHERE id = 'variant-incomplete'",
    )
    .execute(&database)
    .await;
    assert!(compiled_data_update.is_err());

    let duplicate_fingerprint = sqlx::query(
        "INSERT INTO variants_of_prototype \
         (id, id_of_prototype, name, key_of_name, notes, fingerprint) \
         VALUES ('variant-duplicate', 'prototype-1', NULL, NULL, '', 'fingerprint-incomplete')",
    )
    .execute(&database)
    .await;
    assert!(duplicate_fingerprint.is_err());

    for statement in [
        "INSERT INTO option_selections_of_variant \
         (id_of_variant, id_of_option, id_of_option_item, id_of_prototype) \
         VALUES ('variant-incomplete', 'option-board', 'item-board-3', 'prototype-1')",
        "UPDATE option_selections_of_variant SET id_of_option_item = 'item-board-5' \
         WHERE id_of_variant = 'variant-incomplete'",
        "DELETE FROM option_selections_of_variant \
         WHERE id_of_variant = 'variant-incomplete' AND id_of_option = 'option-board'",
    ] {
        assert!(
            sqlx::query(statement).execute(&database).await.is_err(),
            "completed Variant selections must be immutable: {statement}"
        );
    }

    insert_variant(&database, "variant-tournament", "fingerprint-tournament").await;
    insert_selection(
        &database,
        "variant-tournament",
        "option-board",
        "item-board-3",
    )
    .await;
    insert_selection(
        &database,
        "variant-tournament",
        "option-players",
        "item-players-3",
    )
    .await;
    activate_variant(&database, "variant-tournament")
        .await
        .unwrap();
    associate_variant_with_origin(&database, "variant-tournament", "origin-tournament")
        .await
        .unwrap();
    assert!(
        associate_variant_with_origin(&database, "variant-tournament", "origin-default")
            .await
            .is_err()
    );

    let duplicate_attribution =
        associate_variant_with_origin(&database, "variant-tournament", "origin-tournament").await;
    assert!(duplicate_attribution.is_err());

    let direct_attribution_deletion = sqlx::query(
        "DELETE FROM origins_of_variant \
         WHERE id_of_variant = 'variant-tournament' \
           AND id_of_origin_definition = 'origin-tournament'",
    )
    .execute(&database)
    .await;
    assert!(direct_attribution_deletion.is_err());

    sqlx::query("DELETE FROM variants_of_prototype WHERE id = 'variant-tournament'")
        .execute(&database)
        .await
        .unwrap();
    let remaining_origin_count = sqlx::query_scalar::<_, i64>(
        "SELECT COUNT(*) FROM origin_definitions_of_prototype WHERE id_of_prototype = 'prototype-1'",
    )
    .fetch_one(&database)
    .await
    .unwrap();
    let remaining_association_count = sqlx::query_scalar::<_, i64>(
        "SELECT COUNT(*) FROM origins_of_variant WHERE id_of_variant = 'variant-tournament'",
    )
    .fetch_one(&database)
    .await
    .unwrap();
    assert_eq!(remaining_origin_count, 2);
    assert_eq!(remaining_association_count, 0);
}

#[tokio::test]
async fn default_game_origin_display_name_uses_sentence_case() {
    let (_directory, database) = support::temporary_database().await;
    seed_prototype(&database).await;
    sqlx::query(
        "INSERT INTO origin_definitions_of_prototype \
         (id, id_of_prototype, kind, display_name, declaration_order) \
         VALUES ('origin-default', 'prototype-1', 'defaultGame', 'Default game', 0)",
    )
    .execute(&database)
    .await
    .unwrap();

    let display_name = sqlx::query_scalar::<_, String>(
        "SELECT display_name FROM origin_definitions_of_prototype WHERE id = 'origin-default'",
    )
    .fetch_one(&database)
    .await
    .unwrap();
    assert_eq!(display_name, "Default game");
}

#[tokio::test]
async fn database_trigger_messages_use_sentence_case_for_domain_names() {
    let (_directory, database) = support::temporary_database().await;
    let trigger_definitions =
        sqlx::query_scalar::<_, String>("SELECT sql FROM sqlite_master WHERE type = 'trigger'")
            .fetch_all(&database)
            .await
            .unwrap();
    let definitions = trigger_definitions.join("\n");

    for message in [
        "A Variant must be inserted inactive and activated after its selections are stored",
        "A Variant must select one Item for every Option before activation",
        "A trial can run only while its simulation is running",
        "A simulation cannot pause or finalize while a trial is running",
        "A simulation can complete only after every trial is resolved",
        "Origin definitions are immutable",
        "Options are immutable",
        "Items are immutable",
        "Variant selections can only be deleted with their variant",
        "Variant origin attributions can only be deleted with their variant",
    ] {
        assert!(
            definitions.contains(message),
            "missing trigger message: {message}"
        );
    }
}

#[tokio::test]
async fn prototype_deletion_cascades_through_the_new_domain_model() {
    let (_directory, database) = support::temporary_database().await;
    seed_prototype(&database).await;
    seed_options(&database).await;
    seed_origins(&database).await;
    insert_variant(&database, "variant-1", "fingerprint-1").await;
    insert_selection(&database, "variant-1", "option-board", "item-board-3").await;
    insert_selection(&database, "variant-1", "option-players", "item-players-2").await;
    activate_variant(&database, "variant-1").await.unwrap();
    associate_variant_with_origin(&database, "variant-1", "origin-default")
        .await
        .unwrap();

    sqlx::query("DELETE FROM prototypes WHERE id = 'prototype-1'")
        .execute(&database)
        .await
        .unwrap();

    for (table, query) in [
        (
            "options_of_prototype",
            "SELECT COUNT(*) FROM options_of_prototype",
        ),
        ("items_of_option", "SELECT COUNT(*) FROM items_of_option"),
        (
            "origin_definitions_of_prototype",
            "SELECT COUNT(*) FROM origin_definitions_of_prototype",
        ),
        (
            "options_of_origin_definition",
            "SELECT COUNT(*) FROM options_of_origin_definition",
        ),
        (
            "items_allowed_by_origin_option",
            "SELECT COUNT(*) FROM items_allowed_by_origin_option",
        ),
        (
            "variants_of_prototype",
            "SELECT COUNT(*) FROM variants_of_prototype",
        ),
        (
            "option_selections_of_variant",
            "SELECT COUNT(*) FROM option_selections_of_variant",
        ),
        (
            "origins_of_variant",
            "SELECT COUNT(*) FROM origins_of_variant",
        ),
        (
            "variants_of_prototype.is_active",
            "SELECT COUNT(*) FROM variants_of_prototype WHERE is_active = 1",
        ),
    ] {
        let count = sqlx::query_scalar::<_, i64>(query)
            .fetch_one(&database)
            .await
            .unwrap();
        assert_eq!(count, 0, "prototype deletion must cascade through {table}");
    }

    let foreign_key_violations = sqlx::query("PRAGMA foreign_key_check")
        .fetch_all(&database)
        .await
        .unwrap();
    assert!(foreign_key_violations.is_empty());
}

#[tokio::test]
async fn simulation_queue_and_runtime_safeguards_remain_in_the_new_baseline() {
    let (_directory, database) = support::temporary_database().await;
    seed_prototype(&database).await;
    seed_options(&database).await;
    seed_origins(&database).await;
    insert_variant(&database, "variant-1", "fingerprint-1").await;
    insert_selection(&database, "variant-1", "option-board", "item-board-3").await;
    insert_selection(&database, "variant-1", "option-players", "item-players-2").await;
    activate_variant(&database, "variant-1").await.unwrap();

    sqlx::query(
        "INSERT INTO simulations \
         (id, name, id_of_variant, status, fingerprint_of_configuration, \
          json_of_configuration, count_of_trials_requested) \
         VALUES ('simulation-1', 'Simulation', 'variant-1', 'queued', 'snapshot', '{}', 2)",
    )
    .execute(&database)
    .await
    .unwrap();

    let queue_count = sqlx::query_scalar::<_, i64>("SELECT COUNT(*) FROM simulation_queue")
        .fetch_one(&database)
        .await
        .unwrap();
    assert_eq!(queue_count, 1);

    let another_active_simulation = sqlx::query(
        "INSERT INTO simulations \
         (id, name, id_of_variant, status, fingerprint_of_configuration, \
          json_of_configuration, count_of_trials_requested) \
         VALUES ('simulation-2', 'Another simulation', 'variant-1', 'queued', 'snapshot-2', '{}', 1)",
    )
    .execute(&database)
    .await;
    assert!(another_active_simulation.is_ok());

    // Trial game seeds are unique within a Simulation, but may be reused by a
    // separate Simulation. Once inserted, a trial's seed is immutable.
    sqlx::query(
        "INSERT INTO trials_of_simulation \
         (id, id_of_simulation, number_of_trial, seed_of_game, status) VALUES (?, ?, 1, ?, 'pending')",
    )
    .bind("trial-1-1")
    .bind("simulation-1")
    .bind(i64::MIN)
    .execute(&database)
    .await
    .unwrap();

    let duplicate_seed_within_simulation = sqlx::query(
        "INSERT INTO trials_of_simulation \
         (id, id_of_simulation, number_of_trial, seed_of_game, status) VALUES (?, ?, 2, ?, 'pending')",
    )
    .bind("trial-1-2")
    .bind("simulation-1")
    .bind(i64::MIN)
    .execute(&database)
    .await;
    assert!(duplicate_seed_within_simulation.is_err());

    let non_integer_seed = sqlx::query(
        "INSERT INTO trials_of_simulation \
         (id, id_of_simulation, number_of_trial, seed_of_game, status) VALUES (?, ?, 2, ?, 'pending')",
    )
    .bind("trial-1-non-integer-seed")
    .bind("simulation-1")
    .bind(1.5_f64)
    .execute(&database)
    .await;
    assert!(
        non_integer_seed.is_err(),
        "Trial seeds must be signed 64-bit integers"
    );

    sqlx::query(
        "INSERT INTO trials_of_simulation \
         (id, id_of_simulation, number_of_trial, seed_of_game, status) VALUES (?, ?, 1, ?, 'pending')",
    )
    .bind("trial-2-1")
    .bind("simulation-2")
    .bind(i64::MIN)
    .execute(&database)
    .await
    .expect("a different Simulation may independently use the same seed");

    let attempt_to_change_trial_seed =
        sqlx::query("UPDATE trials_of_simulation SET seed_of_game = 42 WHERE id = 'trial-1-1'")
            .execute(&database)
            .await;
    assert!(attempt_to_change_trial_seed.is_err());

    sqlx::query("UPDATE simulations SET status = 'running' WHERE id = 'simulation-1'")
        .execute(&database)
        .await
        .unwrap();
    let lease_owner = sqlx::query_scalar::<_, String>(
        "SELECT id_of_simulation FROM simulation_execution_lease WHERE singleton = 1",
    )
    .fetch_one(&database)
    .await
    .unwrap();
    assert_eq!(lease_owner, "simulation-1");

    let attempt_to_start_another_simulation =
        sqlx::query("UPDATE simulations SET status = 'running' WHERE id = 'simulation-2'")
            .execute(&database)
            .await;
    assert!(attempt_to_start_another_simulation.is_err());

    let attempt_to_delete_active_simulation =
        sqlx::query("DELETE FROM simulations WHERE id = 'simulation-1'")
            .execute(&database)
            .await;
    assert!(attempt_to_delete_active_simulation.is_err());
}
