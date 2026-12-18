mod support;

use sqlx::SqlitePool;
use tempfile::TempDir;
use volvelle_lib::{
    features::projects::{
        errors::ErrorOfProject,
        operations::{create_project, delete_project, get_project, list_projects, update_project},
    },
    infrastructure::database::{connect_execution_database, connect_workspace_database},
    shared::domain::ids::{
        IdOfOriginDefinition, IdOfPrototype, IdOfSimulation, IdOfTrial, IdOfVariant,
    },
};

async fn temporary_workspace_and_execution_databases() -> (TempDir, SqlitePool, SqlitePool) {
    let directory = tempfile::tempdir().expect("temporary database directory should be created");
    let workspace = connect_workspace_database(directory.path().join("workspace.sqlite3"))
        .await
        .expect("temporary workspace database should be initialized");
    let execution = connect_execution_database(directory.path().join("simulation-runs.sqlite3"))
        .await
        .expect("temporary execution database should be initialized");
    (directory, workspace, execution)
}

#[tokio::test]
async fn creates_lists_updates_and_deletes_projects() {
    let (_directory, database) = support::temporary_workspace_database().await;

    let created = create_project(&database, "Chess Research", "Opening notes")
        .await
        .unwrap();
    assert_eq!(created.name().as_ref(), "Chess Research");
    assert_eq!(created.notes().as_ref(), "Opening notes");

    let listed = list_projects(&database).await.unwrap();
    assert_eq!(listed.len(), 1);

    let updated = update_project(&database, *created.id(), "Chess", "Updated notes")
        .await
        .unwrap();
    assert_eq!(updated.name().as_ref(), "Chess");
    assert_eq!(updated.notes().as_ref(), "Updated notes");

    let retrieved = get_project(&database, *created.id()).await.unwrap();
    assert_eq!(retrieved, updated);

    delete_project(&database, *created.id()).await.unwrap();
    assert!(matches!(
        get_project(&database, *created.id()).await,
        Err(ErrorOfProject::ProjectNotFound)
    ));
}

#[tokio::test]
async fn enforces_unicode_aware_project_name_uniqueness() {
    let (_directory, database) = support::temporary_workspace_database().await;
    create_project(&database, "Straße", "").await.unwrap();

    let result = create_project(&database, "STRASSE", "").await;
    assert!(matches!(result, Err(ErrorOfProject::DuplicateName)));
}

#[tokio::test]
async fn rejects_duplicate_project_names_on_update() {
    let (_directory, database) = support::temporary_workspace_database().await;
    let first = create_project(&database, "Chess", "").await.unwrap();
    let second = create_project(&database, "Go", "").await.unwrap();

    let result = update_project(&database, *second.id(), "chess", "").await;
    assert!(matches!(result, Err(ErrorOfProject::DuplicateName)));
    assert_eq!(
        get_project(&database, *second.id())
            .await
            .unwrap()
            .name()
            .as_ref(),
        "Go"
    );
    assert_eq!(
        get_project(&database, *first.id())
            .await
            .unwrap()
            .name()
            .as_ref(),
        "Chess"
    );
}

#[tokio::test]
async fn persists_projects_across_database_reopen() {
    let (directory, database) = support::temporary_workspace_database().await;
    let project = create_project(&database, "Persistence", "Notes")
        .await
        .unwrap();
    database.close().await;

    let reopened = volvelle_lib::infrastructure::database::connect_workspace_database(
        directory.path().join("workspace.sqlite3"),
    )
    .await
    .unwrap();
    let restored = get_project(&reopened, *project.id()).await.unwrap();
    assert_eq!(restored.name().as_ref(), "Persistence");
}

#[tokio::test]
async fn deleting_a_workspace_project_does_not_mutate_the_separate_execution_database() {
    let (_directory, workspace, execution) = temporary_workspace_and_execution_databases().await;
    let project = create_project(&workspace, "Nested resources", "")
        .await
        .unwrap();
    let id_of_prototype = IdOfPrototype::new_v4();
    let id_of_origin_definition = IdOfOriginDefinition::new_v4();
    let id_of_variant = IdOfVariant::new_v4();
    let id_of_simulation = IdOfSimulation::new_v4();
    let id_of_trial = IdOfTrial::new_v4();

    sqlx::query(
        "INSERT INTO prototypes (id, id_of_project, name, key_of_name, notes, name_of_source_file, content) \
         VALUES (?, ?, 'Prototype', 'prototype', '', 'game.lud', '(game \"test\")')",
    )
    .bind(id_of_prototype.to_string())
    .bind(project.id().to_string())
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
        "INSERT INTO variants_of_prototype (id, id_of_prototype, name, key_of_name, notes, fingerprint) \
         VALUES (?, ?, NULL, NULL, '', 'variant-fingerprint')",
    )
    .bind(id_of_variant.to_string())
    .bind(id_of_prototype.to_string())
    .execute(&workspace)
    .await
    .unwrap();
    sqlx::query(
        "INSERT INTO origins_of_variant (id_of_variant, id_of_origin_definition, id_of_prototype) \
         VALUES (?, ?, ?)",
    )
    .bind(id_of_variant.to_string())
    .bind(id_of_origin_definition.to_string())
    .bind(id_of_prototype.to_string())
    .execute(&workspace)
    .await
    .unwrap();
    sqlx::query(
        "INSERT INTO simulations (id, name, notes, id_of_variant, status, fingerprint_of_configuration, \
         json_of_configuration, count_of_trials_requested) \
         VALUES (?, 'Simulation', '', ?, 'queued', 'configuration-fingerprint', '{}', 1)",
    )
    .bind(id_of_simulation.to_string())
    .bind(id_of_variant.to_string())
    .execute(&execution)
    .await
    .unwrap();
    sqlx::query(
        "INSERT INTO trials_of_simulation (id, id_of_simulation, number_of_trial, seed_of_game, status) \
         VALUES (?, ?, 1, 101, 'pending')",
    )
    .bind(id_of_trial.to_string())
    .bind(id_of_simulation.to_string())
    .execute(&execution)
    .await
    .unwrap();

    delete_project(&workspace, *project.id()).await.unwrap();
    assert!(matches!(
        get_project(&workspace, *project.id()).await,
        Err(ErrorOfProject::ProjectNotFound)
    ));

    let remaining_simulations =
        sqlx::query_scalar::<_, i64>("SELECT COUNT(*) FROM simulations WHERE id = ?")
            .bind(id_of_simulation.to_string())
            .fetch_one(&execution)
            .await
            .unwrap();
    let remaining_trials =
        sqlx::query_scalar::<_, i64>("SELECT COUNT(*) FROM trials_of_simulation WHERE id = ?")
            .bind(id_of_trial.to_string())
            .fetch_one(&execution)
            .await
            .unwrap();
    assert_eq!(remaining_simulations, 1);
    assert_eq!(remaining_trials, 1);
}
