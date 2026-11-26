mod support;

use volvelle_lib::features::projects::{
    errors::ErrorOfProject,
    operations::{create_project, delete_project, get_project, list_projects, update_project},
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
        Err(ErrorOfProject::ProjectWasNotFound)
    ));
}

#[tokio::test]
async fn enforces_unicode_aware_project_name_uniqueness() {
    let (_directory, database) = support::temporary_database().await;
    create_project(&database, "Straße", "").await.unwrap();

    let result = create_project(&database, "STRASSE", "").await;
    assert!(matches!(result, Err(ErrorOfProject::NameIsDuplicate)));
}

#[tokio::test]
async fn rejects_duplicate_project_names_on_update() {
    let (_directory, database) = support::temporary_database().await;
    let first = create_project(&database, "Chess", "").await.unwrap();
    let second = create_project(&database, "Go", "").await.unwrap();

    let result = update_project(&database, *second.id(), "chess", "").await;
    assert!(matches!(result, Err(ErrorOfProject::NameIsDuplicate)));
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
