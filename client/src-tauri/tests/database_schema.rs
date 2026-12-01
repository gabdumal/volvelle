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

#[tokio::test]
async fn applies_noun_first_database_identifiers() {
    let (_directory, database) = support::temporary_database().await;

    let tables = names_of_database_objects(&database, "table").await;
    for table in [
        "projects",
        "prototypes",
        "catalogues_of_variants_of_prototype",
        "variants_of_prototype",
        "origins_of_variant",
        "activation_of_variant",
        "diagnostics_of_variant",
    ] {
        assert!(tables.contains(table), "missing table {table}");
    }
    for obsolete_table in [
        "prototype_variant_catalogues",
        "prototype_variants",
        "variant_origins",
        "variant_activation",
        "variant_diagnostics",
    ] {
        assert!(
            !tables.contains(obsolete_table),
            "obsolete table {obsolete_table} remains"
        );
    }

    let columns_of_prototype = names_of_table_columns(&database, "prototypes").await;
    assert!(columns_of_prototype.contains("name_of_source_file"));
    assert!(columns_of_prototype.contains("key_of_name"));
    assert!(!columns_of_prototype.contains("source_file_name"));
    assert!(!columns_of_prototype.contains("name_key"));

    let columns_of_catalogue =
        names_of_table_columns(&database, "catalogues_of_variants_of_prototype").await;
    for column in [
        "count_of_candidates",
        "count_of_successful_candidates",
        "count_of_failed_candidates",
        "version_of_fingerprint_algorithm",
    ] {
        assert!(
            columns_of_catalogue.contains(column),
            "missing column {column}"
        );
    }

    let columns_of_variant = names_of_table_columns(&database, "variants_of_prototype").await;
    assert!(columns_of_variant.contains("json_of_options_in_effect"));
    assert!(columns_of_variant.contains("json_of_metadata_of_game"));
    assert!(!columns_of_variant.contains("json_of_effective_options"));
    assert!(!columns_of_variant.contains("json_of_game_metadata"));

    let columns_of_diagnostic = names_of_table_columns(&database, "diagnostics_of_variant").await;
    assert!(columns_of_diagnostic.contains("json_of_options_of_request"));
    assert!(!columns_of_diagnostic.contains("json_of_requested_options"));

    let indexes = names_of_database_objects(&database, "index").await;
    assert!(indexes.contains("ux_projects_key_of_name"));
    assert!(indexes.contains("ux_variants_of_prototype_id_of_prototype_key_of_name"));

    let triggers = names_of_database_objects(&database, "trigger").await;
    assert!(triggers.contains("prevent_update_of_compiled_data_of_variant"));
    assert!(triggers.contains("prevent_direct_deletion_of_catalogue_of_variants"));

    let foreign_key_violations = sqlx::query("PRAGMA foreign_key_check")
        .fetch_all(&database)
        .await
        .unwrap();
    assert!(foreign_key_violations.is_empty());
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
    ] {
        assert!(
            definitions.contains(message),
            "missing trigger message: {message}"
        );
    }
}
