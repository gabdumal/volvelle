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
    database_with_variant_using_source("(game \"test\")").await
}

/// Creates the minimal simulation fixture with the supplied immutable Prototype source.
pub(crate) async fn database_with_variant_using_source(
    content_of_source: &str,
) -> (TempDir, SqlitePool, IdOfVariant) {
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
    sqlx::query("INSERT INTO prototypes (id, id_of_project, name, key_of_name, notes, name_of_source_file, content) VALUES (?, ?, 'Prototype', 'prototype', '', 'game.lud', ?)")
        .bind(id_of_prototype.to_string())
        .bind(id_of_project)
        .bind(content_of_source)
        .execute(&database)
        .await
        .unwrap();

    sqlx::query("INSERT INTO origin_definitions_of_prototype (id, id_of_prototype, kind, display_name, declaration_order) VALUES (?, ?, 'defaultGame', 'Default game', 0)")
        .bind(id_of_origin_definition.to_string()).bind(id_of_prototype.to_string()).execute(&database).await.unwrap();

    sqlx::query("INSERT INTO variants_of_prototype (id, id_of_prototype, name, key_of_name, notes, fingerprint, version_of_fingerprint) VALUES (?, ?, NULL, NULL, '', 'sha256:v2:b452ff32de79105070365f5e7632a21f9abd29f57e0522bd488b022625a53e23', 2)")
        .bind(id_of_variant.to_string()).bind(id_of_prototype.to_string()).execute(&database).await.unwrap();
    sqlx::query("INSERT INTO activation_of_variant (id_of_variant, is_active) VALUES (?, 1)")
        .bind(id_of_variant.to_string())
        .execute(&database)
        .await
        .unwrap();
    sqlx::query("INSERT INTO origins_of_variant (id_of_variant, id_of_origin_definition, id_of_prototype) VALUES (?, ?, ?)")
        .bind(id_of_variant.to_string()).bind(id_of_origin_definition.to_string()).bind(id_of_prototype.to_string()).execute(&database).await.unwrap();

    (directory, database, id_of_variant)
}
