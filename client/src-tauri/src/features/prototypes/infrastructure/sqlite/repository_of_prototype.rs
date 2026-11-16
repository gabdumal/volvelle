use std::str::FromStr;

use sqlx::{QueryBuilder, Row, Sqlite, SqlitePool, sqlite::SqliteRow};

use crate::{
    features::{
        projects::domain::{IdOfProject, NAMES_OF_PROJECT},
        prototypes::{
            application::ports::{
                RepositoryErrorOfPrototype, RepositoryOfPrototype, RepositoryOperationOfPrototype,
            },
            domain::{IdOfPrototype, NAMES_OF_PROTOTYPE, NameOfPrototype, Prototype},
            infrastructure::sqlite::TABLE_OF_PROTOTYPES,
        },
    },
    infrastructure::persistence::sqlite::{append_quoted_identifier, operation_failure_message},
};

#[derive(Clone)]
pub struct SqliteRepositoryOfPrototype {
    connection_pool: SqlitePool,
}

impl SqliteRepositoryOfPrototype {
    pub fn from_pool(connection_pool: SqlitePool) -> Self {
        Self { connection_pool }
    }
}

fn build_select_prototypes_query_builder() -> QueryBuilder<Sqlite> {
    let mut query_builder = QueryBuilder::<Sqlite>::new(
        "SELECT id, id_of_project, name, name_key, description, ludeme FROM ",
    );
    append_quoted_identifier(&mut query_builder, TABLE_OF_PROTOTYPES);
    query_builder
}

#[async_trait::async_trait]
impl RepositoryOfPrototype for SqliteRepositoryOfPrototype {
    async fn insert(&self, prototype: &Prototype) -> Result<(), RepositoryErrorOfPrototype> {
        let mut query_builder = QueryBuilder::<Sqlite>::new("INSERT INTO ");
        append_quoted_identifier(&mut query_builder, TABLE_OF_PROTOTYPES);

        query_builder
            .push(" (id, id_of_project, name, name_key, description, ludeme) VALUES (")
            .push_bind(prototype.id().to_string())
            .push(", ")
            .push_bind(prototype.id_of_project().to_string())
            .push(", ")
            .push_bind(prototype.name().as_ref().to_owned())
            .push(", ")
            .push_bind(prototype.name().uniqueness_key())
            .push(", ")
            .push_bind(prototype.description().as_ref().to_owned())
            .push(", ")
            .push_bind(prototype.ludeme().as_ref().to_owned())
            .push(")");

        query_builder
            .build()
            .execute(&self.connection_pool)
            .await
            .map_err(|database_error| {
                map_sqlite_write_error(
                    database_error,
                    RepositoryOperationOfPrototype::Insert,
                    Some(*prototype.id_of_project()),
                )
            })?;

        Ok(())
    }

    async fn find_by_id(
        &self,
        id_of_prototype: &IdOfPrototype,
    ) -> Result<Option<Prototype>, RepositoryErrorOfPrototype> {
        let mut query_builder = build_select_prototypes_query_builder();
        query_builder
            .push(" WHERE id = ")
            .push_bind(id_of_prototype.to_string());

        let row = query_builder
            .build()
            .fetch_optional(&self.connection_pool)
            .await
            .map_err(|database_error| {
                map_sqlite_error(database_error, RepositoryOperationOfPrototype::FindById)
            })?;

        row.map(|row| decode_prototype(row, RepositoryOperationOfPrototype::FindById))
            .transpose()
    }

    async fn find_by_name_in_project(
        &self,
        id_of_project: &IdOfProject,
        prototype_name: &NameOfPrototype,
    ) -> Result<Option<IdOfPrototype>, RepositoryErrorOfPrototype> {
        let mut query_builder = QueryBuilder::<Sqlite>::new("SELECT id FROM ");
        append_quoted_identifier(&mut query_builder, TABLE_OF_PROTOTYPES);
        query_builder
            .push(" WHERE id_of_project = ")
            .push_bind(id_of_project.to_string())
            .push(" AND name_key = ")
            .push_bind(prototype_name.uniqueness_key());

        let row = query_builder
            .build()
            .fetch_optional(&self.connection_pool)
            .await
            .map_err(|database_error| {
                map_sqlite_error(
                    database_error,
                    RepositoryOperationOfPrototype::FindByNameInParent,
                )
            })?;

        row.map(|row| {
            decode_id_of_prototype(&row, RepositoryOperationOfPrototype::FindByNameInParent)
        })
        .transpose()
    }

    async fn find_all_in_project(
        &self,
        id_of_project: &IdOfProject,
    ) -> Result<Vec<Prototype>, RepositoryErrorOfPrototype> {
        let mut query_builder = build_select_prototypes_query_builder();
        query_builder
            .push(" WHERE id_of_project = ")
            .push_bind(id_of_project.to_string())
            .push(" ORDER BY name_key COLLATE BINARY ASC, id ASC");

        let rows = query_builder
            .build()
            .fetch_all(&self.connection_pool)
            .await
            .map_err(|database_error| {
                map_sqlite_error(
                    database_error,
                    RepositoryOperationOfPrototype::FindAllInParent,
                )
            })?;

        rows.into_iter()
            .map(|row| decode_prototype(row, RepositoryOperationOfPrototype::FindAllInParent))
            .collect()
    }

    async fn update(&self, prototype: &Prototype) -> Result<bool, RepositoryErrorOfPrototype> {
        let mut query_builder = QueryBuilder::<Sqlite>::new("UPDATE ");
        append_quoted_identifier(&mut query_builder, TABLE_OF_PROTOTYPES);

        query_builder
            .push(" SET name = ")
            .push_bind(prototype.name().as_ref().to_owned())
            .push(", name_key = ")
            .push_bind(prototype.name().uniqueness_key())
            .push(", description = ")
            .push_bind(prototype.description().as_ref().to_owned())
            .push(" WHERE id = ")
            .push_bind(prototype.id().to_string());

        let database_write_result = query_builder
            .build()
            .execute(&self.connection_pool)
            .await
            .map_err(|database_error| {
                map_sqlite_write_error(database_error, RepositoryOperationOfPrototype::Update, None)
            })?;

        Ok(database_write_result.rows_affected() > 0)
    }

    async fn delete(
        &self,
        id_of_prototype: &IdOfPrototype,
    ) -> Result<bool, RepositoryErrorOfPrototype> {
        let mut query_builder = QueryBuilder::<Sqlite>::new("DELETE FROM ");
        append_quoted_identifier(&mut query_builder, TABLE_OF_PROTOTYPES);
        query_builder
            .push(" WHERE id = ")
            .push_bind(id_of_prototype.to_string());

        let database_write_result = query_builder
            .build()
            .execute(&self.connection_pool)
            .await
            .map_err(|database_error| {
                map_sqlite_error(database_error, RepositoryOperationOfPrototype::Delete)
            })?;

        Ok(database_write_result.rows_affected() > 0)
    }
}

fn decode_prototype(
    row: SqliteRow,
    operation: RepositoryOperationOfPrototype,
) -> Result<Prototype, RepositoryErrorOfPrototype> {
    let id_of_prototype = decode_id_of_prototype(&row, operation)?;
    let id_of_project = decode_id_of_project(&row, operation)?;
    let name: String = row
        .try_get("name")
        .map_err(|database_error| map_sqlite_error(database_error, operation))?;
    let stored_name_key: String = row
        .try_get("name_key")
        .map_err(|database_error| map_sqlite_error(database_error, operation))?;
    let description: String = row
        .try_get("description")
        .map_err(|database_error| map_sqlite_error(database_error, operation))?;
    let ludeme_source: String = row
        .try_get("ludeme")
        .map_err(|database_error| map_sqlite_error(database_error, operation))?;

    let reconstituted_prototype = Prototype::reconstitute(
        id_of_prototype,
        id_of_project,
        name,
        description,
        ludeme_source,
    )
    .map_err(|domain_error| {
        invalid_prototype_data(
            operation,
            format!(
                "stored {entity_name} violates domain rules: {domain_error}",
                entity_name = NAMES_OF_PROTOTYPE.singular
            ),
        )
    })?;

    if reconstituted_prototype.name().uniqueness_key() != stored_name_key {
        return Err(invalid_prototype_data(
            operation,
            format!(
                "stored name_key does not match the canonical key derived from the {entity_name} name",
                entity_name = NAMES_OF_PROTOTYPE.singular
            ),
        ));
    }

    Ok(reconstituted_prototype)
}

fn decode_id_of_prototype(
    row: &SqliteRow,
    operation: RepositoryOperationOfPrototype,
) -> Result<IdOfPrototype, RepositoryErrorOfPrototype> {
    let id_text: String = row
        .try_get("id")
        .map_err(|database_error| map_sqlite_error(database_error, operation))?;

    IdOfPrototype::from_str(&id_text).map_err(|parse_error| {
        invalid_prototype_data(
            operation,
            format!(
                "invalid {entity_name} identifier '{id_text}': {parse_error}",
                entity_name = NAMES_OF_PROTOTYPE.singular
            ),
        )
    })
}

fn decode_id_of_project(
    row: &SqliteRow,
    operation: RepositoryOperationOfPrototype,
) -> Result<IdOfProject, RepositoryErrorOfPrototype> {
    let id_text: String = row
        .try_get("id_of_project")
        .map_err(|database_error| map_sqlite_error(database_error, operation))?;

    IdOfProject::from_str(&id_text).map_err(|parse_error| {
        invalid_prototype_data(
            operation,
            format!(
                "invalid parent {entity_name} identifier '{id_text}': {parse_error}",
                entity_name = NAMES_OF_PROJECT.singular
            ),
        )
    })
}

fn map_sqlite_write_error(
    database_error: sqlx::Error,
    operation: RepositoryOperationOfPrototype,
    id_of_project: Option<IdOfProject>,
) -> RepositoryErrorOfPrototype {
    if let Some(sqlite_error) = database_error.as_database_error() {
        let sqlite_error_message = sqlite_error.message();
        let table_name = TABLE_OF_PROTOTYPES.as_str();
        let unique_name_columns = format!("{table_name}.id_of_project, {table_name}.name_key");
        let unique_id_column = format!("{table_name}.id");

        if sqlite_error_message.contains(&unique_name_columns) {
            return RepositoryErrorOfPrototype::DuplicateName;
        }

        if sqlite_error_message.contains(&unique_id_column) {
            return RepositoryErrorOfPrototype::DuplicateId;
        }

        if sqlite_error_message.contains("FOREIGN KEY constraint failed")
            && let Some(id_of_project) = id_of_project
        {
            return RepositoryErrorOfPrototype::ProjectNotFound(id_of_project);
        }
    }

    map_sqlite_error(database_error, operation)
}

fn map_sqlite_error(
    database_error: sqlx::Error,
    operation: RepositoryOperationOfPrototype,
) -> RepositoryErrorOfPrototype {
    operation_failed(operation, database_error.to_string())
}

fn invalid_prototype_data(
    operation: RepositoryOperationOfPrototype,
    diagnostic: String,
) -> RepositoryErrorOfPrototype {
    operation_failed(
        operation,
        format!(
            "invalid persisted {entity_name} data: {diagnostic}",
            entity_name = NAMES_OF_PROTOTYPE.singular
        ),
    )
}

fn operation_failed(
    operation: RepositoryOperationOfPrototype,
    diagnostic: String,
) -> RepositoryErrorOfPrototype {
    RepositoryErrorOfPrototype::OperationFailed {
        operation,
        message: operation_failure_message(diagnostic),
    }
}

#[cfg(test)]
mod tests {
    use sqlx::Row;

    use crate::{
        features::{
            projects::{
                application::ports::RepositoryOfProject,
                domain::{IdOfProject, Project},
                infrastructure::SqliteRepositoryOfProject,
            },
            prototypes::{
                application::ports::{RepositoryErrorOfPrototype, RepositoryOfPrototype},
                domain::{IdOfPrototype, NameOfPrototype, Prototype},
                infrastructure::sqlite::TABLE_OF_PROTOTYPES,
            },
        },
        infrastructure::persistence::sqlite::{connect_database, temporary_sqlite_database},
    };

    use super::SqliteRepositoryOfPrototype;

    fn valid_project(name: &str) -> Project {
        Project::create(name, "").expect("test project should be valid")
    }

    fn valid_prototype(
        id_of_project: IdOfProject,
        name: &str,
        description: &str,
        ludeme_source: &str,
    ) -> Prototype {
        Prototype::create(id_of_project, name, description, ludeme_source)
            .expect("test Prototype should be valid")
    }

    async fn temporary_sqlite_repositories() -> (
        tempfile::TempDir,
        SqliteRepositoryOfPrototype,
        SqliteRepositoryOfProject,
    ) {
        let (temporary_directory, connection_pool) = temporary_sqlite_database().await;
        let repository_of_prototype =
            SqliteRepositoryOfPrototype::from_pool(connection_pool.clone());
        let repository_of_project = SqliteRepositoryOfProject::from_pool(connection_pool);

        (
            temporary_directory,
            repository_of_prototype,
            repository_of_project,
        )
    }

    async fn insert_parent_project(
        repository_of_project: &SqliteRepositoryOfProject,
        project: &Project,
    ) {
        repository_of_project
            .insert(project)
            .await
            .expect("parent Project should be inserted");
    }

    #[tokio::test]
    async fn migration_creates_prototype_table_unique_index_and_cascade_foreign_key() {
        let (_temporary_directory, repository_of_prototype, _) =
            temporary_sqlite_repositories().await;
        let table_name = TABLE_OF_PROTOTYPES.as_str();

        let table_exists: i64 = sqlx::query_scalar(
            "SELECT COUNT(*) FROM sqlite_master WHERE type = 'table' AND name = ?",
        )
        .bind(table_name)
        .fetch_one(&repository_of_prototype.connection_pool)
        .await
        .expect("schema query should work");

        let indexes = sqlx::query("PRAGMA index_list(prototypes)")
            .fetch_all(&repository_of_prototype.connection_pool)
            .await
            .expect("index query should work");
        let unique_index = indexes
            .iter()
            .find(|index| index.get::<String, _>("name") == "ux_prototypes_id_of_project_name_key")
            .expect("Prototype name index should exist");
        let indexed_columns =
            sqlx::query("PRAGMA index_info(ux_prototypes_id_of_project_name_key)")
                .fetch_all(&repository_of_prototype.connection_pool)
                .await
                .expect("indexed column query should work")
                .into_iter()
                .map(|column| column.get::<String, _>("name"))
                .collect::<Vec<_>>();

        let foreign_key = sqlx::query("PRAGMA foreign_key_list(prototypes)")
            .fetch_all(&repository_of_prototype.connection_pool)
            .await
            .expect("foreign key query should work");

        assert_eq!(table_exists, 1);
        assert_eq!(unique_index.get::<i64, _>("unique"), 1);
        assert_eq!(indexed_columns, vec!["id_of_project", "name_key"]);
        assert_eq!(foreign_key.len(), 1);
        assert_eq!(foreign_key[0].get::<String, _>("table"), "projects");
        assert_eq!(foreign_key[0].get::<String, _>("from"), "id_of_project");
        assert_eq!(foreign_key[0].get::<String, _>("to"), "id");
        assert_eq!(foreign_key[0].get::<String, _>("on_delete"), "CASCADE");
    }

    #[tokio::test]
    async fn inserts_and_retrieves_all_prototype_fields_exactly() {
        let (_temporary_directory, repository_of_prototype, repository_of_project) =
            temporary_sqlite_repositories().await;
        let parent_project = valid_project("Chess Research");
        let stored_prototype = valid_prototype(
            *parent_project.id(),
            "Chess Engine",
            "Opening ideas",
            "  (game \"Chess\")\n\t",
        );
        insert_parent_project(&repository_of_project, &parent_project).await;

        repository_of_prototype
            .insert(&stored_prototype)
            .await
            .expect("Prototype should be inserted");

        assert_eq!(
            repository_of_prototype
                .find_by_id(stored_prototype.id())
                .await
                .expect("lookup should work"),
            Some(stored_prototype)
        );
    }

    #[tokio::test]
    async fn find_by_id_returns_none_for_a_missing_prototype() {
        let (_temporary_directory, repository_of_prototype, _) =
            temporary_sqlite_repositories().await;

        assert_eq!(
            repository_of_prototype
                .find_by_id(&IdOfPrototype::new_v4())
                .await
                .expect("lookup should work"),
            None
        );
    }

    #[tokio::test]
    async fn find_by_name_is_canonical_and_scoped_to_its_project() {
        let (_temporary_directory, repository_of_prototype, repository_of_project) =
            temporary_sqlite_repositories().await;
        let first_project = valid_project("First Project");
        let second_project = valid_project("Second Project");
        let first_prototype = valid_prototype(*first_project.id(), "Straße", "", "first");
        let second_prototype = valid_prototype(*second_project.id(), "STRASSE", "", "second");
        insert_parent_project(&repository_of_project, &first_project).await;
        insert_parent_project(&repository_of_project, &second_project).await;
        repository_of_prototype
            .insert(&first_prototype)
            .await
            .unwrap();
        repository_of_prototype
            .insert(&second_prototype)
            .await
            .unwrap();

        let canonical_name =
            NameOfPrototype::try_new("strasse").expect("canonical name should be valid");

        assert_eq!(
            repository_of_prototype
                .find_by_name_in_project(first_project.id(), &canonical_name)
                .await
                .unwrap(),
            Some(*first_prototype.id())
        );
        assert_eq!(
            repository_of_prototype
                .find_by_name_in_project(second_project.id(), &canonical_name)
                .await
                .unwrap(),
            Some(*second_prototype.id())
        );
        assert_eq!(
            repository_of_prototype
                .find_by_name_in_project(&IdOfProject::new_v4(), &canonical_name)
                .await
                .unwrap(),
            None
        );
    }

    #[tokio::test]
    async fn find_all_returns_only_parent_prototypes_in_canonical_order() {
        let (_temporary_directory, repository_of_prototype, repository_of_project) =
            temporary_sqlite_repositories().await;
        let first_project = valid_project("First Project");
        let second_project = valid_project("Second Project");
        let zulu_prototype = valid_prototype(*first_project.id(), "Zulu", "", "zulu");
        let alpha_prototype = valid_prototype(*first_project.id(), "Alpha", "", "alpha");
        let other_prototype = valid_prototype(*second_project.id(), "Middle", "", "other");
        insert_parent_project(&repository_of_project, &first_project).await;
        insert_parent_project(&repository_of_project, &second_project).await;

        repository_of_prototype
            .insert(&zulu_prototype)
            .await
            .unwrap();
        repository_of_prototype
            .insert(&alpha_prototype)
            .await
            .unwrap();
        repository_of_prototype
            .insert(&other_prototype)
            .await
            .unwrap();

        assert_eq!(
            repository_of_prototype
                .find_all_in_project(first_project.id())
                .await
                .unwrap(),
            vec![alpha_prototype, zulu_prototype]
        );
        assert_eq!(
            repository_of_prototype
                .find_all_in_project(second_project.id())
                .await
                .unwrap(),
            vec![other_prototype]
        );
    }

    #[tokio::test]
    async fn unique_index_rejects_case_and_unicode_equivalent_names_in_one_project() {
        let (_temporary_directory, repository_of_prototype, repository_of_project) =
            temporary_sqlite_repositories().await;
        let parent_project = valid_project("Chess Research");
        let original_prototype = valid_prototype(*parent_project.id(), "Straße", "", "source");
        let case_variant = valid_prototype(*parent_project.id(), "STRASSE", "", "source");
        let canonical_original = valid_prototype(*parent_project.id(), "Café", "", "source");
        let canonical_variant = valid_prototype(*parent_project.id(), "Cafe\u{301}", "", "source");
        insert_parent_project(&repository_of_project, &parent_project).await;

        repository_of_prototype
            .insert(&original_prototype)
            .await
            .unwrap();
        repository_of_prototype
            .insert(&canonical_original)
            .await
            .unwrap();

        assert_eq!(
            repository_of_prototype.insert(&case_variant).await,
            Err(RepositoryErrorOfPrototype::DuplicateName)
        );
        assert_eq!(
            repository_of_prototype.insert(&canonical_variant).await,
            Err(RepositoryErrorOfPrototype::DuplicateName)
        );
    }

    #[tokio::test]
    async fn primary_key_conflict_is_reported_as_duplicate_id() {
        let (_temporary_directory, repository_of_prototype, repository_of_project) =
            temporary_sqlite_repositories().await;
        let parent_project = valid_project("Chess Research");
        let original_prototype = valid_prototype(*parent_project.id(), "First", "", "source");
        let duplicate_id_prototype = Prototype::reconstitute(
            *original_prototype.id(),
            *parent_project.id(),
            "Second",
            "",
            "other source",
        )
        .expect("second Prototype should be valid");
        insert_parent_project(&repository_of_project, &parent_project).await;
        repository_of_prototype
            .insert(&original_prototype)
            .await
            .unwrap();

        assert_eq!(
            repository_of_prototype
                .insert(&duplicate_id_prototype)
                .await,
            Err(RepositoryErrorOfPrototype::DuplicateId)
        );
    }

    #[tokio::test]
    async fn insert_reports_a_missing_parent_project() {
        let (_temporary_directory, repository_of_prototype, _) =
            temporary_sqlite_repositories().await;
        let id_of_missing_project = IdOfProject::new_v4();
        let prototype = valid_prototype(id_of_missing_project, "Orphan", "", "source");

        assert_eq!(
            repository_of_prototype.insert(&prototype).await,
            Err(RepositoryErrorOfPrototype::ProjectNotFound(
                id_of_missing_project
            ))
        );
    }

    #[tokio::test]
    async fn update_changes_name_and_description_without_changing_parent_or_ludeme() {
        let (_temporary_directory, repository_of_prototype, repository_of_project) =
            temporary_sqlite_repositories().await;
        let parent_project = valid_project("Chess Research");
        let original_prototype = valid_prototype(
            *parent_project.id(),
            "Original",
            "Old description",
            "immutable source",
        );
        insert_parent_project(&repository_of_project, &parent_project).await;
        repository_of_prototype
            .insert(&original_prototype)
            .await
            .unwrap();

        let mut updated_prototype = original_prototype.clone();
        updated_prototype
            .update("Updated", "New description")
            .expect("valid update");

        assert!(
            repository_of_prototype
                .update(&updated_prototype)
                .await
                .unwrap()
        );
        assert_eq!(
            repository_of_prototype
                .find_by_id(original_prototype.id())
                .await
                .unwrap(),
            Some(updated_prototype)
        );
    }

    #[tokio::test]
    async fn update_rejects_a_duplicate_name_without_changing_the_record() {
        let (_temporary_directory, repository_of_prototype, repository_of_project) =
            temporary_sqlite_repositories().await;
        let parent_project = valid_project("Chess Research");
        let first_prototype = valid_prototype(*parent_project.id(), "Chess", "first", "one");
        let second_prototype = valid_prototype(*parent_project.id(), "Go", "second", "two");
        insert_parent_project(&repository_of_project, &parent_project).await;
        repository_of_prototype
            .insert(&first_prototype)
            .await
            .unwrap();
        repository_of_prototype
            .insert(&second_prototype)
            .await
            .unwrap();

        let mut conflicting_prototype = second_prototype.clone();
        conflicting_prototype
            .update("CHESS", "changed")
            .expect("valid update");

        assert_eq!(
            repository_of_prototype.update(&conflicting_prototype).await,
            Err(RepositoryErrorOfPrototype::DuplicateName)
        );
        assert_eq!(
            repository_of_prototype
                .find_by_id(second_prototype.id())
                .await
                .unwrap(),
            Some(second_prototype)
        );
    }

    #[tokio::test]
    async fn update_allows_the_prototype_to_keep_its_own_canonical_name() {
        let (_temporary_directory, repository_of_prototype, repository_of_project) =
            temporary_sqlite_repositories().await;
        let parent_project = valid_project("Chess Research");
        let original_prototype = valid_prototype(*parent_project.id(), "Chess", "before", "source");
        insert_parent_project(&repository_of_project, &parent_project).await;
        repository_of_prototype
            .insert(&original_prototype)
            .await
            .unwrap();

        let mut updated_prototype = original_prototype.clone();
        updated_prototype
            .update("CHESS", "after")
            .expect("valid update");

        assert!(
            repository_of_prototype
                .update(&updated_prototype)
                .await
                .unwrap()
        );
        assert_eq!(
            repository_of_prototype
                .find_by_id(original_prototype.id())
                .await
                .unwrap(),
            Some(updated_prototype)
        );
    }

    #[tokio::test]
    async fn update_returns_false_for_a_missing_prototype() {
        let (_temporary_directory, repository_of_prototype, _) =
            temporary_sqlite_repositories().await;
        let prototype = valid_prototype(IdOfProject::new_v4(), "Missing", "", "source");

        assert!(!repository_of_prototype.update(&prototype).await.unwrap());
    }

    #[tokio::test]
    async fn delete_removes_a_prototype_and_returns_false_when_repeated() {
        let (_temporary_directory, repository_of_prototype, repository_of_project) =
            temporary_sqlite_repositories().await;
        let parent_project = valid_project("Chess Research");
        let stored_prototype = valid_prototype(*parent_project.id(), "To delete", "", "source");
        insert_parent_project(&repository_of_project, &parent_project).await;
        repository_of_prototype
            .insert(&stored_prototype)
            .await
            .unwrap();

        assert!(
            repository_of_prototype
                .delete(stored_prototype.id())
                .await
                .unwrap()
        );
        assert!(
            !repository_of_prototype
                .delete(stored_prototype.id())
                .await
                .unwrap()
        );
        assert_eq!(
            repository_of_prototype
                .find_by_id(stored_prototype.id())
                .await
                .unwrap(),
            None
        );
    }

    #[tokio::test]
    async fn deleting_a_project_cascades_to_its_prototypes() {
        let (_temporary_directory, repository_of_prototype, repository_of_project) =
            temporary_sqlite_repositories().await;
        let parent_project = valid_project("Chess Research");
        let stored_prototype = valid_prototype(*parent_project.id(), "Chess", "", "source");
        insert_parent_project(&repository_of_project, &parent_project).await;
        repository_of_prototype
            .insert(&stored_prototype)
            .await
            .unwrap();

        assert!(
            repository_of_project
                .delete(parent_project.id())
                .await
                .unwrap()
        );
        assert_eq!(
            repository_of_prototype
                .find_by_id(stored_prototype.id())
                .await
                .unwrap(),
            None
        );
    }

    #[tokio::test]
    async fn data_survives_closing_and_reopening_the_database() {
        let temporary_directory = tempfile::tempdir().expect("temporary directory");
        let database_path = temporary_directory.path().join("volvelle.sqlite3");
        let parent_project = valid_project("Chess Research");
        let stored_prototype =
            valid_prototype(*parent_project.id(), "Persistent", "Saved", "source");

        let connection_pool = connect_database(&database_path)
            .await
            .expect("first database connection");
        let repository_of_project = SqliteRepositoryOfProject::from_pool(connection_pool.clone());
        let repository_of_prototype =
            SqliteRepositoryOfPrototype::from_pool(connection_pool.clone());
        repository_of_project.insert(&parent_project).await.unwrap();
        repository_of_prototype
            .insert(&stored_prototype)
            .await
            .unwrap();
        connection_pool.close().await;

        let connection_pool = connect_database(&database_path)
            .await
            .expect("reopened database connection");
        let reopened_repository = SqliteRepositoryOfPrototype::from_pool(connection_pool);

        assert_eq!(
            reopened_repository
                .find_by_id(stored_prototype.id())
                .await
                .unwrap(),
            Some(stored_prototype)
        );
    }

    #[tokio::test]
    async fn rejects_persisted_rows_with_invalid_identifiers() {
        let (_temporary_directory, repository_of_prototype, repository_of_project) =
            temporary_sqlite_repositories().await;
        let parent_project = valid_project("Chess Research");
        insert_parent_project(&repository_of_project, &parent_project).await;

        sqlx::query(
            "INSERT INTO prototypes (id, id_of_project, name, name_key, description, ludeme) \
             VALUES ('not-a-prototype-id', ?, 'Invalid', 'invalid', '', 'source')",
        )
        .bind(parent_project.id().to_string())
        .execute(&repository_of_prototype.connection_pool)
        .await
        .expect("corrupt row should be inserted for this test");

        let result = repository_of_prototype
            .find_all_in_project(parent_project.id())
            .await;

        assert!(matches!(
            result,
            Err(RepositoryErrorOfPrototype::OperationFailed {
                operation: crate::shared::application::RepositoryOperation::FindAllInParent,
                ..
            })
        ));
    }

    #[tokio::test]
    async fn rejects_persisted_rows_that_violate_domain_rules() {
        let (_temporary_directory, repository_of_prototype, repository_of_project) =
            temporary_sqlite_repositories().await;
        let parent_project = valid_project("Chess Research");
        let stored_prototype = valid_prototype(*parent_project.id(), "Valid", "", "source");
        insert_parent_project(&repository_of_project, &parent_project).await;
        repository_of_prototype
            .insert(&stored_prototype)
            .await
            .unwrap();

        sqlx::query("UPDATE prototypes SET name = ' ' WHERE id = ?")
            .bind(stored_prototype.id().to_string())
            .execute(&repository_of_prototype.connection_pool)
            .await
            .expect("corrupt row should be updated for this test");

        let result = repository_of_prototype
            .find_by_id(stored_prototype.id())
            .await;

        assert!(matches!(
            result,
            Err(RepositoryErrorOfPrototype::OperationFailed { .. })
        ));
    }

    #[tokio::test]
    async fn rejects_persisted_rows_with_a_mismatched_name_key() {
        let (_temporary_directory, repository_of_prototype, repository_of_project) =
            temporary_sqlite_repositories().await;
        let parent_project = valid_project("Chess Research");
        let stored_prototype = valid_prototype(*parent_project.id(), "Valid", "", "source");
        insert_parent_project(&repository_of_project, &parent_project).await;
        repository_of_prototype
            .insert(&stored_prototype)
            .await
            .unwrap();

        sqlx::query("UPDATE prototypes SET name_key = 'incorrect' WHERE id = ?")
            .bind(stored_prototype.id().to_string())
            .execute(&repository_of_prototype.connection_pool)
            .await
            .expect("corrupt row should be updated for this test");

        let result = repository_of_prototype
            .find_by_id(stored_prototype.id())
            .await;

        assert!(matches!(
            result,
            Err(RepositoryErrorOfPrototype::OperationFailed { .. })
        ));
    }

    #[tokio::test]
    async fn rejects_persisted_rows_with_an_invalid_parent_identifier() {
        let (_temporary_directory, repository_of_prototype, repository_of_project) =
            temporary_sqlite_repositories().await;
        let parent_project = valid_project("Chess Research");
        let stored_prototype = valid_prototype(*parent_project.id(), "Valid", "", "source");
        insert_parent_project(&repository_of_project, &parent_project).await;
        repository_of_prototype
            .insert(&stored_prototype)
            .await
            .unwrap();

        let mut connection = repository_of_prototype
            .connection_pool
            .acquire()
            .await
            .expect("database connection should be available");
        sqlx::query("PRAGMA foreign_keys = OFF")
            .execute(&mut *connection)
            .await
            .expect("foreign keys should be disabled for corruption test");
        sqlx::query("UPDATE prototypes SET id_of_project = 'not-a-project-id' WHERE id = ?")
            .bind(stored_prototype.id().to_string())
            .execute(&mut *connection)
            .await
            .expect("corrupt parent identifier should be stored");
        sqlx::query("PRAGMA foreign_keys = ON")
            .execute(&mut *connection)
            .await
            .expect("foreign keys should be re-enabled");
        drop(connection);

        let result = repository_of_prototype
            .find_by_id(stored_prototype.id())
            .await;

        assert!(matches!(
            result,
            Err(RepositoryErrorOfPrototype::OperationFailed { .. })
        ));
    }
}
