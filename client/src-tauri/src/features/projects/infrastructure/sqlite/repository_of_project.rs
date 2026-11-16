//! SQLite implementation of the Project repository port.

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

/// Project repository backed by SQLx and the shared SQLite pool.
#[derive(Clone)]
pub struct SqliteRepositoryOfProject {
    pool: SqlitePool,
}

impl SqliteRepositoryOfProject {
    /// Uses the application-managed pool; database setup remains outside this adapter.
    pub fn from_pool(pool: SqlitePool) -> Self {
        Self { pool }
    }
}

/// Quotes a validated identifier. Runtime values must still use `push_bind`;
/// SQL fragments passed to `push` remain source-code literals.
fn push_quoted_identifier(query: &mut QueryBuilder<Sqlite>, identifier: SqliteIdentifier) {
    query.push("\"");
    query.push(identifier.as_str());
    query.push("\"");
}

fn select_projects() -> QueryBuilder<Sqlite> {
    let mut query = QueryBuilder::<Sqlite>::new("SELECT id, name, name_key, description FROM ");
    push_quoted_identifier(&mut query, TABLE_OF_PROJECTS);
    query
}

#[async_trait::async_trait]
impl RepositoryOfProject for SqliteRepositoryOfProject {
    async fn insert(&self, project: &Project) -> Result<(), RepositoryErrorOfProject> {
        let mut query = QueryBuilder::<Sqlite>::new("INSERT INTO ");
        push_quoted_identifier(&mut query, TABLE_OF_PROJECTS);

        query
            .push(" (id, name, name_key, description) VALUES (")
            .push_bind(project.id().to_string())
            .push(", ")
            .push_bind(project.name().as_ref().to_owned())
            .push(", ")
            .push_bind(project.name().uniqueness_key())
            .push(", ")
            .push_bind(project.description().as_ref().to_owned())
            .push(")");

        query
            .build()
            .execute(&self.pool)
            .await
            .map_err(|error| map_write_error(error, RepositoryOperationOfProject::Insert))?;

        Ok(())
    }

    async fn find_by_id(
        &self,
        id: &IdOfProject,
    ) -> Result<Option<Project>, RepositoryErrorOfProject> {
        let mut query = select_projects();
        query.push(" WHERE id = ").push_bind(id.to_string());

        let row = query
            .build()
            .fetch_optional(&self.pool)
            .await
            .map_err(|error| map_error(error, RepositoryOperationOfProject::FindById))?;

        row.map(|row| decode_project(row, RepositoryOperationOfProject::FindById))
            .transpose()
    }

    async fn find_by_name(
        &self,
        name: &NameOfProject,
    ) -> Result<Option<IdOfProject>, RepositoryErrorOfProject> {
        let mut query = QueryBuilder::<Sqlite>::new("SELECT id FROM ");
        push_quoted_identifier(&mut query, TABLE_OF_PROJECTS);
        query
            .push(" WHERE name_key = ")
            .push_bind(name.uniqueness_key());

        let row = query
            .build()
            .fetch_optional(&self.pool)
            .await
            .map_err(|error| map_error(error, RepositoryOperationOfProject::FindByName))?;

        row.map(|row| decode_project_id(&row, RepositoryOperationOfProject::FindByName))
            .transpose()
    }

    async fn find_all(&self) -> Result<Vec<Project>, RepositoryErrorOfProject> {
        let mut query = select_projects();
        query.push(" ORDER BY name_key COLLATE BINARY ASC, id ASC");

        let rows = query
            .build()
            .fetch_all(&self.pool)
            .await
            .map_err(|error| map_error(error, RepositoryOperationOfProject::FindAll))?;

        rows.into_iter()
            .map(|row| decode_project(row, RepositoryOperationOfProject::FindAll))
            .collect()
    }

    async fn update(&self, project: &Project) -> Result<bool, RepositoryErrorOfProject> {
        let mut query = QueryBuilder::<Sqlite>::new("UPDATE ");
        push_quoted_identifier(&mut query, TABLE_OF_PROJECTS);

        query
            .push(" SET name = ")
            .push_bind(project.name().as_ref().to_owned())
            .push(", name_key = ")
            .push_bind(project.name().uniqueness_key())
            .push(", description = ")
            .push_bind(project.description().as_ref().to_owned())
            .push(" WHERE id = ")
            .push_bind(project.id().to_string());

        let result = query
            .build()
            .execute(&self.pool)
            .await
            .map_err(|error| map_write_error(error, RepositoryOperationOfProject::Update))?;

        Ok(result.rows_affected() > 0)
    }

    async fn delete(&self, id: &IdOfProject) -> Result<bool, RepositoryErrorOfProject> {
        let mut query = QueryBuilder::<Sqlite>::new("DELETE FROM ");
        push_quoted_identifier(&mut query, TABLE_OF_PROJECTS);
        query.push(" WHERE id = ").push_bind(id.to_string());

        let result = query
            .build()
            .execute(&self.pool)
            .await
            .map_err(|error| map_error(error, RepositoryOperationOfProject::Delete))?;

        Ok(result.rows_affected() > 0)
    }
}

fn decode_project(
    row: SqliteRow,
    operation: RepositoryOperationOfProject,
) -> Result<Project, RepositoryErrorOfProject> {
    let id = decode_project_id(&row, operation)?;
    let name: String = row
        .try_get("name")
        .map_err(|error| map_error(error, operation))?;
    let name_key: String = row
        .try_get("name_key")
        .map_err(|error| map_error(error, operation))?;
    let description: String = row
        .try_get("description")
        .map_err(|error| map_error(error, operation))?;

    let project = Project::reconstitute(id, name, description).map_err(|error| {
        invalid_persisted_data(
            operation,
            format!(
                "stored {entity_name} violates domain rules: {error}",
                entity_name = NAMES_OF_PROJECT.singular
            ),
        )
    })?;

    if project.name().uniqueness_key() != name_key {
        return Err(invalid_persisted_data(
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

    Ok(project)
}

fn decode_project_id(
    row: &SqliteRow,
    operation: RepositoryOperationOfProject,
) -> Result<IdOfProject, RepositoryErrorOfProject> {
    let value: String = row
        .try_get("id")
        .map_err(|error| map_error(error, operation))?;

    IdOfProject::from_str(&value).map_err(|error| {
        invalid_persisted_data(
            operation,
            format!(
                "invalid {entity_name} identifier '{value}': {error}",
                entity_name = NAMES_OF_PROJECT.singular
            ),
        )
    })
}

fn map_write_error(
    error: sqlx::Error,
    operation: RepositoryOperationOfProject,
) -> RepositoryErrorOfProject {
    if let Some(database_error) = error.as_database_error() {
        let message = database_error.message();

        // SQLx exposes SQLite constraint details through the database error
        // message, so map the two unique columns defined by the migration.
        let name_key_column = format!("{}.name_key", TABLE_OF_PROJECTS.as_str());
        let id_column = format!("{}.id", TABLE_OF_PROJECTS.as_str());

        if message.contains(&name_key_column) {
            return RepositoryErrorOfProject::DuplicateName;
        }

        if message.contains(&id_column) {
            return RepositoryErrorOfProject::DuplicateId;
        }
    }

    map_error(error, operation)
}

fn map_error(
    error: sqlx::Error,
    operation: RepositoryOperationOfProject,
) -> RepositoryErrorOfProject {
    operation_failed(operation, error.to_string())
}

fn invalid_persisted_data(
    operation: RepositoryOperationOfProject,
    message: String,
) -> RepositoryErrorOfProject {
    operation_failed(
        operation,
        format!(
            "invalid persisted {entity_name} data: {message}",
            entity_name = NAMES_OF_PROJECT.singular
        ),
    )
}

fn operation_failed(
    operation: RepositoryOperationOfProject,
    message: String,
) -> RepositoryErrorOfProject {
    let message = message.trim_end_matches(['.', '!', '?']).to_owned() + ".";

    RepositoryErrorOfProject::OperationFailed { operation, message }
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

    fn project(name: &str, description: &str) -> Project {
        Project::create(name, description).expect("test Project should be valid")
    }

    async fn repository() -> (TempDir, SqliteRepositoryOfProject) {
        let directory = tempfile::tempdir().expect("temporary directory");
        let database_path = directory.path().join("nested").join("volvelle.sqlite3");
        let pool = connect_database(&database_path)
            .await
            .expect("SQLite database should be initialized");
        let repository = SqliteRepositoryOfProject::from_pool(pool);

        (directory, repository)
    }

    #[tokio::test]
    async fn database_initialization_creates_parent_directories_and_runs_migrations() {
        let (_directory, repository) = repository().await;
        let table_name = TABLE_OF_PROJECTS.as_str();

        let table_exists: i64 = sqlx::query_scalar(
            "SELECT COUNT(*) FROM sqlite_master WHERE type = 'table' AND name = ?",
        )
        .bind(table_name)
        .fetch_one(&repository.pool)
        .await
        .expect("schema query should work");

        let index_name = format!("ux_{table_name}_name_key");
        let index_exists: i64 = sqlx::query_scalar(
            "SELECT COUNT(*) FROM sqlite_master WHERE type = 'index' AND name = ?",
        )
        .bind(index_name)
        .fetch_one(&repository.pool)
        .await
        .expect("schema query should work");

        const PROJECT_MIGRATION: &str =
            include_str!("../../../../../migrations/0001_create_projects.sql");
        assert!(PROJECT_MIGRATION.contains(&format!("CREATE TABLE {table_name} (")));
        assert!(PROJECT_MIGRATION.contains(&format!("ON {table_name} (name_key)")));

        assert_eq!(table_exists, 1);
        assert_eq!(index_exists, 1);
    }

    #[tokio::test]
    async fn inserts_and_retrieves_a_project_by_id_and_name() {
        let (_directory, repository) = repository().await;
        let created = project("Chess Research", "Opening ideas");

        repository
            .insert(&created)
            .await
            .expect("insert should work");

        let by_id = repository
            .find_by_id(created.id())
            .await
            .expect("lookup should work");
        let by_name = repository
            .find_by_name(created.name())
            .await
            .expect("name lookup should work");

        assert_eq!(by_id, Some(created.clone()));
        assert_eq!(by_name, Some(*created.id()));
    }

    #[tokio::test]
    async fn find_by_id_returns_none_for_a_missing_project() {
        let (_directory, repository) = repository().await;
        let missing_id = IdOfProject::new_v4();

        assert_eq!(repository.find_by_id(&missing_id).await.unwrap(), None);
    }

    #[tokio::test]
    async fn find_by_name_returns_none_for_a_missing_project() {
        let (_directory, repository) = repository().await;
        let missing_name = NameOfProject::try_new("Missing").expect("valid name");

        assert_eq!(
            repository.find_by_name(&missing_name).await.unwrap(),
            None
        );
    }

    #[tokio::test]
    async fn find_all_returns_projects_ordered_by_canonical_name_key() {
        let (_directory, repository) = repository().await;
        let zulu = project("Zulu", "");
        let alpha = project("Alpha", "");
        let middle = project("Middle", "");

        repository.insert(&zulu).await.unwrap();
        repository.insert(&alpha).await.unwrap();
        repository.insert(&middle).await.unwrap();

        let projects = repository.find_all().await.unwrap();

        assert_eq!(projects, vec![alpha, middle, zulu]);
    }

    #[tokio::test]
    async fn unique_index_rejects_case_and_unicode_equivalent_names() {
        let (_directory, repository) = repository().await;
        let original = project("Straße", "");
        let case_variant = project("STRASSE", "");
        let canonical_variant = project("Café", "");
        let decomposed_variant = project("Cafe\u{301}", "");

        repository.insert(&original).await.unwrap();
        repository.insert(&canonical_variant).await.unwrap();

        assert_eq!(
            repository.insert(&case_variant).await,
            Err(RepositoryErrorOfProject::DuplicateName)
        );
        assert_eq!(
            repository.insert(&decomposed_variant).await,
            Err(RepositoryErrorOfProject::DuplicateName)
        );
    }

    #[tokio::test]
    async fn primary_key_conflict_is_reported_as_duplicate_id() {
        let (_directory, repository) = repository().await;
        let original = project("First", "");
        let duplicate_id = Project::reconstitute(*original.id(), "Second", "")
            .expect("second Project should be valid");

        repository.insert(&original).await.unwrap();

        assert_eq!(
            repository.insert(&duplicate_id).await,
            Err(RepositoryErrorOfProject::DuplicateId)
        );
    }

    #[tokio::test]
    async fn update_changes_details_and_preserves_project_identity() {
        let (_directory, repository) = repository().await;
        let original = project("Original", "Old description");
        repository.insert(&original).await.unwrap();

        let mut updated = original.clone();
        updated
            .update("Updated", "New description")
            .expect("valid update");

        assert!(repository.update(&updated).await.unwrap());
        assert_eq!(
            repository.find_by_id(original.id()).await.unwrap(),
            Some(updated)
        );
    }

    #[tokio::test]
    async fn update_rejects_a_duplicate_name_without_changing_the_record() {
        let (_directory, repository) = repository().await;
        let first = project("Chess", "first");
        let second = project("Go", "second");

        repository.insert(&first).await.unwrap();
        repository.insert(&second).await.unwrap();

        let mut conflicting = second.clone();
        conflicting
            .update("CHESS", "changed")
            .expect("valid update");

        assert_eq!(
            repository.update(&conflicting).await,
            Err(RepositoryErrorOfProject::DuplicateName)
        );
        assert_eq!(
            repository.find_by_id(second.id()).await.unwrap(),
            Some(second)
        );
    }

    #[tokio::test]
    async fn update_allows_the_project_to_keep_its_own_canonical_name() {
        let (_directory, repository) = repository().await;
        let original = project("Chess", "before");
        repository.insert(&original).await.unwrap();

        let mut updated = original.clone();
        updated.update("CHESS", "after").expect("valid update");

        assert!(repository.update(&updated).await.unwrap());
        assert_eq!(
            repository.find_by_id(original.id()).await.unwrap(),
            Some(updated)
        );
    }

    #[tokio::test]
    async fn update_returns_false_for_a_missing_project() {
        let (_directory, repository) = repository().await;
        let missing = project("Missing", "");

        assert!(!repository.update(&missing).await.unwrap());
    }

    #[tokio::test]
    async fn delete_removes_a_project_and_returns_false_when_repeated() {
        let (_directory, repository) = repository().await;
        let created = project("To delete", "");

        repository.insert(&created).await.unwrap();
        assert!(repository.delete(created.id()).await.unwrap());
        assert!(!repository.delete(created.id()).await.unwrap());
        assert_eq!(repository.find_by_id(created.id()).await.unwrap(), None);
    }

    #[tokio::test]
    async fn data_survives_closing_and_reopening_the_database() {
        let directory = tempfile::tempdir().expect("temporary directory");
        let database_path = directory.path().join("volvelle.sqlite3");
        let created = project("Persistent", "Saved locally");

        let pool = connect_database(&database_path)
            .await
            .expect("first connection");
        let repository = SqliteRepositoryOfProject::from_pool(pool);
        repository.insert(&created).await.expect("insert");
        repository.pool.close().await;

        let pool = connect_database(&database_path)
            .await
            .expect("reopened connection");
        let reopened = SqliteRepositoryOfProject::from_pool(pool);

        assert_eq!(
            reopened.find_by_id(created.id()).await.unwrap(),
            Some(created)
        );
    }

    #[tokio::test]
    async fn migrations_are_idempotently_applied_on_reopen() {
        let directory = tempfile::tempdir().expect("temporary directory");
        let database_path = directory.path().join("volvelle.sqlite3");

        let pool = connect_database(&database_path)
            .await
            .expect("first connection");
        let first = SqliteRepositoryOfProject::from_pool(pool);
        first.pool.close().await;

        let pool = connect_database(&database_path)
            .await
            .expect("second connection");
        let second = SqliteRepositoryOfProject::from_pool(pool);

        let migration_count: i64 =
            sqlx::query_scalar("SELECT COUNT(*) FROM _sqlx_migrations WHERE success = 1")
                .fetch_one(&second.pool)
                .await
                .expect("migration table should exist");

        assert_eq!(migration_count, 1);
    }

    #[tokio::test]
    async fn repository_can_be_constructed_from_an_existing_pool() {
        let (_directory, repository) = repository().await;
        let pool = repository.pool.clone();
        let other = SqliteRepositoryOfProject::from_pool(pool);

        let created = project("Shared pool", "");
        other.insert(&created).await.unwrap();

        assert_eq!(
            repository.find_by_id(created.id()).await.unwrap(),
            Some(created)
        );
    }

    #[test]
    fn id_of_project_storage_uses_the_identifier_parser() {
        let id = IdOfProject::new_v4();
        let stored = id.to_string();
        let restored = IdOfProject::from_str(&stored).expect("stored UUID should parse");

        assert_eq!(restored, id);
    }

    #[test]
    fn canonical_name_keys_are_non_empty_for_valid_names() {
        let name = NameOfProject::try_new("Volvelle").expect("valid name");
        assert!(!name.uniqueness_key().is_empty());
    }
}
