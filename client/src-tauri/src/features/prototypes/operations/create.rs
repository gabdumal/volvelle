use sqlx::SqlitePool;

use crate::{
    features::variants::catalogue::{LudiiGameService, generate_variant_catalogue},
    shared::domain::ids::IdOfProject,
};

use super::super::{
    errors::ErrorOfPrototype,
    model::{Prototype, PrototypeAttributes},
    persistence,
};

/// Creates a Prototype and its generated Variant catalogue.
///
/// Ludii inspection and compilation are performed before opening the SQLite
/// write transaction. The subsequent Prototype/catalogue insert is atomic.
pub async fn create_prototype_for_project<S>(
    database: &SqlitePool,
    ludii_service: S,
    id_of_project: IdOfProject,
    name: impl AsRef<str>,
    notes: impl AsRef<str>,
    source_file_name: impl Into<String>,
    content: impl Into<String>,
) -> Result<Prototype, ErrorOfPrototype>
where
    S: LudiiGameService + Send + 'static,
{
    let prototype = Prototype::build(PrototypeAttributes {
        id_of_project,
        name: name.as_ref().to_owned(),
        notes: notes.as_ref().to_owned(),
        source_file_name: source_file_name.into(),
        content: content.into(),
    })?;

    // Fail early for obvious relational/name conflicts instead of spending time
    // launching Ludii for a Prototype that cannot be inserted.
    persistence::ensure_project_exists(database, id_of_project).await?;
    persistence::ensure_prototype_name_is_available(database, id_of_project, prototype.name())
        .await?;

    let id_of_prototype = *prototype.id();
    let source_content = prototype.content().as_ref().to_owned();
    let generated_catalogue = tauri::async_runtime::spawn_blocking(move || {
        generate_variant_catalogue(&ludii_service, id_of_prototype, &source_content)
    })
    .await
    .map_err(|error| {
        ErrorOfPrototype::VariantCatalogueGenerationFailed(format!(
            "the catalogue worker did not complete: {error}"
        ))
    })?
    .map_err(|error| ErrorOfPrototype::VariantCatalogueGenerationFailed(error.to_string()))?;

    let catalogue = generated_catalogue.into_parts();
    if catalogue.variants.is_empty() {
        let diagnostic_summary = catalogue
            .diagnostics
            .iter()
            .map(|diagnostic| {
                format!(
                    "{}: {} ({})",
                    diagnostic.code,
                    diagnostic.message,
                    diagnostic.requested_options.join(", ")
                )
            })
            .collect::<Vec<_>>()
            .join("; ");
        return Err(ErrorOfPrototype::NoVariantsWereCompiled(diagnostic_summary));
    }

    persistence::insert_prototype_with_catalogue(database, &prototype, &catalogue).await?;

    Ok(prototype)
}

#[cfg(test)]
mod tests {
    use std::collections::BTreeMap;

    use sqlx::SqlitePool;
    use tempfile::TempDir;

    use crate::{
        features::{
            prototypes::{
                model::{Prototype, PrototypeAttributes},
                operations::update_prototype,
            },
            variants::{
                catalogue::{
                    GameCompilationDto, GameDiagnosticDto, GameInspectionDto, GameMetadataDto,
                    LudiiGameService, OptionCategoryDto, OptionChoiceDto, RulesetConfigurationDto,
                    RulesetDto, generate_variant_catalogue,
                },
                model::{VariantAnnotations, VariantOrigin},
                persistence::{
                    VariantActivationChange, get_catalogue_of_prototype, update_variant_activation,
                    update_variant_activations, update_variant_annotations,
                },
            },
        },
        infrastructure::database::connect_database,
        shared::domain::{canonical_name::canonical_name_key, ids::IdOfProject},
    };

    use super::create_prototype_for_project;

    #[derive(Clone)]
    struct MockLudiiService {
        inspection: GameInspectionDto,
        failing_options: Vec<String>,
    }

    impl LudiiGameService for MockLudiiService {
        fn inspect_game(&self, _source_content: &str) -> Result<GameInspectionDto, String> {
            Ok(self.inspection.clone())
        }

        fn compile_game(
            &self,
            _source_content: &str,
            option_settings: &[String],
        ) -> Result<GameCompilationDto, String> {
            if !self.failing_options.is_empty()
                && option_settings == self.failing_options.as_slice()
            {
                return Ok(GameCompilationDto {
                    successful: false,
                    requested_options: option_settings.to_vec(),
                    effective_options: Vec::new(),
                    game_metadata: None,
                    diagnostics: vec![GameDiagnosticDto {
                        code: "GAME_COMPILATION_FAILED".to_owned(),
                        message: "Mock compilation failure".to_owned(),
                        details: Some("The selected option is invalid.".to_owned()),
                    }],
                });
            }

            Ok(GameCompilationDto {
                successful: true,
                requested_options: option_settings.to_vec(),
                effective_options: option_settings.to_vec(),
                game_metadata: Some(GameMetadataDto {
                    name: Some("Test Game".to_owned()),
                    player_count: Some(2),
                    board_site_count: Some(9),
                }),
                diagnostics: Vec::new(),
            })
        }
    }

    async fn database_with_project() -> (TempDir, SqlitePool, IdOfProject) {
        let directory = tempfile::tempdir().expect("temporary database directory should exist");
        let database = connect_database(directory.path().join("volvelle.sqlite3"))
            .await
            .expect("database migrations should apply");
        let id_of_project = IdOfProject::new_v4();

        sqlx::query("INSERT INTO projects (id, name, name_key, notes) VALUES (?, ?, ?, ?)")
            .bind(id_of_project.to_string())
            .bind("Test Project")
            .bind(canonical_name_key("Test Project"))
            .bind("")
            .execute(&database)
            .await
            .expect("test Project should be inserted");

        (directory, database, id_of_project)
    }

    fn inspection_without_options() -> GameInspectionDto {
        GameInspectionDto {
            game_metadata: GameMetadataDto {
                name: Some("Tic-Tac-Toe".to_owned()),
                player_count: Some(2),
                board_site_count: Some(9),
            },
            default_effective_options: Vec::new(),
            option_categories: Vec::new(),
            rulesets: Vec::new(),
        }
    }

    fn inspection_with_two_board_sizes() -> GameInspectionDto {
        GameInspectionDto {
            game_metadata: GameMetadataDto {
                name: Some("Test Game".to_owned()),
                player_count: Some(2),
                board_site_count: Some(9),
            },
            default_effective_options: vec!["Board Size/Small".to_owned()],
            option_categories: vec![OptionCategoryDto {
                declaration_index: 0,
                heading: "Board Size".to_owned(),
                tag: "Board Size".to_owned(),
                arg_tags: Vec::new(),
                choices: vec![
                    OptionChoiceDto {
                        tag: "Small".to_owned(),
                        menu_headings: vec!["Small".to_owned()],
                        selection: "Board Size/Small".to_owned(),
                        description: None,
                        priority: 0,
                        arguments: Vec::new(),
                    },
                    OptionChoiceDto {
                        tag: "Large".to_owned(),
                        menu_headings: vec!["Large".to_owned()],
                        selection: "Board Size/Large".to_owned(),
                        description: None,
                        priority: 1,
                        arguments: Vec::new(),
                    },
                ],
            }],
            rulesets: vec![RulesetDto {
                declaration_index: 0,
                heading: "Small Board".to_owned(),
                priority: 0,
                option_settings: vec!["Board Size/Small".to_owned()],
                all_option_settings: vec![vec!["Board Size/Small".to_owned()]],
                variations: BTreeMap::new(),
                configurations: vec![
                    crate::features::variants::catalogue::RulesetConfigurationDto {
                        configuration_index: 0,
                        raw_option_settings: vec!["Board Size/Small".to_owned()],
                        complete_option_settings: vec!["Board Size/Small".to_owned()],
                    },
                ],
            }],
        }
    }

    #[tokio::test]
    async fn creates_prototype_and_complete_variant_catalogue_atomically() {
        let (_directory, database, id_of_project) = database_with_project().await;
        let service = MockLudiiService {
            inspection: inspection_without_options(),
            failing_options: Vec::new(),
        };

        let prototype = create_prototype_for_project(
            &database,
            service,
            id_of_project,
            "Tic-Tac-Toe",
            "",
            "Tic-Tac-Toe.lud",
            "(game \"Tic-Tac-Toe\")",
        )
        .await
        .expect("Prototype and its Variant catalogue should be created");

        let catalogue = get_catalogue_of_prototype(&database, *prototype.id())
            .await
            .expect("catalogue should be readable");

        assert_eq!(catalogue.variants.len(), 1);
        assert_eq!(catalogue.candidate_count, 1);
        assert_eq!(catalogue.successful_candidate_count, 1);
        assert_eq!(catalogue.failed_candidate_count, 0);
        assert!(catalogue.diagnostics.is_empty());
        assert_eq!(catalogue.variants[0].name(), None);
        assert!(catalogue.variants[0].is_active());
        assert!(
            catalogue.variants[0]
                .origins()
                .contains(&VariantOrigin::DefaultGame)
        );

        let prototype_count = sqlx::query_scalar::<_, i64>("SELECT COUNT(*) FROM prototypes")
            .fetch_one(&database)
            .await
            .unwrap();
        let variant_count = sqlx::query_scalar::<_, i64>("SELECT COUNT(*) FROM prototype_variants")
            .fetch_one(&database)
            .await
            .unwrap();
        let activation_count =
            sqlx::query_scalar::<_, i64>("SELECT COUNT(*) FROM variant_activation")
                .fetch_one(&database)
                .await
                .unwrap();

        assert_eq!(prototype_count, 1);
        assert_eq!(variant_count, 1);
        assert_eq!(activation_count, 1);
    }

    #[tokio::test]
    async fn applies_staged_variant_activation_changes_atomically() {
        let (_directory, database, id_of_project) = database_with_project().await;
        let service = MockLudiiService {
            inspection: inspection_with_two_board_sizes(),
            failing_options: Vec::new(),
        };
        let prototype = create_prototype_for_project(
            &database,
            service,
            id_of_project,
            "Activation Batch",
            "",
            "Activation-Batch.lud",
            "(game \"Activation Batch\")",
        )
        .await
        .expect("Prototype and Variant catalogue should be created");
        let catalogue = get_catalogue_of_prototype(&database, *prototype.id())
            .await
            .expect("catalogue should be readable");
        assert_eq!(catalogue.variants.len(), 2);

        let first_id = *catalogue.variants[0].id();
        let second_id = *catalogue.variants[1].id();
        update_variant_activations(
            &database,
            *prototype.id(),
            &[
                VariantActivationChange {
                    id_of_variant: first_id,
                    is_active: false,
                },
                VariantActivationChange {
                    id_of_variant: second_id,
                    is_active: true,
                },
            ],
        )
        .await
        .expect("the activation batch should commit together");

        let updated = get_catalogue_of_prototype(&database, *prototype.id())
            .await
            .unwrap();
        let active_by_id = updated
            .variants
            .iter()
            .map(|variant| (*variant.id(), variant.is_active()))
            .collect::<std::collections::HashMap<_, _>>();
        assert_eq!(active_by_id.get(&first_id), Some(&false));
        assert_eq!(active_by_id.get(&second_id), Some(&true));

        let rollback_result = update_variant_activations(
            &database,
            *prototype.id(),
            &[
                VariantActivationChange {
                    id_of_variant: second_id,
                    is_active: false,
                },
                VariantActivationChange {
                    id_of_variant: crate::shared::domain::ids::IdOfVariant::new_v4(),
                    is_active: true,
                },
            ],
        )
        .await;
        assert!(matches!(
            rollback_result,
            Err(crate::features::variants::persistence::ErrorOfVariantPersistence::VariantWasNotFound)
        ));

        let after_rollback = get_catalogue_of_prototype(&database, *prototype.id())
            .await
            .unwrap();
        let second_variant = after_rollback
            .variants
            .iter()
            .find(|variant| variant.id() == &second_id)
            .unwrap();
        assert!(
            second_variant.is_active(),
            "the failed batch must roll back"
        );
    }

    #[tokio::test]
    async fn persists_successful_variants_and_diagnostics_when_one_candidate_fails() {
        let (_directory, database, id_of_project) = database_with_project().await;
        let service = MockLudiiService {
            inspection: inspection_with_two_board_sizes(),
            failing_options: vec!["Board Size/Large".to_owned()],
        };

        let prototype = create_prototype_for_project(
            &database,
            service,
            id_of_project,
            "Test Game",
            "",
            "Test-Game.lud",
            "(game \"Test Game\")",
        )
        .await
        .expect("partial catalogue should be preserved");

        let catalogue = get_catalogue_of_prototype(&database, *prototype.id())
            .await
            .unwrap();

        assert_eq!(catalogue.candidate_count, 2);
        assert_eq!(catalogue.successful_candidate_count, 1);
        assert_eq!(catalogue.failed_candidate_count, 1);
        assert_eq!(catalogue.variants.len(), 1);
        assert_eq!(catalogue.diagnostics.len(), 1);
        assert_eq!(catalogue.diagnostics[0].code, "GAME_COMPILATION_FAILED");
        assert!(catalogue.variants[0].is_active());
        assert!(catalogue.variants[0].origins().iter().any(|origin| {
            matches!(origin, VariantOrigin::Ruleset { heading, .. } if heading == "Small Board")
        }));
    }

    #[tokio::test]
    async fn aborts_creation_without_persisting_when_no_candidate_compiles() {
        let (_directory, database, id_of_project) = database_with_project().await;
        let service = MockLudiiService {
            inspection: inspection_without_options(),
            failing_options: Vec::new(),
        };

        // An empty option list is the sole candidate for this fixture. Marking it
        // as failed is tested with a wrapper that fails every compilation.
        let failing_service = AlwaysFailingLudiiService {
            inspection: service.inspection,
        };

        let result = create_prototype_for_project(
            &database,
            failing_service,
            id_of_project,
            "Invalid Game",
            "",
            "Invalid-Game.lud",
            "(game \"Invalid Game\")",
        )
        .await;

        assert!(matches!(
            result,
            Err(crate::features::prototypes::errors::ErrorOfPrototype::NoVariantsWereCompiled(_))
        ));
        let prototype_count = sqlx::query_scalar::<_, i64>("SELECT COUNT(*) FROM prototypes")
            .fetch_one(&database)
            .await
            .unwrap();
        assert_eq!(prototype_count, 0);
    }

    #[derive(Clone)]
    struct AlwaysFailingLudiiService {
        inspection: GameInspectionDto,
    }

    impl LudiiGameService for AlwaysFailingLudiiService {
        fn inspect_game(&self, _source_content: &str) -> Result<GameInspectionDto, String> {
            Ok(self.inspection.clone())
        }

        fn compile_game(
            &self,
            _source_content: &str,
            option_settings: &[String],
        ) -> Result<GameCompilationDto, String> {
            Ok(GameCompilationDto {
                successful: false,
                requested_options: option_settings.to_vec(),
                effective_options: Vec::new(),
                game_metadata: None,
                diagnostics: vec![GameDiagnosticDto {
                    code: "GAME_COMPILATION_FAILED".to_owned(),
                    message: "Expected test failure".to_owned(),
                    details: None,
                }],
            })
        }
    }

    #[tokio::test]
    async fn metadata_updates_do_not_recompile_or_replace_the_catalogue() {
        let (_directory, database, id_of_project) = database_with_project().await;
        let service = MockLudiiService {
            inspection: inspection_without_options(),
            failing_options: Vec::new(),
        };

        let prototype = create_prototype_for_project(
            &database,
            service,
            id_of_project,
            "Tic-Tac-Toe",
            "",
            "Tic-Tac-Toe.lud",
            "(game \"Tic-Tac-Toe\")",
        )
        .await
        .unwrap();

        let catalogue_before = get_catalogue_of_prototype(&database, *prototype.id())
            .await
            .unwrap();

        update_prototype(
            &database,
            id_of_project,
            *prototype.id(),
            "Tic-Tac-Toe Revised",
            "Updated notes",
            "Tic-Tac-Toe-Revised.lud",
        )
        .await
        .unwrap();

        let catalogue_after = get_catalogue_of_prototype(&database, *prototype.id())
            .await
            .unwrap();

        assert_eq!(catalogue_after.variants, catalogue_before.variants);
        assert_eq!(catalogue_after.inspection, catalogue_before.inspection);
        assert_eq!(
            catalogue_after.candidate_count,
            catalogue_before.candidate_count
        );
    }

    #[tokio::test]
    async fn rolls_back_prototype_when_any_catalogue_insert_fails() {
        let (_directory, database, id_of_project) = database_with_project().await;
        let service = MockLudiiService {
            inspection: inspection_with_two_board_sizes(),
            failing_options: Vec::new(),
        };
        let prototype = Prototype::build(PrototypeAttributes {
            id_of_project,
            name: "Atomicity Test".to_owned(),
            notes: String::new(),
            source_file_name: "Atomicity-Test.lud".to_owned(),
            content: "(game \"Test Game\")".to_owned(),
        })
        .unwrap();

        let catalogue =
            generate_variant_catalogue(&service, *prototype.id(), prototype.content().as_ref())
                .unwrap()
                .into_parts();

        assert_eq!(catalogue.variants.len(), 2);

        // Fail after the Prototype, catalogue header, Variant rows, and origins have
        // started inserting. The inactive Cartesian-only Variant reaches this trigger
        // after the earlier default/ruleset Variant has already been written.
        sqlx::query(
            r#"
            CREATE TRIGGER fail_inactive_variant_activation
            BEFORE INSERT ON variant_activation
            WHEN NEW.is_active = 0
            BEGIN
                SELECT RAISE(ABORT, 'forced Variant persistence failure');
            END
            "#,
        )
        .execute(&database)
        .await
        .unwrap();

        let result = crate::features::prototypes::persistence::insert_prototype_with_catalogue(
            &database, &prototype, &catalogue,
        )
        .await;

        assert!(result.is_err());
        let prototype_count = sqlx::query_scalar::<_, i64>("SELECT COUNT(*) FROM prototypes")
            .fetch_one(&database)
            .await
            .unwrap();
        let catalogue_count =
            sqlx::query_scalar::<_, i64>("SELECT COUNT(*) FROM prototype_variant_catalogues")
                .fetch_one(&database)
                .await
                .unwrap();
        let variant_count = sqlx::query_scalar::<_, i64>("SELECT COUNT(*) FROM prototype_variants")
            .fetch_one(&database)
            .await
            .unwrap();
        let origin_count = sqlx::query_scalar::<_, i64>("SELECT COUNT(*) FROM variant_origins")
            .fetch_one(&database)
            .await
            .unwrap();
        let activation_count =
            sqlx::query_scalar::<_, i64>("SELECT COUNT(*) FROM variant_activation")
                .fetch_one(&database)
                .await
                .unwrap();
        let diagnostic_count =
            sqlx::query_scalar::<_, i64>("SELECT COUNT(*) FROM variant_diagnostics")
                .fetch_one(&database)
                .await
                .unwrap();

        assert_eq!(prototype_count, 0);
        assert_eq!(catalogue_count, 0);
        assert_eq!(variant_count, 0);
        assert_eq!(origin_count, 0);
        assert_eq!(activation_count, 0);
        assert_eq!(diagnostic_count, 0);
    }

    #[tokio::test]
    async fn compiled_configuration_is_immutable_but_activation_is_mutable() {
        let (_directory, database, id_of_project) = database_with_project().await;
        let service = MockLudiiService {
            inspection: inspection_without_options(),
            failing_options: Vec::new(),
        };

        let prototype = create_prototype_for_project(
            &database,
            service,
            id_of_project,
            "Tic-Tac-Toe",
            "",
            "Tic-Tac-Toe.lud",
            "(game \"Tic-Tac-Toe\")",
        )
        .await
        .unwrap();

        let catalogue = get_catalogue_of_prototype(&database, *prototype.id())
            .await
            .unwrap();
        let id_of_variant = catalogue.variants[0].id().to_string();
        let original_fingerprint = (*catalogue.variants[0].fingerprint()).clone();

        let immutable_update = sqlx::query(
            "UPDATE prototype_variants SET effective_options_json = '[\"forged\"]' WHERE id = ?",
        )
        .bind(&id_of_variant)
        .execute(&database)
        .await;
        assert!(immutable_update.is_err());

        let immutable_origin_delete =
            sqlx::query("DELETE FROM variant_origins WHERE id_of_variant = ?")
                .bind(&id_of_variant)
                .execute(&database)
                .await;
        assert!(immutable_origin_delete.is_err());

        let immutable_variant_delete = sqlx::query("DELETE FROM prototype_variants WHERE id = ?")
            .bind(&id_of_variant)
            .execute(&database)
            .await;
        assert!(immutable_variant_delete.is_err());

        let id_of_variant = id_of_variant.parse().unwrap();
        update_variant_annotations(
            &database,
            *prototype.id(),
            id_of_variant,
            VariantAnnotations {
                name: Some("Noughts and Crosses".to_owned()),
                notes: "The classic empty-option game".to_owned(),
            },
        )
        .await
        .expect("designer annotations should be persisted separately");
        update_variant_activation(&database, *prototype.id(), id_of_variant, false)
            .await
            .expect("designer activation changes should be persisted separately");

        let updated_catalogue = get_catalogue_of_prototype(&database, *prototype.id())
            .await
            .unwrap();
        assert!(!updated_catalogue.variants[0].is_active());
        assert_eq!(
            updated_catalogue.variants[0]
                .name()
                .map(|name| name.as_ref()),
            Some("Noughts and Crosses")
        );
        assert_eq!(
            updated_catalogue.variants[0].fingerprint(),
            &original_fingerprint
        );
        assert_eq!(
            updated_catalogue.variants[0].notes().as_ref(),
            "The classic empty-option game"
        );
        assert!(updated_catalogue.variants[0].effective_options().is_empty());
    }

    #[tokio::test]
    async fn duplicate_ruleset_headings_name_only_the_earliest_variant_and_user_names_are_unique() {
        let (_directory, database, id_of_project) = database_with_project().await;
        let mut inspection = inspection_with_two_board_sizes();
        inspection.rulesets = vec![
            RulesetDto {
                declaration_index: 0,
                heading: "Shared Rules".to_owned(),
                priority: 0,
                option_settings: vec!["Board Size/Large".to_owned()],
                all_option_settings: vec![vec!["Board Size/Large".to_owned()]],
                variations: BTreeMap::new(),
                configurations: vec![RulesetConfigurationDto {
                    configuration_index: 0,
                    raw_option_settings: vec!["Board Size/Large".to_owned()],
                    complete_option_settings: vec!["Board Size/Large".to_owned()],
                }],
            },
            RulesetDto {
                declaration_index: 1,
                heading: "Shared Rules".to_owned(),
                priority: 0,
                option_settings: vec!["Board Size/Small".to_owned()],
                all_option_settings: vec![vec!["Board Size/Small".to_owned()]],
                variations: BTreeMap::new(),
                configurations: vec![RulesetConfigurationDto {
                    configuration_index: 0,
                    raw_option_settings: vec!["Board Size/Small".to_owned()],
                    complete_option_settings: vec!["Board Size/Small".to_owned()],
                }],
            },
        ];
        let service = MockLudiiService {
            inspection,
            failing_options: Vec::new(),
        };

        let prototype = create_prototype_for_project(
            &database,
            service,
            id_of_project,
            "Board Variants",
            "",
            "Board-Variants.lud",
            "(game \"Board Variants\")",
        )
        .await
        .unwrap();

        let catalogue = get_catalogue_of_prototype(&database, *prototype.id())
            .await
            .unwrap();
        assert_eq!(catalogue.variants.len(), 2);
        let named_variants = catalogue
            .variants
            .iter()
            .filter(|variant| variant.name().is_some())
            .collect::<Vec<_>>();
        let unnamed_variants = catalogue
            .variants
            .iter()
            .filter(|variant| variant.name().is_none())
            .collect::<Vec<_>>();
        assert_eq!(named_variants.len(), 1);
        assert_eq!(unnamed_variants.len(), 1);
        assert_eq!(
            named_variants[0].name().map(|name| name.as_ref()),
            Some("Shared Rules")
        );
        assert!(
            named_variants[0]
                .origins()
                .contains(&VariantOrigin::Ruleset {
                    ruleset_declaration_index: 0,
                    configuration_index: 0,
                    heading: "Shared Rules".to_owned(),
                })
        );
        // The small-board configuration is the default Variant, but its later
        // ruleset declaration must not claim the name first.
        assert!(
            unnamed_variants[0]
                .origins()
                .contains(&VariantOrigin::DefaultGame)
        );
        assert!(
            unnamed_variants[0]
                .origins()
                .contains(&VariantOrigin::Ruleset {
                    ruleset_declaration_index: 1,
                    configuration_index: 0,
                    heading: "Shared Rules".to_owned(),
                })
        );

        // A designer can assign the previously unnamed Variant a unique name,
        // but a sibling cannot claim the same canonical name.
        update_variant_annotations(
            &database,
            *prototype.id(),
            *named_variants[0].id(),
            VariantAnnotations {
                name: Some("Board Variant".to_owned()),
                notes: named_variants[0].notes().as_ref().to_owned(),
            },
        )
        .await
        .unwrap();

        let duplicate_result = update_variant_annotations(
            &database,
            *prototype.id(),
            *unnamed_variants[0].id(),
            VariantAnnotations {
                name: Some("board variant".to_owned()),
                notes: unnamed_variants[0].notes().as_ref().to_owned(),
            },
        )
        .await;
        assert!(matches!(
            duplicate_result,
            Err(
                crate::features::variants::persistence::ErrorOfVariantPersistence::DuplicateVariantName
            )
        ));

        // The SQLite unique index is the final integrity boundary even when a
        // caller bypasses the Rust persistence operation.
        let direct_duplicate =
            sqlx::query("UPDATE prototype_variants SET name = ?, name_key = ? WHERE id = ?")
                .bind("board variant")
                .bind(canonical_name_key("board variant"))
                .bind(unnamed_variants[0].id().to_string())
                .execute(&database)
                .await;
        assert!(direct_duplicate.is_err());

        let catalogue_after = get_catalogue_of_prototype(&database, *prototype.id())
            .await
            .unwrap();
        assert_eq!(
            catalogue_after
                .variants
                .iter()
                .filter(|variant| variant.name().is_some())
                .count(),
            1
        );
        assert!(
            catalogue_after.variants.iter().any(|variant| {
                variant.name().map(|name| name.as_ref()) == Some("Board Variant")
            })
        );
    }

    #[tokio::test]
    async fn optional_variant_name_can_be_cleared_after_persistence() {
        let (_directory, database, id_of_project) = database_with_project().await;
        let service = MockLudiiService {
            inspection: inspection_without_options(),
            failing_options: Vec::new(),
        };
        let prototype = create_prototype_for_project(
            &database,
            service,
            id_of_project,
            "Tic-Tac-Toe",
            "",
            "Tic-Tac-Toe.lud",
            "(game \"Tic-Tac-Toe\")",
        )
        .await
        .unwrap();
        let catalogue = get_catalogue_of_prototype(&database, *prototype.id())
            .await
            .unwrap();
        let variant = &catalogue.variants[0];
        update_variant_annotations(
            &database,
            *prototype.id(),
            *variant.id(),
            VariantAnnotations {
                name: Some("Temporary Name".to_owned()),
                notes: variant.notes().as_ref().to_owned(),
            },
        )
        .await
        .unwrap();
        update_variant_annotations(
            &database,
            *prototype.id(),
            *variant.id(),
            VariantAnnotations {
                name: None,
                notes: variant.notes().as_ref().to_owned(),
            },
        )
        .await
        .unwrap();

        let reloaded = get_catalogue_of_prototype(&database, *prototype.id())
            .await
            .unwrap();
        assert_eq!(reloaded.variants[0].name(), None);
    }

    #[tokio::test]
    async fn deleting_prototype_cascades_to_the_variant_catalogue() {
        let (_directory, database, id_of_project) = database_with_project().await;
        let service = MockLudiiService {
            inspection: inspection_with_two_board_sizes(),
            failing_options: vec!["Board Size/Large".to_owned()],
        };

        let prototype = create_prototype_for_project(
            &database,
            service,
            id_of_project,
            "Tic-Tac-Toe",
            "",
            "Tic-Tac-Toe.lud",
            "(game \"Tic-Tac-Toe\")",
        )
        .await
        .unwrap();

        let diagnostic_count =
            sqlx::query_scalar::<_, i64>("SELECT COUNT(*) FROM variant_diagnostics")
                .fetch_one(&database)
                .await
                .unwrap();
        assert_eq!(diagnostic_count, 1);

        sqlx::query("DELETE FROM prototypes WHERE id = ?")
            .bind(prototype.id().to_string())
            .execute(&database)
            .await
            .unwrap();

        // Keep these queries as string literals. SQLx 0.9 requires SQL strings
        // to be statically auditable; the table names are fixed by the schema.
        for (table, query) in [
            (
                "prototype_variant_catalogues",
                "SELECT COUNT(*) FROM prototype_variant_catalogues",
            ),
            (
                "prototype_variants",
                "SELECT COUNT(*) FROM prototype_variants",
            ),
            ("variant_origins", "SELECT COUNT(*) FROM variant_origins"),
            (
                "variant_activation",
                "SELECT COUNT(*) FROM variant_activation",
            ),
            (
                "variant_diagnostics",
                "SELECT COUNT(*) FROM variant_diagnostics",
            ),
        ] {
            let count = sqlx::query_scalar::<_, i64>(query)
                .fetch_one(&database)
                .await
                .unwrap();
            assert_eq!(
                count, 0,
                "table {table} should cascade on Prototype deletion"
            );
        }
    }
}
