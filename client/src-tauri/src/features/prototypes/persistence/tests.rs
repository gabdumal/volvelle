use sqlx::SqlitePool;
use tempfile::TempDir;

use crate::{
    features::{
        prototypes::{
            errors::ErrorOfPrototype,
            model::{AttributesOfPrototype, Prototype},
        },
        variants::{
            inspection::InspectionOfPrototype,
            materialization::PartsOfAutomaticVariantMaterialization,
        },
    },
    infrastructure::database::connect_workspace_database,
    shared::domain::{
        canonical_name::key_of_canonical_name,
        ids::{IdOfProject, IdOfPrototype},
    },
};

use super::{
    get_prototype, insert_prototype_with_automatic_materialization, map_write_error,
    update_prototype_metadata,
};

async fn fresh_database_with_project() -> (TempDir, SqlitePool, IdOfProject) {
    let directory = tempfile::tempdir().expect("temporary database directory should be created");
    let database = connect_workspace_database(directory.path().join("volvelle.sqlite3"))
        .await
        .expect("canonical database migrations should be applied");
    let id_of_project = IdOfProject::new_v4();
    sqlx::query("INSERT INTO projects (id, name, key_of_name, notes) VALUES (?, ?, ?, '')")
        .bind(id_of_project.to_string())
        .bind("Test project")
        .bind(key_of_canonical_name("Test project"))
        .execute(&database)
        .await
        .expect("test project should be persisted");
    (directory, database, id_of_project)
}

fn prototype(id_of_project: IdOfProject, name: &str) -> Prototype {
    Prototype::build(AttributesOfPrototype {
        id_of_project,
        name: name.to_owned(),
        notes: String::new(),
        name_of_source_file: format!("{name}.lud"),
        content: format!("(game \"{name}\")"),
    })
    .expect("test prototype should be valid")
}

async fn insert_raw_prototype(
    database: &SqlitePool,
    id: &str,
    id_of_project: IdOfProject,
    name: &str,
) {
    sqlx::query(
        "INSERT INTO prototypes \
         (id, id_of_project, name, key_of_name, notes, name_of_source_file, content) \
         VALUES (?, ?, ?, ?, '', 'game.lud', '(game test)')",
    )
    .bind(id)
    .bind(id_of_project.to_string())
    .bind(name)
    .bind(key_of_canonical_name(name))
    .execute(database)
    .await
    .expect("test prototype row should be persisted");
}

#[tokio::test]
async fn reports_only_the_composite_prototype_name_constraint_as_duplicate_name() {
    let (_directory, database, id_of_project) = fresh_database_with_project().await;
    let first_id = "00000000-0000-4000-8000-000000000001";
    insert_raw_prototype(&database, first_id, id_of_project, "Chess").await;

    let duplicate_name_error = sqlx::query(
        "INSERT INTO prototypes \
         (id, id_of_project, name, key_of_name, notes, name_of_source_file, content) \
         VALUES (?, ?, 'CHESS', ?, '', 'game.lud', '(game test)')",
    )
    .bind("00000000-0000-4000-8000-000000000002")
    .bind(id_of_project.to_string())
    .bind(key_of_canonical_name("CHESS"))
    .execute(&database)
    .await
    .expect_err("canonical prototype names must be unique within a project");
    assert!(matches!(
        map_write_error(duplicate_name_error),
        ErrorOfPrototype::DuplicateName
    ));

    let duplicate_id_error = sqlx::query(
        "INSERT INTO prototypes \
         (id, id_of_project, name, key_of_name, notes, name_of_source_file, content) \
         VALUES (?, ?, 'Go', ?, '', 'game.lud', '(game test)')",
    )
    .bind(first_id)
    .bind(id_of_project.to_string())
    .bind(key_of_canonical_name("Go"))
    .execute(&database)
    .await
    .expect_err("prototype identifiers must be unique");
    assert!(matches!(
        map_write_error(duplicate_id_error),
        ErrorOfPrototype::StorageFailure(_)
    ));
}

#[tokio::test]
async fn rolls_back_the_prototype_when_automatic_materialization_is_invalid() {
    let (_directory, database, id_of_project) = fresh_database_with_project().await;
    let prototype = prototype(id_of_project, "Invalid inspection");
    let materialization = PartsOfAutomaticVariantMaterialization {
        id_of_prototype: *prototype.id(),
        inspection: InspectionOfPrototype {
            options: Vec::new(),
            origin_definitions: Vec::new(),
        },
        variants: Vec::new(),
    };

    let result =
        insert_prototype_with_automatic_materialization(&database, &prototype, &materialization)
            .await;
    assert!(matches!(
        result,
        Err(ErrorOfPrototype::PersistenceFailureOfAutomaticVariantMaterialization(_))
    ));

    let prototype_count =
        sqlx::query_scalar::<_, i64>("SELECT COUNT(*) FROM prototypes WHERE id = ?")
            .bind(prototype.id().to_string())
            .fetch_one(&database)
            .await
            .unwrap();
    let origin_count = sqlx::query_scalar::<_, i64>(
        "SELECT COUNT(*) FROM origin_definitions_of_prototype WHERE id_of_prototype = ?",
    )
    .bind(prototype.id().to_string())
    .fetch_one(&database)
    .await
    .unwrap();

    assert_eq!(prototype_count, 0);
    assert_eq!(origin_count, 0);

    sqlx::query(
        "INSERT INTO prototypes \
         (id, id_of_project, name, key_of_name, notes, name_of_source_file, content) \
         VALUES (?, ?, 'Retry-after-rollback', 'retry-after-rollback', '', 'game.lud', '(game retry)')",
    )
    .bind(prototype.id().to_string())
    .bind(id_of_project.to_string())
    .execute(&database)
    .await
    .expect("the failed transaction should release its write lock and roll back the row");
}

#[tokio::test]
async fn maps_prototype_foreign_key_violations_to_missing_project() {
    let (_directory, database, _id_of_project) = fresh_database_with_project().await;
    let missing_project = IdOfProject::new_v4();
    let error = sqlx::query(
        "INSERT INTO prototypes \
         (id, id_of_project, name, key_of_name, notes, name_of_source_file, content) \
         VALUES (?, ?, 'Orphan', 'orphan', '', 'game.lud', '(game test)')",
    )
    .bind("00000000-0000-4000-8000-000000000003")
    .bind(missing_project.to_string())
    .execute(&database)
    .await
    .expect_err("a prototype must reference an existing project");

    assert!(matches!(
        map_write_error(error),
        ErrorOfPrototype::ProjectNotFound
    ));
}

#[tokio::test]
async fn rejects_prototype_metadata_updates_that_conflict_with_another_name() {
    let (_directory, database, id_of_project) = fresh_database_with_project().await;
    let id_of_first = "00000000-0000-4000-8000-000000000011";
    let id_of_second = "00000000-0000-4000-8000-000000000012";
    insert_raw_prototype(&database, id_of_first, id_of_project, "Chess").await;
    insert_raw_prototype(&database, id_of_second, id_of_project, "Go").await;

    let conflicting_update = Prototype::reconstitute(
        id_of_first.parse::<IdOfPrototype>().unwrap(),
        AttributesOfPrototype {
            id_of_project,
            name: "GO".to_owned(),
            notes: "Updated notes".to_owned(),
            name_of_source_file: "chess.lud".to_owned(),
            content: "(game test)".to_owned(),
        },
    )
    .unwrap();

    assert!(matches!(
        update_prototype_metadata(&database, &conflicting_update).await,
        Err(ErrorOfPrototype::DuplicateName)
    ));
    let stored_name = sqlx::query_scalar::<_, String>("SELECT name FROM prototypes WHERE id = ?")
        .bind(id_of_first)
        .fetch_one(&database)
        .await
        .unwrap();
    assert_eq!(stored_name, "Chess");
}

#[tokio::test]
async fn rejects_prototype_rows_with_a_corrupted_canonical_name_key() {
    let (_directory, database, id_of_project) = fresh_database_with_project().await;
    let id = "00000000-0000-4000-8000-000000000004";
    insert_raw_prototype(&database, id, id_of_project, "Chess").await;
    sqlx::query("UPDATE prototypes SET key_of_name = 'incorrect-key' WHERE id = ?")
        .bind(id)
        .execute(&database)
        .await
        .unwrap();

    assert!(matches!(
        get_prototype(
            &database,
            id_of_project,
            id.parse::<IdOfPrototype>().unwrap()
        )
        .await,
        Err(ErrorOfPrototype::InvalidStoredData(_))
    ));
}
