//! Shared fixtures for simulation feature tests.

use sqlx::SqlitePool;
use tempfile::{TempDir, tempdir};

use crate::{
    infrastructure::database::connect_database,
    shared::domain::ids::{IdOfPrototype, IdOfVariant},
};

/// Creates the minimal project/prototype/variant graph required by simulation tests.
pub(crate) async fn database_with_variant() -> (TempDir, SqlitePool, IdOfVariant) {
    let directory = tempdir().unwrap();
    let database = connect_database(directory.path().join("volvelle.sqlite3"))
        .await
        .unwrap();
    // Several coordinator tests address the shared project directly by this stable ID.
    let id_of_project = "00000000-0000-4000-8000-000000000001";
    let id_of_prototype = IdOfPrototype::new_v4().to_string();
    let id_of_variant = IdOfVariant::new_v4();

    sqlx::query(
        "INSERT INTO projects (id, name, key_of_name, notes) VALUES (?, 'Project', 'project', '')",
    )
    .bind(id_of_project)
    .execute(&database)
    .await
    .unwrap();
    sqlx::query("INSERT INTO prototypes (id, id_of_project, name, key_of_name, notes, name_of_source_file, content) VALUES (?, ?, 'Prototype', 'prototype', '', 'game.lud', '(game \"test\")')")
        .bind(&id_of_prototype).bind(id_of_project).execute(&database).await.unwrap();
    sqlx::query("INSERT INTO catalogues_of_variants_of_prototype (id_of_prototype, json_of_inspection, count_of_candidates, count_of_successful_candidates, count_of_failed_candidates, version_of_fingerprint_algorithm) VALUES (?, '{}', 1, 1, 0, 1)")
        .bind(&id_of_prototype).execute(&database).await.unwrap();
    sqlx::query("INSERT INTO variants_of_prototype (id, id_of_prototype, name, key_of_name, notes, fingerprint, version_of_fingerprint, json_of_options_in_effect, json_of_primary_origin, json_of_metadata_of_game) VALUES (?, ?, NULL, NULL, '', 'variant-fingerprint', 1, '[]', '{\"kind\":\"defaultGame\"}', '{\"name\":\"Tic-Tac-Toe\",\"countOfPlayers\":2,\"countOfBoardSites\":9}')")
        .bind(id_of_variant.to_string()).bind(&id_of_prototype).execute(&database).await.unwrap();

    (directory, database, id_of_variant)
}
