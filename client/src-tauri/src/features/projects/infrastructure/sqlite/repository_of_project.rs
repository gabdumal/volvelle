use std::str::FromStr;

use sqlx::{QueryBuilder, Row, Sqlite, SqlitePool, sqlite::SqliteRow};

use crate::{
    features::projects::{
        NAMES_OF_PROJECT,
        application::ports::{
            RepositoryErrorOfProject, RepositoryOfProject, RepositoryOperationOfProject,
        },
        domain::{IdOfProject, NameOfProject, Project},
        infrastructure::sqlite::TABLE_OF_PROJECTS,
    },
    infrastructure::persistence::sqlite::SqliteIdentifier,
};

#[derive(Clone)]
pub struct SqliteRepositoryOfProject {
    connection_pool: SqlitePool,
}

impl SqliteRepositoryOfProject {
    pub fn from_pool(connection_pool: SqlitePool) -> Self {
        Self { connection_pool }
    }
}

fn append_quoted_identifier(
    query_builder: &mut QueryBuilder<Sqlite>,
    sqlite_identifier: SqliteIdentifier,
) {
    query_builder.push("\"");
    query_builder.push(sqlite_identifier.as_str());
    query_builder.push("\"");
}

fn build_select_projects_query_builder() -> QueryBuilder<Sqlite> {
    let mut query_builder =
        QueryBuilder::<Sqlite>::new("SELECT id, name, name_key, description FROM ");
    append_quoted_identifier(&mut query_builder, TABLE_OF_PROJECTS);
    query_builder
}

#[async_trait::async_trait]
impl RepositoryOfProject for SqliteRepositoryOfProject {
    async fn insert(&self, project: &Project) -> Result<(), RepositoryErrorOfProject> {
        let mut query_builder = QueryBuilder::<Sqlite>::new("INSERT INTO ");
        append_quoted_identifier(&mut query_builder, TABLE_OF_PROJECTS);

        query_builder
            .push(" (id, name, name_key, description) VALUES (")
            .push_bind(project.id().to_string())
            .push(", ")
            .push_bind(project.name().as_ref().to_owned())
            .push(", ")
            .push_bind(project.name().uniqueness_key())
            .push(", ")
            .push_bind(project.description().as_ref().to_owned())
            .push(")");

        query_builder
            .build()
            .execute(&self.connection_pool)
            .await
            .map_err(|database_error| {
                map_sqlite_write_error(database_error, RepositoryOperationOfProject::Insert)
            })?;

        Ok(())
    }

    async fn find_by_id(
        &self,
        id: &IdOfProject,
    ) -> Result<Option<Project>, RepositoryErrorOfProject> {
        let mut query_builder = build_select_projects_query_builder();
        query_builder.push(" WHERE id = ").push_bind(id.to_string());

        let row = query_builder
            .build()
            .fetch_optional(&self.connection_pool)
            .await
            .map_err(|database_error| {
                map_sqlite_error(database_error, RepositoryOperationOfProject::FindById)
            })?;

        row.map(|row| decode_project(row, RepositoryOperationOfProject::FindById))
            .transpose()
    }

    async fn find_by_name(
        &self,
        name: &NameOfProject,
    ) -> Result<Option<IdOfProject>, RepositoryErrorOfProject> {
        let mut query_builder = QueryBuilder::<Sqlite>::new("SELECT id FROM ");
        append_quoted_identifier(&mut query_builder, TABLE_OF_PROJECTS);
        query_builder
            .push(" WHERE name_key = ")
            .push_bind(name.uniqueness_key());

        let row = query_builder
            .build()
            .fetch_optional(&self.connection_pool)
            .await
            .map_err(|database_error| {
                map_sqlite_error(database_error, RepositoryOperationOfProject::FindByName)
            })?;

        row.map(|row| decode_id_of_project(&row, RepositoryOperationOfProject::FindByName))
            .transpose()
    }

    async fn find_all(&self) -> Result<Vec<Project>, RepositoryErrorOfProject> {
        let mut query_builder = build_select_projects_query_builder();
        query_builder.push(" ORDER BY name_key COLLATE BINARY ASC, id ASC");

        let rows = query_builder
            .build()
            .fetch_all(&self.connection_pool)
            .await
            .map_err(|database_error| {
                map_sqlite_error(database_error, RepositoryOperationOfProject::FindAll)
            })?;

        rows.into_iter()
            .map(|row| decode_project(row, RepositoryOperationOfProject::FindAll))
            .collect()
    }

    async fn update(&self, project: &Project) -> Result<bool, RepositoryErrorOfProject> {
        let mut query_builder = QueryBuilder::<Sqlite>::new("UPDATE ");
        append_quoted_identifier(&mut query_builder, TABLE_OF_PROJECTS);

        query_builder
            .push(" SET name = ")
            .push_bind(project.name().as_ref().to_owned())
            .push(", name_key = ")
            .push_bind(project.name().uniqueness_key())
            .push(", description = ")
            .push_bind(project.description().as_ref().to_owned())
            .push(" WHERE id = ")
            .push_bind(project.id().to_string());

        let database_write_result = query_builder
            .build()
            .execute(&self.connection_pool)
            .await
            .map_err(|database_error| {
                map_sqlite_write_error(database_error, RepositoryOperationOfProject::Update)
            })?;

        Ok(database_write_result.rows_affected() > 0)
    }

    async fn delete(&self, id: &IdOfProject) -> Result<bool, RepositoryErrorOfProject> {
        let mut query_builder = QueryBuilder::<Sqlite>::new("DELETE FROM ");
        append_quoted_identifier(&mut query_builder, TABLE_OF_PROJECTS);
        query_builder.push(" WHERE id = ").push_bind(id.to_string());

        let database_write_result = query_builder
            .build()
            .execute(&self.connection_pool)
            .await
            .map_err(|database_error| {
                map_sqlite_error(database_error, RepositoryOperationOfProject::Delete)
            })?;

        Ok(database_write_result.rows_affected() > 0)
    }
}

fn decode_project(
    row: SqliteRow,
    operation: RepositoryOperationOfProject,
) -> Result<Project, RepositoryErrorOfProject> {
    let id = decode_id_of_project(&row, operation)?;
    let name: String = row
        .try_get("name")
        .map_err(|database_error| map_sqlite_error(database_error, operation))?;
    let stored_name_key: String = row
        .try_get("name_key")
        .map_err(|database_error| map_sqlite_error(database_error, operation))?;
    let description: String = row
        .try_get("description")
        .map_err(|database_error| map_sqlite_error(database_error, operation))?;

    let reconstituted_project =
        Project::reconstitute(id, name, description).map_err(|domain_error| {
            invalid_project_data(
                operation,
                format!(
                    "stored {entity_name} violates domain rules: {domain_error}",
                    entity_name = NAMES_OF_PROJECT.singular
                ),
            )
        })?;

    if reconstituted_project.name().uniqueness_key() != stored_name_key {
        return Err(invalid_project_data(
            operation,
            format!(
                concat!(
                    "stored name_key does not match the canonical key derived from ",
                    "the {entity_name} name"
                ),
                entity_name = NAMES_OF_PROJECT.singular
            ),
        ));
    }

    Ok(reconstituted_project)
}

fn decode_id_of_project(
    row: &SqliteRow,
    operation: RepositoryOperationOfProject,
) -> Result<IdOfProject, RepositoryErrorOfProject> {
    let id_text: String = row
        .try_get("id")
        .map_err(|database_error| map_sqlite_error(database_error, operation))?;

    IdOfProject::from_str(&id_text).map_err(|parse_error| {
        invalid_project_data(
            operation,
            format!(
                "invalid {entity_name} identifier '{id_text}': {parse_error}",
                entity_name = NAMES_OF_PROJECT.singular
            ),
        )
    })
}

fn map_sqlite_write_error(
    database_error: sqlx::Error,
    operation: RepositoryOperationOfProject,
) -> RepositoryErrorOfProject {
    if let Some(sqlite_error) = database_error.as_database_error() {
        let sqlite_error_message = sqlite_error.message();
        let unique_name_key_column = format!("{}.name_key", TABLE_OF_PROJECTS.as_str());
        let unique_id_column = format!("{}.id", TABLE_OF_PROJECTS.as_str());

        if sqlite_error_message.contains(&unique_name_key_column) {
            return RepositoryErrorOfProject::DuplicateName;
        }

        if sqlite_error_message.contains(&unique_id_column) {
            return RepositoryErrorOfProject::DuplicateId;
        }
    }

    map_sqlite_error(database_error, operation)
}

fn map_sqlite_error(
    database_error: sqlx::Error,
    operation: RepositoryOperationOfProject,
) -> RepositoryErrorOfProject {
    operation_failed(operation, database_error.to_string())
}

fn invalid_project_data(
    operation: RepositoryOperationOfProject,
    diagnostic: String,
) -> RepositoryErrorOfProject {
    operation_failed(
        operation,
        format!(
            "invalid persisted {entity_name} data: {diagnostic}",
            entity_name = NAMES_OF_PROJECT.singular
        ),
    )
}

fn operation_failed(
    operation: RepositoryOperationOfProject,
    diagnostic: String,
) -> RepositoryErrorOfProject {
    let sentence = diagnostic.trim_end_matches(['.', '!', '?']).to_owned() + ".";

    RepositoryErrorOfProject::OperationFailed {
        operation,
        message: sentence,
    }
}

#[cfg(test)]
mod tests {
    use std::str::FromStr;

    use tempfile::TempDir;

    use crate::features::projects::{
        application::ports::{RepositoryErrorOfProject, RepositoryOfProject},
        domain::{IdOfProject, NameOfProject, Project},
        infrastructure::sqlite::TABLE_OF_PROJECTS,
    };

    use crate::infrastructure::persistence::sqlite::connect_database;

    use super::SqliteRepositoryOfProject;

    fn valid_project(name: &str, description: &str) -> Project {
        Project::create(name, description).expect("test project should be valid")
    }

    async fn temporary_sqlite_repository() -> (TempDir, SqliteRepositoryOfProject) {
        let temporary_directory = tempfile::tempdir().expect("temporary directory");
        let database_path = temporary_directory
            .path()
            .join("nested")
            .join("volvelle.sqlite3");
        let connection_pool = connect_database(&database_path)
            .await
            .expect("SQLite database should be initialized");
        let sqlite_repository = SqliteRepositoryOfProject::from_pool(connection_pool);

        (temporary_directory, sqlite_repository)
    }

    #[tokio::test]
    async fn database_initialization_creates_parent_directories_and_runs_migrations() {
        let (_temporary_directory, sqlite_repository) = temporary_sqlite_repository().await;
        let table_name = TABLE_OF_PROJECTS.as_str();

        let table_exists: i64 = sqlx::query_scalar(
            "SELECT COUNT(*) FROM sqlite_master WHERE type = 'table' AND name = ?",
        )
        .bind(table_name)
        .fetch_one(&sqlite_repository.connection_pool)
        .await
        .expect("schema query should work");

        let name_index = format!("ux_{table_name}_name_key");
        let name_index_exists: i64 = sqlx::query_scalar(
            "SELECT COUNT(*) FROM sqlite_master WHERE type = 'index' AND name = ?",
        )
        .bind(name_index)
        .fetch_one(&sqlite_repository.connection_pool)
        .await
        .expect("schema query should work");

        const MIGRATION: &str = include_str!("../../../../../migrations/0001_create_projects.sql");
        assert!(MIGRATION.contains(&format!("CREATE TABLE {table_name} (")));
        assert!(MIGRATION.contains(&format!("ON {table_name} (name_key)")));

        assert_eq!(table_exists, 1);
        assert_eq!(name_index_exists, 1);
    }

    #[tokio::test]
    async fn inserts_and_retrieves_a_project_by_id_and_name() {
        let (_temporary_directory, sqlite_repository) = temporary_sqlite_repository().await;
        let stored_project = valid_project("Chess Research", "Opening ideas");

        sqlite_repository
            .insert(&stored_project)
            .await
            .expect("insert should work");

        let project_found_by_id = sqlite_repository
            .find_by_id(stored_project.id())
            .await
            .expect("lookup should work");
        let id_of_project_found_by_name = sqlite_repository
            .find_by_name(stored_project.name())
            .await
            .expect("name lookup should work");

        assert_eq!(project_found_by_id, Some(stored_project.clone()));
        assert_eq!(id_of_project_found_by_name, Some(*stored_project.id()));
    }

    #[tokio::test]
    async fn find_by_id_returns_none_for_a_missing_project() {
        let (_temporary_directory, sqlite_repository) = temporary_sqlite_repository().await;
        let id_of_missing_project = IdOfProject::new_v4();

        assert_eq!(
            sqlite_repository
                .find_by_id(&id_of_missing_project)
                .await
                .unwrap(),
            None
        );
    }

    #[tokio::test]
    async fn find_by_name_returns_none_for_a_missing_project() {
        let (_temporary_directory, sqlite_repository) = temporary_sqlite_repository().await;
        let name_of_missing_project = NameOfProject::try_new("Missing").expect("valid name");

        assert_eq!(
            sqlite_repository
                .find_by_name(&name_of_missing_project)
                .await
                .unwrap(),
            None
        );
    }

    #[tokio::test]
    async fn find_all_returns_projects_ordered_by_canonical_name_key() {
        let (_temporary_directory, sqlite_repository) = temporary_sqlite_repository().await;
        let zulu_project = valid_project("Zulu", "");
        let alpha_project = valid_project("Alpha", "");
        let middle_project = valid_project("Middle", "");

        sqlite_repository.insert(&zulu_project).await.unwrap();
        sqlite_repository.insert(&alpha_project).await.unwrap();
        sqlite_repository.insert(&middle_project).await.unwrap();

        let stored_projects = sqlite_repository.find_all().await.unwrap();

        assert_eq!(
            stored_projects,
            vec![alpha_project, middle_project, zulu_project]
        );
    }

    #[tokio::test]
    async fn unique_index_rejects_case_and_unicode_equivalent_names() {
        let (_temporary_directory, sqlite_repository) = temporary_sqlite_repository().await;
        let original_project = valid_project("Straße", "");
        let case_variant_project = valid_project("STRASSE", "");
        let canonical_variant_project = valid_project("Café", "");
        let decomposed_variant_project = valid_project("Cafe\u{301}", "");

        sqlite_repository.insert(&original_project).await.unwrap();
        sqlite_repository
            .insert(&canonical_variant_project)
            .await
            .unwrap();

        assert_eq!(
            sqlite_repository.insert(&case_variant_project).await,
            Err(RepositoryErrorOfProject::DuplicateName)
        );
        assert_eq!(
            sqlite_repository.insert(&decomposed_variant_project).await,
            Err(RepositoryErrorOfProject::DuplicateName)
        );
    }

    #[tokio::test]
    async fn primary_key_conflict_is_reported_as_duplicate_id() {
        let (_temporary_directory, sqlite_repository) = temporary_sqlite_repository().await;
        let original_project = valid_project("First", "");
        let duplicate_id_project = Project::reconstitute(*original_project.id(), "Second", "")
            .expect("second project should be valid");

        sqlite_repository.insert(&original_project).await.unwrap();

        assert_eq!(
            sqlite_repository.insert(&duplicate_id_project).await,
            Err(RepositoryErrorOfProject::DuplicateId)
        );
    }

    #[tokio::test]
    async fn update_changes_details_and_preserves_project_identity() {
        let (_temporary_directory, sqlite_repository) = temporary_sqlite_repository().await;
        let original_project = valid_project("Original", "Old description");
        sqlite_repository.insert(&original_project).await.unwrap();

        let mut updated_project = original_project.clone();
        updated_project
            .update("Updated", "New description")
            .expect("valid update");

        assert!(sqlite_repository.update(&updated_project).await.unwrap());
        assert_eq!(
            sqlite_repository
                .find_by_id(original_project.id())
                .await
                .unwrap(),
            Some(updated_project)
        );
    }

    #[tokio::test]
    async fn update_rejects_a_duplicate_name_without_changing_the_record() {
        let (_temporary_directory, sqlite_repository) = temporary_sqlite_repository().await;
        let first_project = valid_project("Chess", "first");
        let second_project = valid_project("Go", "second");

        sqlite_repository.insert(&first_project).await.unwrap();
        sqlite_repository.insert(&second_project).await.unwrap();

        let mut conflicting_project = second_project.clone();
        conflicting_project
            .update("CHESS", "changed")
            .expect("valid update");

        assert_eq!(
            sqlite_repository.update(&conflicting_project).await,
            Err(RepositoryErrorOfProject::DuplicateName)
        );
        assert_eq!(
            sqlite_repository
                .find_by_id(second_project.id())
                .await
                .unwrap(),
            Some(second_project)
        );
    }

    #[tokio::test]
    async fn update_allows_the_project_to_keep_its_own_canonical_name() {
        let (_temporary_directory, sqlite_repository) = temporary_sqlite_repository().await;
        let original_project = valid_project("Chess", "before");
        sqlite_repository.insert(&original_project).await.unwrap();

        let mut updated_project = original_project.clone();
        updated_project
            .update("CHESS", "after")
            .expect("valid update");

        assert!(sqlite_repository.update(&updated_project).await.unwrap());
        assert_eq!(
            sqlite_repository
                .find_by_id(original_project.id())
                .await
                .unwrap(),
            Some(updated_project)
        );
    }

    #[tokio::test]
    async fn update_returns_false_for_a_missing_project() {
        let (_temporary_directory, sqlite_repository) = temporary_sqlite_repository().await;
        let missing_project = valid_project("Missing", "");

        assert!(!sqlite_repository.update(&missing_project).await.unwrap());
    }

    #[tokio::test]
    async fn delete_removes_a_project_and_returns_false_when_repeated() {
        let (_temporary_directory, sqlite_repository) = temporary_sqlite_repository().await;
        let stored_project = valid_project("To delete", "");

        sqlite_repository.insert(&stored_project).await.unwrap();
        assert!(sqlite_repository.delete(stored_project.id()).await.unwrap());
        assert!(!sqlite_repository.delete(stored_project.id()).await.unwrap());
        assert_eq!(
            sqlite_repository
                .find_by_id(stored_project.id())
                .await
                .unwrap(),
            None
        );
    }

    #[tokio::test]
    async fn data_survives_closing_and_reopening_the_database() {
        let temporary_directory = tempfile::tempdir().expect("temporary directory");
        let database_path = temporary_directory.path().join("volvelle.sqlite3");
        let stored_project = valid_project("Persistent", "Saved locally");

        let connection_pool = connect_database(&database_path)
            .await
            .expect("first database connection");
        let sqlite_repository = SqliteRepositoryOfProject::from_pool(connection_pool);
        sqlite_repository
            .insert(&stored_project)
            .await
            .expect("insert");
        sqlite_repository.connection_pool.close().await;

        let connection_pool = connect_database(&database_path)
            .await
            .expect("reopened database connection");
        let reopened_repository = SqliteRepositoryOfProject::from_pool(connection_pool);

        assert_eq!(
            reopened_repository
                .find_by_id(stored_project.id())
                .await
                .unwrap(),
            Some(stored_project)
        );
    }

    #[tokio::test]
    async fn migrations_are_idempotently_applied_on_reopen() {
        let temporary_directory = tempfile::tempdir().expect("temporary directory");
        let database_path = temporary_directory.path().join("volvelle.sqlite3");

        let connection_pool = connect_database(&database_path)
            .await
            .expect("first database connection");
        let initial_repository = SqliteRepositoryOfProject::from_pool(connection_pool);
        initial_repository.connection_pool.close().await;

        let connection_pool = connect_database(&database_path)
            .await
            .expect("second database connection");
        let second_repository = SqliteRepositoryOfProject::from_pool(connection_pool);

        let applied_migration_count: i64 =
            sqlx::query_scalar("SELECT COUNT(*) FROM _sqlx_migrations WHERE success = 1")
                .fetch_one(&second_repository.connection_pool)
                .await
                .expect("migration table should exist");

        assert_eq!(applied_migration_count, 1);
    }

    #[tokio::test]
    async fn repository_can_be_constructed_from_an_existing_pool() {
        let (_temporary_directory, sqlite_repository) = temporary_sqlite_repository().await;
        let connection_pool = sqlite_repository.connection_pool.clone();
        let shared_pool_repository = SqliteRepositoryOfProject::from_pool(connection_pool);

        let stored_project = valid_project("Shared pool", "");
        shared_pool_repository
            .insert(&stored_project)
            .await
            .unwrap();

        assert_eq!(
            sqlite_repository
                .find_by_id(stored_project.id())
                .await
                .unwrap(),
            Some(stored_project)
        );
    }

    #[test]
    fn id_of_project_storage_uses_the_identifier_parser() {
        let id = IdOfProject::new_v4();
        let stored_id_text = id.to_string();
        let restored_id =
            IdOfProject::from_str(&stored_id_text).expect("stored project identifier should parse");

        assert_eq!(restored_id, id);
    }

    #[test]
    fn canonical_name_keys_are_non_empty_for_valid_names() {
        let name = NameOfProject::try_new("Volvelle").expect("valid name");
        assert!(!name.uniqueness_key().is_empty());
    }
}
