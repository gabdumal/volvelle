//! Shared fixtures for simulation feature tests.

use sqlx::SqlitePool;
use tempfile::{TempDir, tempdir};

use crate::{
    infrastructure::database::connect_database,
    shared::domain::ids::{IdOfOriginDefinition, IdOfPrototype, IdOfVariant},
};

/// Creates the minimal project/prototype/default-origin-definition/variant graph
/// required by simulation tests.
pub(crate) async fn database_with_variant() -> (TempDir, SqlitePool, IdOfVariant) {
    let directory = tempdir().unwrap();
    let database = connect_database(directory.path().join("volvelle.sqlite3"))
        .await
        .unwrap();
    let id_of_project = "00000000-0000-4000-8000-000000000001";
    let id_of_prototype = IdOfPrototype::new_v4();
    let id_of_variant = IdOfVariant::new_v4();
    let id_of_origin_definition = IdOfOriginDefinition::new_v4();

    sqlx::query(
        "INSERT INTO projects (id, name, key_of_name, notes) VALUES (?, 'Project', 'project', '')",
    )
    .bind(id_of_project)
    .execute(&database)
    .await
    .unwrap();
    sqlx::query("INSERT INTO prototypes (id, id_of_project, name, key_of_name, notes, name_of_source_file, content) VALUES (?, ?, 'Prototype', 'prototype', '', 'game.lud', '(game \"test\")')")
        .bind(id_of_prototype.to_string()).bind(id_of_project).execute(&database).await.unwrap();

    let inspection = serde_json::json!({
        "metadataOfGame": {"name":"Tic-Tac-Toe","countOfPlayers":2,"countOfBoardSites":9},
        "defaultOptionsInEffect": [],
        "categoriesOfOptions": [],
        "originDefinitions": [{
            "id": id_of_origin_definition.to_string(),
            "idOfPrototype": id_of_prototype.to_string(),
            "kind": "defaultGame",
            "displayName": "Default game",
            "declarationOrder": 0,
            "priority": 0,
            "categories": []
        }]
    });
    sqlx::query("INSERT INTO origin_definitions_of_prototype (id, id_of_prototype, kind, display_name, declaration_order, priority) VALUES (?, ?, 'defaultGame', 'Default game', 0, 0)")
        .bind(id_of_origin_definition.to_string()).bind(id_of_prototype.to_string()).execute(&database).await.unwrap();
    sqlx::query("INSERT INTO inspection_of_prototype (id_of_prototype, json_of_metadata_of_game, json_of_inspection, count_of_automatic_base_configurations, count_of_successful_automatic_base_configurations, count_of_failed_automatic_base_configurations) VALUES (?, ?, ?, 1, 1, 0)")
        .bind(id_of_prototype.to_string())
        .bind(serde_json::json!({"name":"Tic-Tac-Toe","countOfPlayers":2,"countOfBoardSites":9}).to_string())
        .bind(inspection.to_string())
        .execute(&database).await.unwrap();

    sqlx::query("INSERT INTO variants_of_prototype (id, id_of_prototype, name, key_of_name, notes, fingerprint, version_of_fingerprint, json_of_options_in_effect, json_of_metadata_of_game) VALUES (?, ?, NULL, NULL, '', 'sha256:v1:f1d38379be24fe7b179a648cd19ee0e0458a18375d476d3844984bedb061e7bf', 1, '[]', '{\"name\":\"Tic-Tac-Toe\",\"countOfPlayers\":2,\"countOfBoardSites\":9}')")
        .bind(id_of_variant.to_string()).bind(id_of_prototype.to_string()).execute(&database).await.unwrap();
    sqlx::query("INSERT INTO origins_of_variant (id_of_variant, id_of_origin_definition, id_of_prototype) VALUES (?, ?, ?)")
        .bind(id_of_variant.to_string()).bind(id_of_origin_definition.to_string()).bind(id_of_prototype.to_string()).execute(&database).await.unwrap();
    sqlx::query("INSERT INTO activation_of_variant (id_of_variant, is_active) VALUES (?, 1)")
        .bind(id_of_variant.to_string())
        .execute(&database)
        .await
        .unwrap();

    (directory, database, id_of_variant)
}
