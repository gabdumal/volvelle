mod support;

use volvelle_lib::{
    features::projects::{
        errors::ErrorOfProject,
        operations::{create_project, delete_project, get_project, list_projects, update_project},
    },
    shared::domain::ids::{
        IdOfOriginDefinition, IdOfPrototype, IdOfSimulation, IdOfTrial, IdOfVariant,
    },
};

#[tokio::test]
async fn creates_lists_updates_and_deletes_projects() {
    let (_directory, database) = support::temporary_database().await;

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
    let (_directory, database) = support::temporary_database().await;
    create_project(&database, "Straße", "").await.unwrap();

    let result = create_project(&database, "STRASSE", "").await;
    assert!(matches!(result, Err(ErrorOfProject::DuplicateName)));
}

#[tokio::test]
async fn rejects_duplicate_project_names_on_update() {
    let (_directory, database) = support::temporary_database().await;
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
    let (directory, database) = support::temporary_database().await;
    let project = create_project(&database, "Persistence", "Notes")
        .await
        .unwrap();
    database.close().await;

    let reopened = volvelle_lib::infrastructure::database::connect_database(
        directory.path().join("volvelle.sqlite3"),
    )
    .await
    .unwrap();
    let restored = get_project(&reopened, *project.id()).await.unwrap();
    assert_eq!(restored.name().as_ref(), "Persistence");
}

#[tokio::test]
async fn deletes_nested_terminal_simulations_and_their_trial_history_atomically() {
    let (_directory, database) = support::temporary_database().await;
    let project = create_project(&database, "Nested resources", "")
        .await
        .unwrap();
    let id_of_prototype = IdOfPrototype::new_v4();
    let id_of_variant = IdOfVariant::new_v4();
    let id_of_origin_definition = IdOfOriginDefinition::new_v4();
    let id_of_simulation = IdOfSimulation::new_v4();
    let id_of_trial = IdOfTrial::new_v4();

    sqlx::query(
        "INSERT INTO prototypes          (id, id_of_project, name, key_of_name, notes, name_of_source_file, content)          VALUES (?, ?, 'Prototype', 'prototype', '', 'game.lud', '(game \"test\")')",
    )
    .bind(id_of_prototype.to_string())
    .bind(project.id().to_string())
    .execute(&database)
    .await
    .unwrap();
    let inspection = serde_json::json!({
        "metadataOfGame": {"name":"Test game","countOfPlayers":2},
        "defaultOptionsInEffect": [],
        "categoriesOfOptions": [],
        "originDefinitions": [{
            "id": id_of_origin_definition.to_string(),
            "idOfPrototype": id_of_prototype.to_string(),
            "kind": "defaultGame",
            "displayName": "Default Game",
            "declarationOrder": 0,
            "priority": 0,
            "categories": []
        }]
    });
    sqlx::query("INSERT INTO origin_definitions_of_prototype (id, id_of_prototype, kind, display_name, declaration_order, priority) VALUES (?, ?, 'defaultGame', 'Default Game', 0, 0)")
        .bind(id_of_origin_definition.to_string())
        .bind(id_of_prototype.to_string())
        .execute(&database).await.unwrap();
    sqlx::query("INSERT INTO inspection_of_prototype (id_of_prototype, json_of_metadata_of_game, json_of_inspection, count_of_automatic_base_configurations, count_of_successful_automatic_base_configurations, count_of_failed_automatic_base_configurations) VALUES (?, '{\"name\":\"Test game\",\"countOfPlayers\":2}', ?, 1, 1, 0)")
        .bind(id_of_prototype.to_string())
        .bind(inspection.to_string())
        .execute(&database).await.unwrap();
    sqlx::query(
        "INSERT INTO variants_of_prototype (id, id_of_prototype, name, key_of_name, notes, fingerprint, version_of_fingerprint, json_of_options_in_effect, json_of_metadata_of_game) VALUES (?, ?, NULL, NULL, '', 'sha256:v1:f1d38379be24fe7b179a648cd19ee0e0458a18375d476d3844984bedb061e7bf', 1, '[]', '{\"name\":\"Test game\",\"countOfPlayers\":2}')",
    )
    .bind(id_of_variant.to_string())
    .bind(id_of_prototype.to_string())
    .execute(&database)
    .await
    .unwrap();
    sqlx::query("INSERT INTO origins_of_variant (id_of_variant, id_of_origin_definition, id_of_prototype) VALUES (?, ?, ?)")
        .bind(id_of_variant.to_string())
        .bind(id_of_origin_definition.to_string())
        .bind(id_of_prototype.to_string())
        .execute(&database).await.unwrap();
    sqlx::query("INSERT INTO activation_of_variant (id_of_variant, is_active) VALUES (?, 1)")
        .bind(id_of_variant.to_string())
        .execute(&database)
        .await
        .unwrap();
    sqlx::query(
        "INSERT INTO simulations          (id, name, notes, id_of_variant, master_seed, status, fingerprint_of_configuration,           version_of_fingerprint_algorithm, json_of_configuration, count_of_trials_requested)          VALUES (?, 'Simulation', '', ?, 1, 'queued', 'configuration-fingerprint', 1, '{}', 1)",
    )
    .bind(id_of_simulation.to_string())
    .bind(id_of_variant.to_string())
    .execute(&database)
    .await
    .unwrap();
    sqlx::query(
        "INSERT INTO trials_of_simulation (id, id_of_simulation, number_of_trial, status)          VALUES (?, ?, 1, 'pending')",
    )
    .bind(id_of_trial.to_string())
    .bind(id_of_simulation.to_string())
    .execute(&database)
    .await
    .unwrap();

    let result = delete_project(&database, *project.id()).await;
    assert!(matches!(
        result,
        Err(ErrorOfProject::SimulationsRequireCancellation)
    ));

    let count_of_simulations =
        sqlx::query_scalar::<_, i64>("SELECT COUNT(*) FROM simulations WHERE id = ?")
            .bind(id_of_simulation.to_string())
            .fetch_one(&database)
            .await
            .unwrap();
    assert_eq!(count_of_simulations, 1);
    assert!(get_project(&database, *project.id()).await.is_ok());

    sqlx::query("UPDATE simulations SET status = 'cancelled' WHERE id = ?")
        .bind(id_of_simulation.to_string())
        .execute(&database)
        .await
        .unwrap();

    delete_project(&database, *project.id()).await.unwrap();

    let count_of_remaining_simulations =
        sqlx::query_scalar::<_, i64>("SELECT COUNT(*) FROM simulations WHERE id = ?")
            .bind(id_of_simulation.to_string())
            .fetch_one(&database)
            .await
            .unwrap();
    let count_of_remaining_trials =
        sqlx::query_scalar::<_, i64>("SELECT COUNT(*) FROM trials_of_simulation WHERE id = ?")
            .bind(id_of_trial.to_string())
            .fetch_one(&database)
            .await
            .unwrap();

    assert_eq!(count_of_remaining_simulations, 0);
    assert_eq!(count_of_remaining_trials, 0);
    assert!(matches!(
        get_project(&database, *project.id()).await,
        Err(ErrorOfProject::ProjectNotFound)
    ));
}
