use tempfile::TempDir;

use crate::{
    features::simulations::persistence::{
        ErrorOfSimulationPersistence, delete_simulations_of_variant,
    },
    infrastructure::database::{connect_execution_database, connect_workspace_database},
    shared::domain::ids::{
        IdOfOriginDefinition, IdOfProject, IdOfPrototype, IdOfSimulation, IdOfTrial, IdOfVariant,
    },
};

use super::{ErrorOfVariantPersistence, delete_variant, mapping::map_write_error};

async fn databases_with_variant() -> (
    TempDir,
    sqlx::SqlitePool,
    sqlx::SqlitePool,
    IdOfPrototype,
    IdOfVariant,
) {
    let directory = tempfile::tempdir().unwrap();
    let workspace = connect_workspace_database(directory.path().join("workspace.sqlite3"))
        .await
        .unwrap();
    let execution = connect_execution_database(directory.path().join("simulation-runs.sqlite3"))
        .await
        .unwrap();
    let id_of_project = IdOfProject::new_v4();
    let id_of_prototype = IdOfPrototype::new_v4();
    let id_of_origin_definition = IdOfOriginDefinition::new_v4();
    let id_of_variant = IdOfVariant::new_v4();

    sqlx::query(
        "INSERT INTO projects (id, name, key_of_name, notes) \
         VALUES (?, 'Project', 'project', '')",
    )
    .bind(id_of_project.to_string())
    .execute(&workspace)
    .await
    .unwrap();
    sqlx::query(
        "INSERT INTO prototypes \
         (id, id_of_project, name, key_of_name, notes, name_of_source_file, content) \
         VALUES (?, ?, 'Prototype', 'prototype', '', 'game.lud', '(game \"test\")')",
    )
    .bind(id_of_prototype.to_string())
    .bind(id_of_project.to_string())
    .execute(&workspace)
    .await
    .unwrap();
    sqlx::query(
        "INSERT INTO origin_definitions_of_prototype \
         (id, id_of_prototype, kind, display_name, declaration_order) \
         VALUES (?, ?, 'defaultGame', 'Default game', 0)",
    )
    .bind(id_of_origin_definition.to_string())
    .bind(id_of_prototype.to_string())
    .execute(&workspace)
    .await
    .unwrap();
    sqlx::query(
        "INSERT INTO variants_of_prototype \
         (id, id_of_prototype, name, key_of_name, notes, fingerprint) \
         VALUES (?, ?, NULL, NULL, '', 'initial-fingerprint')",
    )
    .bind(id_of_variant.to_string())
    .bind(id_of_prototype.to_string())
    .execute(&workspace)
    .await
    .unwrap();

    (
        directory,
        workspace,
        execution,
        id_of_prototype,
        id_of_variant,
    )
}

#[tokio::test]
async fn deletes_variant_without_simulations() {
    let (_directory, workspace, _execution, id_of_prototype, id_of_variant) =
        databases_with_variant().await;

    delete_variant(&workspace, id_of_prototype, id_of_variant)
        .await
        .unwrap();

    let count =
        sqlx::query_scalar::<_, i64>("SELECT COUNT(*) FROM variants_of_prototype WHERE id = ?")
            .bind(id_of_variant.to_string())
            .fetch_one(&workspace)
            .await
            .unwrap();
    assert_eq!(count, 0);
}

#[tokio::test]
async fn deletes_terminal_simulations_and_their_trial_history_before_variant_deletion() {
    let (_directory, workspace, execution, id_of_prototype, id_of_variant) =
        databases_with_variant().await;
    let id_of_simulation = IdOfSimulation::new_v4();
    let id_of_trial = IdOfTrial::new_v4();

    sqlx::query(
        "INSERT INTO simulations \
         (id, name, notes, id_of_variant, status, fingerprint_of_configuration, \
          json_of_configuration, count_of_trials_requested) \
         VALUES (?, 'Simulation to delete', '', ?, 'cancelled', 'fingerprint', '{}', 1)",
    )
    .bind(id_of_simulation.to_string())
    .bind(id_of_variant.to_string())
    .execute(&execution)
    .await
    .unwrap();
    sqlx::query(
        "INSERT INTO trials_of_simulation \
         (id, id_of_simulation, number_of_trial, seed_of_game, status, termination_reason) \
         VALUES (?, ?, 1, 101, 'cancelled', 'forceCancelled')",
    )
    .bind(id_of_trial.to_string())
    .bind(id_of_simulation.to_string())
    .execute(&execution)
    .await
    .unwrap();

    delete_simulations_of_variant(&execution, id_of_variant)
        .await
        .unwrap();
    delete_variant(&workspace, id_of_prototype, id_of_variant)
        .await
        .unwrap();

    let simulation_count =
        sqlx::query_scalar::<_, i64>("SELECT COUNT(*) FROM simulations WHERE id = ?")
            .bind(id_of_simulation.to_string())
            .fetch_one(&execution)
            .await
            .unwrap();
    let trial_count =
        sqlx::query_scalar::<_, i64>("SELECT COUNT(*) FROM trials_of_simulation WHERE id = ?")
            .bind(id_of_trial.to_string())
            .fetch_one(&execution)
            .await
            .unwrap();
    let variant_count =
        sqlx::query_scalar::<_, i64>("SELECT COUNT(*) FROM variants_of_prototype WHERE id = ?")
            .bind(id_of_variant.to_string())
            .fetch_one(&workspace)
            .await
            .unwrap();

    assert_eq!(simulation_count, 0);
    assert_eq!(trial_count, 0);
    assert_eq!(variant_count, 0);
}

#[tokio::test]
async fn refuses_execution_history_cleanup_while_a_simulation_is_non_terminal() {
    let (_directory, workspace, execution, _id_of_prototype, id_of_variant) =
        databases_with_variant().await;
    let id_of_simulation = IdOfSimulation::new_v4();

    sqlx::query(
        "INSERT INTO simulations \
         (id, name, notes, id_of_variant, status, fingerprint_of_configuration, \
          json_of_configuration, count_of_trials_requested) \
         VALUES (?, 'Queued simulation', '', ?, 'queued', 'fingerprint', '{}', 1)",
    )
    .bind(id_of_simulation.to_string())
    .bind(id_of_variant.to_string())
    .execute(&execution)
    .await
    .unwrap();

    let result = delete_simulations_of_variant(&execution, id_of_variant).await;

    assert!(matches!(
        result,
        Err(ErrorOfSimulationPersistence::SimulationNotInactive)
    ));
    let variant_count =
        sqlx::query_scalar::<_, i64>("SELECT COUNT(*) FROM variants_of_prototype WHERE id = ?")
            .bind(id_of_variant.to_string())
            .fetch_one(&workspace)
            .await
            .unwrap();
    let simulation_count =
        sqlx::query_scalar::<_, i64>("SELECT COUNT(*) FROM simulations WHERE id = ?")
            .bind(id_of_simulation.to_string())
            .fetch_one(&execution)
            .await
            .unwrap();
    assert_eq!(variant_count, 1);
    assert_eq!(simulation_count, 1);
}

#[tokio::test]
async fn classifies_variant_name_fingerprint_and_identifier_conflicts_separately() {
    let (_directory, workspace, _execution, id_of_prototype, id_of_variant) =
        databases_with_variant().await;
    let original_fingerprint = sqlx::query_scalar::<_, String>(
        "SELECT fingerprint FROM variants_of_prototype WHERE id = ?",
    )
    .bind(id_of_variant.to_string())
    .fetch_one(&workspace)
    .await
    .unwrap();

    sqlx::query(
        "UPDATE variants_of_prototype SET name = 'Chess', key_of_name = 'chess' WHERE id = ?",
    )
    .bind(id_of_variant.to_string())
    .execute(&workspace)
    .await
    .unwrap();

    let duplicate_name_error = sqlx::query(
        "INSERT INTO variants_of_prototype \
         (id, id_of_prototype, name, key_of_name, notes, fingerprint) \
         VALUES (?, ?, 'CHESS', 'chess', '', 'fingerprint-for-name-conflict')",
    )
    .bind(IdOfVariant::new_v4().to_string())
    .bind(id_of_prototype.to_string())
    .execute(&workspace)
    .await
    .expect_err("Variant names must be unique within a Prototype");
    assert!(matches!(
        map_write_error(duplicate_name_error),
        ErrorOfVariantPersistence::DuplicateNameOfVariant
    ));

    let duplicate_fingerprint_error = sqlx::query(
        "INSERT INTO variants_of_prototype \
         (id, id_of_prototype, name, key_of_name, notes, fingerprint) \
         VALUES (?, ?, NULL, NULL, '', ?)",
    )
    .bind(IdOfVariant::new_v4().to_string())
    .bind(id_of_prototype.to_string())
    .bind(&original_fingerprint)
    .execute(&workspace)
    .await
    .expect_err("A Prototype cannot store the same configuration fingerprint twice");
    assert!(matches!(
        map_write_error(duplicate_fingerprint_error),
        ErrorOfVariantPersistence::FingerprintCollision
    ));

    let duplicate_identifier_error = sqlx::query(
        "INSERT INTO variants_of_prototype \
         (id, id_of_prototype, name, key_of_name, notes, fingerprint) \
         VALUES (?, ?, NULL, NULL, '', 'different-fingerprint')",
    )
    .bind(id_of_variant.to_string())
    .bind(id_of_prototype.to_string())
    .execute(&workspace)
    .await
    .expect_err("Variant identifiers must be unique");
    assert!(matches!(
        map_write_error(duplicate_identifier_error),
        ErrorOfVariantPersistence::Storage(_)
    ));
}
