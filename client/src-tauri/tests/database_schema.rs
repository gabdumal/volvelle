mod support;

use std::collections::HashSet;

use sqlx::SqlitePool;

use volvelle_lib::shared::domain::ids::{IdOfOriginDefinition, IdOfPrototype, IdOfVariant};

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

#[tokio::test]
async fn applies_the_fresh_normalized_domain_schema() {
    let (_directory, database) = support::temporary_database().await;

    let applied_migrations: Vec<(i64, String)> =
        sqlx::query_as("SELECT version, description FROM _sqlx_migrations ORDER BY version")
            .fetch_all(&database)
            .await
            .unwrap();
    assert_eq!(applied_migrations, vec![(1, "initial schema".to_owned())]);

    let tables = names_of_database_objects(&database, "table").await;
    for table in [
        "projects",
        "prototypes",
        "inspection_of_prototype",
        "option_categories_of_prototype",
        "option_items_of_category",
        "origin_definitions_of_prototype",
        "origin_definition_categories",
        "origin_definition_items",
        "variants_of_prototype",
        "variant_option_selections",
        "origins_of_variant",
        "activation_of_variant",
        "diagnostics_of_variant",
        "simulations",
        "simulation_queue",
        "simulation_execution_lease",
        "trials_of_simulation",
    ] {
        assert!(tables.contains(table), "missing table {table}");
    }
    assert!(!tables.contains("catalogues_of_variants_of_prototype"));

    let columns_of_prototype = names_of_table_columns(&database, "prototypes").await;
    assert!(columns_of_prototype.contains("name_of_source_file"));
    assert!(columns_of_prototype.contains("key_of_name"));

    let columns_of_option_category =
        names_of_table_columns(&database, "option_categories_of_prototype").await;
    assert!(columns_of_option_category.contains("tag"));
    let columns_of_option_item =
        names_of_table_columns(&database, "option_items_of_category").await;
    assert!(columns_of_option_item.contains("json_of_headings_of_menu"));
    assert!(!columns_of_option_item.contains("tag"));

    let columns_of_variant = names_of_table_columns(&database, "variants_of_prototype").await;
    for column in [
        "json_of_options_in_effect",
        "json_of_metadata_of_game",
        "fingerprint",
        "version_of_fingerprint",
    ] {
        assert!(
            columns_of_variant.contains(column),
            "missing column {column}"
        );
    }
    assert!(!columns_of_variant.contains("json_of_primary_origin"));

    let columns_of_inspection = names_of_table_columns(&database, "inspection_of_prototype").await;
    for column in [
        "json_of_inspection",
        "count_of_automatic_base_configurations",
        "count_of_successful_automatic_base_configurations",
        "count_of_failed_automatic_base_configurations",
    ] {
        assert!(
            columns_of_inspection.contains(column),
            "missing column {column}"
        );
    }

    let columns_of_origin_attribution =
        names_of_table_columns(&database, "origins_of_variant").await;
    assert!(columns_of_origin_attribution.contains("id_of_origin_definition"));
    assert!(!columns_of_origin_attribution.contains("ordinal"));
    assert!(!columns_of_origin_attribution.contains("json_of_origin"));

    let indexes = names_of_database_objects(&database, "index").await;
    assert!(indexes.contains("ux_projects_key_of_name"));
    assert!(indexes.contains("ux_variants_of_prototype_id_of_prototype_key_of_name"));

    let triggers = names_of_database_objects(&database, "trigger").await;
    assert!(triggers.contains("prevent_update_of_compiled_data_of_variant"));
    assert!(triggers.contains("prevent_insert_of_origin_definition_after_inspection"));
    assert!(triggers.contains("prevent_direct_deletion_of_origin_definition"));

    let foreign_key_violations = sqlx::query("PRAGMA foreign_key_check")
        .fetch_all(&database)
        .await
        .unwrap();
    assert!(foreign_key_violations.is_empty());
}

#[tokio::test]
async fn origin_definitions_are_sealed_and_variant_attributions_are_unique_and_cascading() {
    let (_directory, database) = support::temporary_database().await;
    let project_id = "00000000-0000-4000-8000-000000000001";
    let id_of_prototype = IdOfPrototype::new_v4();
    let id_of_origin_definition = IdOfOriginDefinition::new_v4();
    let id_of_another_origin = IdOfOriginDefinition::new_v4();
    let id_of_variant = IdOfVariant::new_v4();

    sqlx::query(
        "INSERT INTO projects (id, name, key_of_name, notes) VALUES (?, 'Project', 'project', '')",
    )
    .bind(project_id)
    .execute(&database)
    .await
    .unwrap();
    sqlx::query("INSERT INTO prototypes (id, id_of_project, name, key_of_name, notes, name_of_source_file, content) VALUES (?, ?, 'Prototype', 'prototype', '', 'game.lud', '(game \\\"test\\\")')")
        .bind(id_of_prototype.to_string()).bind(project_id).execute(&database).await.unwrap();
    sqlx::query("INSERT INTO origin_definitions_of_prototype (id, id_of_prototype, kind, display_name, declaration_order, priority) VALUES (?, ?, 'defaultGame', 'Default Game', 0, 0)")
        .bind(id_of_origin_definition.to_string()).bind(id_of_prototype.to_string()).execute(&database).await.unwrap();
    let inspection = serde_json::json!({
        "metadataOfGame": {}, "defaultOptionsInEffect": [], "categoriesOfOptions": [],
        "originDefinitions": [{
            "id": id_of_origin_definition.to_string(), "idOfPrototype": id_of_prototype.to_string(),
            "kind": "defaultGame", "displayName": "Default Game", "declarationOrder": 0,
            "priority": 0, "categories": []
        }]
    });
    sqlx::query("INSERT INTO inspection_of_prototype (id_of_prototype, json_of_metadata_of_game, json_of_inspection, count_of_automatic_base_configurations, count_of_successful_automatic_base_configurations, count_of_failed_automatic_base_configurations) VALUES (?, '{}', ?, 0, 0, 0)")
        .bind(id_of_prototype.to_string()).bind(inspection.to_string()).execute(&database).await.unwrap();

    let insertion_after_seal = sqlx::query("INSERT INTO origin_definitions_of_prototype (id, id_of_prototype, kind, display_name, declaration_order, priority) VALUES (?, ?, 'ruleset', 'Later Ruleset', 1, 0)")
        .bind(id_of_another_origin.to_string()).bind(id_of_prototype.to_string()).execute(&database).await;
    assert!(insertion_after_seal.is_err());

    sqlx::query("INSERT INTO variants_of_prototype (id, id_of_prototype, name, key_of_name, notes, fingerprint, version_of_fingerprint, json_of_options_in_effect, json_of_metadata_of_game) VALUES (?, ?, NULL, NULL, '', 'fingerprint', 1, '[]', '{}')")
        .bind(id_of_variant.to_string()).bind(id_of_prototype.to_string()).execute(&database).await.unwrap();
    let attribution = || {
        sqlx::query("INSERT INTO origins_of_variant (id_of_variant, id_of_origin_definition, id_of_prototype) VALUES (?, ?, ?)")
        .bind(id_of_variant.to_string()).bind(id_of_origin_definition.to_string()).bind(id_of_prototype.to_string())
    };
    attribution().execute(&database).await.unwrap();
    assert!(attribution().execute(&database).await.is_err());

    sqlx::query("DELETE FROM variants_of_prototype WHERE id = ?")
        .bind(id_of_variant.to_string())
        .execute(&database)
        .await
        .unwrap();
    let remaining_origins = sqlx::query_scalar::<_, i64>(
        "SELECT COUNT(*) FROM origin_definitions_of_prototype WHERE id_of_prototype = ?",
    )
    .bind(id_of_prototype.to_string())
    .fetch_one(&database)
    .await
    .unwrap();
    let remaining_attributions = sqlx::query_scalar::<_, i64>(
        "SELECT COUNT(*) FROM origins_of_variant WHERE id_of_prototype = ?",
    )
    .bind(id_of_prototype.to_string())
    .fetch_one(&database)
    .await
    .unwrap();
    assert_eq!(remaining_origins, 1);
    assert_eq!(remaining_attributions, 0);
}

#[tokio::test]
async fn database_trigger_messages_use_sentence_case_for_entity_names() {
    let (_directory, database) = support::temporary_database().await;
    let trigger_definitions =
        sqlx::query_scalar::<_, String>("SELECT sql FROM sqlite_master WHERE type = 'trigger'")
            .fetch_all(&database)
            .await
            .unwrap();
    let definitions = trigger_definitions.join("\n");

    for message in [
        "A trial can run only while its simulation is running",
        "A simulation cannot pause or finalize while a trial is running",
        "A simulation can complete only after every trial is resolved",
        "Origin Definitions are immutable",
    ] {
        assert!(
            definitions.contains(message),
            "missing trigger message: {message}"
        );
    }
}
