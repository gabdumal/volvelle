use sqlx::SqlitePool;

use crate::{
    features::variants::materialization::{ServiceForLudiiGame, materialize_automatic_variants},
    shared::domain::ids::IdOfProject,
};

use super::super::{
    errors::ErrorOfPrototype,
    model::{AttributesOfPrototype, Prototype},
    persistence,
};

/// Creates a prototype, persists its immutable Ludii inspection, and attempts
/// to compile only the default and named origin definition base configurations.
///
/// Inspection and compilation happen before opening the SQLite write transaction.
/// The subsequent prototype, inspection, origin definition, and successful base
/// Variant inserts are atomic; failed base compilations are retained as diagnostics.
pub async fn create_prototype_for_project<S>(
    database: &SqlitePool,
    ludii_service: S,
    id_of_project: IdOfProject,
    name: impl AsRef<str>,
    notes: impl AsRef<str>,
    name_of_source_file: impl Into<String>,
    content: impl Into<String>,
) -> Result<Prototype, ErrorOfPrototype>
where
    S: ServiceForLudiiGame + Send + 'static,
{
    let prototype = Prototype::build(AttributesOfPrototype {
        id_of_project,
        name: name.as_ref().to_owned(),
        notes: notes.as_ref().to_owned(),
        name_of_source_file: name_of_source_file.into(),
        content: content.into(),
    })?;

    // Fail early for obvious relational/name conflicts instead of spending time
    // launching Ludii for a prototype that cannot be inserted.
    persistence::ensure_project_exists(database, id_of_project).await?;
    persistence::ensure_prototype_name_is_available(database, id_of_project, prototype.name())
        .await?;

    let id_of_prototype = *prototype.id();
    let content_of_source = prototype.content().as_ref().to_owned();
    let generated_materialization = tauri::async_runtime::spawn_blocking(move || {
        materialize_automatic_variants(&ludii_service, id_of_prototype, &content_of_source)
    })
    .await
    .map_err(|error| {
        ErrorOfPrototype::GenerationFailureOfAutomaticVariantMaterialization(format!(
            "the materialization worker did not complete: {error}"
        ))
    })?
    .map_err(|error| {
        ErrorOfPrototype::GenerationFailureOfAutomaticVariantMaterialization(error.to_string())
    })?;

    let materialization = generated_materialization.into_parts();

    persistence::insert_prototype_with_automatic_materialization(
        database,
        &prototype,
        &materialization,
    )
    .await?;

    Ok(prototype)
}

#[cfg(test)]
mod tests {
    use sqlx::SqlitePool;
    use tempfile::TempDir;

    use crate::{
        features::variants::{
            materialization::{
                GameDiagnostic, GameMetadata, KindOfOriginDefinitionInLudiiInspection,
                OriginDefinitionInLudiiInspection, ResponseOfLudiiGameCompilation,
                ResponseOfLudiiGameInspection, ServiceForLudiiGame,
            },
            operations as operations_of_variant, persistence as persistence_of_variant,
        },
        infrastructure::database::connect_database,
        shared::domain::{
            canonical_name::key_of_canonical_name,
            ids::{IdOfProject, IdOfPrototype},
        },
    };

    use super::create_prototype_for_project;

    #[derive(Clone)]
    struct MockLudiiService {
        fail_compilation: bool,
    }

    impl ServiceForLudiiGame for MockLudiiService {
        fn inspect_game(
            &self,
            _content_of_source: &str,
        ) -> Result<ResponseOfLudiiGameInspection, String> {
            Ok(ResponseOfLudiiGameInspection {
                metadata_of_game: GameMetadata {
                    name: Some("Test game".to_owned()),
                    count_of_players: Some(2),
                    count_of_board_sites: Some(9),
                },
                default_options_in_effect: Vec::new(),
                categories_of_options: Vec::new(),
                origin_definitions: vec![OriginDefinitionInLudiiInspection {
                    kind: KindOfOriginDefinitionInLudiiInspection::DefaultGame,
                    display_name: "Default game".to_owned(),
                    index_of_declaration: 0,
                    priority: 0,
                    categories: Vec::new(),
                }],
            })
        }

        fn compile_game(
            &self,
            _content_of_source: &str,
            settings_of_options: &[String],
        ) -> Result<ResponseOfLudiiGameCompilation, String> {
            Ok(ResponseOfLudiiGameCompilation {
                success_of_compilation: !self.fail_compilation,
                options_of_request: settings_of_options.to_vec(),
                options_in_effect: if self.fail_compilation {
                    Vec::new()
                } else {
                    settings_of_options.to_vec()
                },
                metadata_of_game: Some(GameMetadata {
                    name: Some("Test game".to_owned()),
                    count_of_players: Some(2),
                    count_of_board_sites: Some(9),
                }),
                diagnostics: if self.fail_compilation {
                    vec![GameDiagnostic {
                        code: "GAME_COMPILATION_FAILED".to_owned(),
                        message: "Mock compilation failure".to_owned(),
                        details: None,
                    }]
                } else {
                    Vec::new()
                },
            })
        }
    }

    async fn database_with_project() -> (TempDir, SqlitePool, IdOfProject) {
        let directory = tempfile::tempdir().expect("temporary directory should be created");
        let database = connect_database(directory.path().join("volvelle.sqlite3"))
            .await
            .expect("fresh database schema should be applied");
        let id_of_project = IdOfProject::new_v4();
        sqlx::query("INSERT INTO projects (id, name, key_of_name, notes) VALUES (?, ?, ?, ?)")
            .bind(id_of_project.to_string())
            .bind("Test project")
            .bind(key_of_canonical_name("Test project"))
            .bind("")
            .execute(&database)
            .await
            .expect("project should be inserted");
        (directory, database, id_of_project)
    }

    #[tokio::test]
    async fn persists_prototype_inspection_and_default_variant() {
        let (_directory, database, id_of_project) = database_with_project().await;
        let prototype = create_prototype_for_project(
            &database,
            MockLudiiService {
                fail_compilation: false,
            },
            id_of_project,
            "Tic-Tac-Toe",
            "",
            "Tic-Tac-Toe.lud",
            "(game \"Tic-Tac-Toe\")",
        )
        .await
        .unwrap();

        let inspection_count = sqlx::query_scalar::<_, i64>(
            "SELECT COUNT(*) FROM inspection_of_prototype WHERE id_of_prototype = ?",
        )
        .bind(prototype.id().to_string())
        .fetch_one(&database)
        .await
        .unwrap();
        let variant_count = sqlx::query_scalar::<_, i64>(
            "SELECT COUNT(*) FROM variants_of_prototype WHERE id_of_prototype = ?",
        )
        .bind(prototype.id().to_string())
        .fetch_one(&database)
        .await
        .unwrap();
        let origin_definition_count = sqlx::query_scalar::<_, i64>(
            "SELECT COUNT(*) FROM origin_definitions_of_prototype WHERE id_of_prototype = ?",
        )
        .bind(prototype.id().to_string())
        .fetch_one(&database)
        .await
        .unwrap();

        assert_eq!(inspection_count, 1);
        assert_eq!(variant_count, 1);
        assert_eq!(origin_definition_count, 1);
    }

    #[tokio::test]
    async fn persists_prototype_and_origin_definitions_when_no_base_variant_compiles() {
        let (_directory, database, id_of_project) = database_with_project().await;
        let prototype = create_prototype_for_project(
            &database,
            MockLudiiService {
                fail_compilation: true,
            },
            id_of_project,
            "Uncompilable game",
            "",
            "uncompilable.lud",
            "(game \"Uncompilable game\")",
        )
        .await
        .expect("inspection should be retained even if automatic compilation fails");

        let variant_count = sqlx::query_scalar::<_, i64>(
            "SELECT COUNT(*) FROM variants_of_prototype WHERE id_of_prototype = ?",
        )
        .bind(prototype.id().to_string())
        .fetch_one(&database)
        .await
        .unwrap();
        let origin_definition_count = sqlx::query_scalar::<_, i64>(
            "SELECT COUNT(*) FROM origin_definitions_of_prototype WHERE id_of_prototype = ?",
        )
        .bind(prototype.id().to_string())
        .fetch_one(&database)
        .await
        .unwrap();

        assert_eq!(variant_count, 0);
        assert_eq!(origin_definition_count, 1);
    }

    #[tokio::test]
    async fn prototype_variant_reads_are_independent_and_scoped_to_the_requested_prototype() {
        let (_directory, database, id_of_project) = database_with_project().await;
        let successful_prototype = create_prototype_for_project(
            &database,
            MockLudiiService {
                fail_compilation: false,
            },
            id_of_project,
            "Successful game",
            "",
            "successful.lud",
            "(game \"Successful game\")",
        )
        .await
        .unwrap();
        let failed_prototype = create_prototype_for_project(
            &database,
            MockLudiiService {
                fail_compilation: true,
            },
            id_of_project,
            "Failed base game",
            "",
            "failed.lud",
            "(game \"Failed base game\")",
        )
        .await
        .unwrap();

        let requirements = operations_of_variant::get_requirements_for_variant_creation(
            &database,
            *successful_prototype.id(),
        )
        .await
        .unwrap();
        assert_eq!(
            requirements.metadata_of_game.name.as_deref(),
            Some("Test game")
        );

        let successful_variants = operations_of_variant::list_variants_of_prototype(
            &database,
            *successful_prototype.id(),
        )
        .await
        .unwrap();
        let failed_variants =
            operations_of_variant::list_variants_of_prototype(&database, *failed_prototype.id())
                .await
                .unwrap();
        assert_eq!(successful_variants.len(), 1);
        assert!(failed_variants.is_empty());
        assert_eq!(
            successful_variants[0].id_of_prototype(),
            successful_prototype.id()
        );

        let successful_materialization =
            operations_of_variant::get_automatic_variant_materialization_of_prototype(
                &database,
                *successful_prototype.id(),
            )
            .await
            .unwrap();
        let failed_materialization =
            operations_of_variant::get_automatic_variant_materialization_of_prototype(
                &database,
                *failed_prototype.id(),
            )
            .await
            .unwrap();
        assert_eq!(successful_materialization.count_of_candidates, 1);
        assert_eq!(successful_materialization.count_of_successful_candidates, 1);
        assert_eq!(successful_materialization.count_of_failed_candidates, 0);
        assert!(successful_materialization.diagnostics.is_empty());
        assert_eq!(failed_materialization.count_of_candidates, 1);
        assert_eq!(failed_materialization.count_of_successful_candidates, 0);
        assert_eq!(failed_materialization.count_of_failed_candidates, 1);
        assert_eq!(failed_materialization.diagnostics.len(), 1);

        let missing_prototype = IdOfPrototype::new_v4();
        assert!(matches!(
            persistence_of_variant::get_inspection_of_prototype(
                &database,
                missing_prototype
            )
            .await,
            Err(crate::features::variants::persistence::ErrorOfVariantPersistence::InspectionOfPrototypeNotFound)
        ));
    }
}
