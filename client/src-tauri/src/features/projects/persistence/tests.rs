use sqlx::SqlitePool;
use tempfile::TempDir;

use crate::{
    features::projects::{
        errors::ErrorOfProject,
        model::{AttributesOfProject, Project},
    },
    infrastructure::database::connect_database,
    shared::domain::ids::{IdOfProject, IdOfSimulation},
};

use super::{delete_project, get_project, insert_project, list_projects, update_project};

async fn fresh_database() -> (TempDir, SqlitePool) {
    let directory = tempfile::tempdir().expect("temporary database directory should be created");
    let database = connect_database(directory.path().join("volvelle.sqlite3"))
        .await
        .expect("canonical database migrations should be applied");
    (directory, database)
}

fn project_with_id(id: IdOfProject, name: &str, notes: &str) -> Project {
    Project::reconstitute(
        id,
        AttributesOfProject {
            name: name.to_owned(),
            notes: notes.to_owned(),
        },
    )
    .expect("test project should be valid")
}

#[tokio::test]
async fn persists_reads_updates_lists_and_deletes_a_project() {
    let (_directory, database) = fresh_database().await;
    let project = Project::build(AttributesOfProject {
        name: "  Chess  ".to_owned(),
        notes: "Initial notes".to_owned(),
    })
    .unwrap();

    insert_project(&database, &project).await.unwrap();
    assert_eq!(
        get_project(&database, *project.id()).await.unwrap(),
        project
    );
    assert_eq!(
        list_projects(&database).await.unwrap(),
        vec![project.clone()]
    );

    let updated_project = project_with_id(*project.id(), "Go", "Updated notes");
    update_project(&database, &updated_project).await.unwrap();
    assert_eq!(
        get_project(&database, *project.id()).await.unwrap(),
        updated_project
    );

    delete_project(&database, *project.id()).await.unwrap();
    assert!(matches!(
        get_project(&database, *project.id()).await,
        Err(ErrorOfProject::ProjectNotFound)
    ));
}

#[tokio::test]
async fn reports_duplicate_names_using_canonical_unicode_case_folding() {
    let (_directory, database) = fresh_database().await;
    let project = project_with_id(IdOfProject::new_v4(), "Café", "");
    let canonically_equivalent_project = project_with_id(IdOfProject::new_v4(), "CAFE\u{301}", "");

    insert_project(&database, &project).await.unwrap();
    assert!(matches!(
        insert_project(&database, &canonically_equivalent_project).await,
        Err(ErrorOfProject::DuplicateName)
    ));
}

#[tokio::test]
async fn does_not_report_a_primary_key_collision_as_a_duplicate_name() {
    let (_directory, database) = fresh_database().await;
    let original_project = project_with_id(IdOfProject::new_v4(), "Chess", "");
    let project_with_same_id = project_with_id(*original_project.id(), "Go", "");

    insert_project(&database, &original_project).await.unwrap();
    assert!(matches!(
        insert_project(&database, &project_with_same_id).await,
        Err(ErrorOfProject::StorageFailure(_))
    ));
}

#[tokio::test]
async fn rejects_updates_that_conflict_with_another_projects_canonical_name() {
    let (_directory, database) = fresh_database().await;
    let first_project = project_with_id(IdOfProject::new_v4(), "Chess", "First");
    let second_project = project_with_id(IdOfProject::new_v4(), "Go", "Second");
    insert_project(&database, &first_project).await.unwrap();
    insert_project(&database, &second_project).await.unwrap();

    let conflicting_update = project_with_id(*first_project.id(), "GO", "Changed");
    assert!(matches!(
        update_project(&database, &conflicting_update).await,
        Err(ErrorOfProject::DuplicateName)
    ));
    assert_eq!(
        get_project(&database, *first_project.id()).await.unwrap(),
        first_project
    );
    assert_eq!(
        get_project(&database, *second_project.id()).await.unwrap(),
        second_project
    );
}

#[tokio::test]
async fn detects_corrupted_canonical_name_keys_when_reconstituting_a_project() {
    let (_directory, database) = fresh_database().await;
    let project = project_with_id(IdOfProject::new_v4(), "Chess", "");
    insert_project(&database, &project).await.unwrap();

    sqlx::query("UPDATE projects SET key_of_name = 'incorrect-key' WHERE id = ?")
        .bind(project.id().to_string())
        .execute(&database)
        .await
        .unwrap();

    assert!(matches!(
        get_project(&database, *project.id()).await,
        Err(ErrorOfProject::InvalidStoredData(_))
    ));
}

#[tokio::test]
async fn returns_not_found_when_updating_a_missing_project() {
    let (_directory, database) = fresh_database().await;
    let missing_project = project_with_id(IdOfProject::new_v4(), "Chess", "");

    assert!(matches!(
        update_project(&database, &missing_project).await,
        Err(ErrorOfProject::ProjectNotFound)
    ));
}

#[tokio::test]
async fn refuses_project_deletion_without_removing_a_queued_descendant_simulation() {
    use crate::features::simulations::test_support::database_with_variant;

    let (_directory, database, id_of_variant) = database_with_variant().await;
    let id_of_project = sqlx::query_scalar::<_, String>(
        "SELECT prototypes.id_of_project \
         FROM variants_of_prototype \
         INNER JOIN prototypes ON prototypes.id = variants_of_prototype.id_of_prototype \
         WHERE variants_of_prototype.id = ?",
    )
    .bind(id_of_variant.to_string())
    .fetch_one(&database)
    .await
    .unwrap()
    .parse::<IdOfProject>()
    .unwrap();
    let id_of_simulation = IdOfSimulation::new_v4();

    sqlx::query(
        "INSERT INTO simulations \
         (id, name, notes, id_of_variant, master_seed, status, fingerprint_of_configuration, \
          version_of_fingerprint_algorithm, json_of_configuration, count_of_trials_requested) \
         VALUES (?, 'Queued simulation', '', ?, 42, 'queued', 'fingerprint', 5, '{}', 1)",
    )
    .bind(id_of_simulation.to_string())
    .bind(id_of_variant.to_string())
    .execute(&database)
    .await
    .unwrap();

    assert!(matches!(
        delete_project(&database, id_of_project).await,
        Err(ErrorOfProject::SimulationsRequireTeardown)
    ));

    let project_count = sqlx::query_scalar::<_, i64>("SELECT COUNT(*) FROM projects WHERE id = ?")
        .bind(id_of_project.to_string())
        .fetch_one(&database)
        .await
        .unwrap();
    let simulation_status =
        sqlx::query_scalar::<_, String>("SELECT status FROM simulations WHERE id = ?")
            .bind(id_of_simulation.to_string())
            .fetch_one(&database)
            .await
            .unwrap();
    let queue_count = sqlx::query_scalar::<_, i64>(
        "SELECT COUNT(*) FROM simulation_queue WHERE id_of_simulation = ?",
    )
    .bind(id_of_simulation.to_string())
    .fetch_one(&database)
    .await
    .unwrap();

    assert_eq!(project_count, 1);
    assert_eq!(simulation_status, "queued");
    assert_eq!(queue_count, 1);
}
