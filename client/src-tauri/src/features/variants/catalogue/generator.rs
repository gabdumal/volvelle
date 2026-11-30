use std::collections::{HashMap, HashSet};

use crate::{
    features::variants::{
        activation::is_active_by_default,
        model::{AttributesOfVariant, MetadataOfGame, OriginOfVariant, Variant},
    },
    shared::domain::ids::IdOfPrototype,
};

use super::{
    candidates::{generate_compilation_candidates, key_of_configuration},
    dto::{DtoOfCompilationOfGame, DtoOfInspectionOfGame},
    errors::{
        DiagnosticOfVariantCatalogue, ErrorOfCatalogueOfVariants,
        SeverityOfDiagnosticOfVariantCatalogue,
    },
    naming::{claim_name_of_initial_variant, order_key_for_name_of_initial_variant},
};

/// Boundary implemented by the persistent Kotlin Ludii sidecar and by test doubles.
pub trait ServiceForLudiiGame {
    fn inspect_game(&self, content_of_source: &str) -> Result<DtoOfInspectionOfGame, String>;

    fn compile_game(
        &self,
        content_of_source: &str,
        settings_of_options: &[String],
    ) -> Result<DtoOfCompilationOfGame, String>;
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct CatalogueOfGeneratedVariants {
    id_of_prototype: IdOfPrototype,
    inspection: DtoOfInspectionOfGame,
    variants: Vec<Variant>,
    diagnostics: Vec<DiagnosticOfVariantCatalogue>,
    count_of_candidates: u32,
    count_of_successful_candidates: u32,
    count_of_failed_candidates: u32,
}

/// Owned catalogue data for the persistence/application layer.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct PartsOfCatalogueOfGeneratedVariants {
    pub id_of_prototype: IdOfPrototype,
    pub inspection: DtoOfInspectionOfGame,
    pub variants: Vec<Variant>,
    pub diagnostics: Vec<DiagnosticOfVariantCatalogue>,
    pub count_of_candidates: u32,
    pub count_of_successful_candidates: u32,
    pub count_of_failed_candidates: u32,
}

impl CatalogueOfGeneratedVariants {
    pub fn id_of_prototype(&self) -> &IdOfPrototype {
        &self.id_of_prototype
    }

    pub fn inspection(&self) -> &DtoOfInspectionOfGame {
        &self.inspection
    }

    pub fn variants(&self) -> &[Variant] {
        &self.variants
    }

    pub fn diagnostics(&self) -> &[DiagnosticOfVariantCatalogue] {
        &self.diagnostics
    }

    /// Number of unique requested configurations, exported as a TypeScript-safe integer.
    pub fn count_of_candidates(&self) -> u32 {
        self.count_of_candidates
    }

    /// Number of successfully compiled candidate configurations.
    pub fn count_of_successful_candidates(&self) -> u32 {
        self.count_of_successful_candidates
    }

    /// Number of candidate configurations that failed compilation.
    pub fn count_of_failed_candidates(&self) -> u32 {
        self.count_of_failed_candidates
    }

    pub fn is_complete(&self) -> bool {
        self.count_of_failed_candidates == 0
            && self.diagnostics.iter().all(|diagnostic| {
                diagnostic.severity == SeverityOfDiagnosticOfVariantCatalogue::Warning
            })
    }

    pub fn into_parts(self) -> PartsOfCatalogueOfGeneratedVariants {
        PartsOfCatalogueOfGeneratedVariants {
            id_of_prototype: self.id_of_prototype,
            inspection: self.inspection,
            variants: self.variants,
            diagnostics: self.diagnostics,
            count_of_candidates: self.count_of_candidates,
            count_of_successful_candidates: self.count_of_successful_candidates,
            count_of_failed_candidates: self.count_of_failed_candidates,
        }
    }
}

#[derive(Debug)]
struct VariantInCollection {
    options_in_effect: Vec<String>,
    origins: Vec<OriginOfVariant>,
    metadata_of_game: MetadataOfGame,
}

/// Inspects the source, compiles one unique requested candidate at a time, and
/// builds the deduplicated in-memory Variant catalogue.
///
/// This operation is synchronous because the current `rpc-io` Peer call is blocking.
/// Callers on Tauri's async executor should execute it inside `spawn_blocking`.
pub fn generate_catalogue_of_variants(
    ludii_service: &impl ServiceForLudiiGame,
    id_of_prototype: IdOfPrototype,
    content_of_source: &str,
) -> Result<CatalogueOfGeneratedVariants, ErrorOfCatalogueOfVariants> {
    let inspection = ludii_service
        .inspect_game(content_of_source)
        .map_err(ErrorOfCatalogueOfVariants::FailureOfInspection)?;

    let candidates = generate_compilation_candidates(&inspection)?;
    let mut diagnostics = Vec::new();
    let count_of_candidates = u32::try_from(candidates.len())
        .map_err(|_| ErrorOfCatalogueOfVariants::OverflowOfCandidateSpaceSize)?;
    let key_of_default_configuration = key_of_configuration(&inspection.default_options_in_effect);
    let mut default_configuration_matched = false;
    let mut count_of_successful_candidates = 0;
    let mut count_of_failed_candidates = 0;
    let mut collected_variants = Vec::<VariantInCollection>::new();
    let mut indices_of_variants_by_fingerprint = HashMap::<String, usize>::new();

    for candidate in candidates {
        let compilation = ludii_service
            .compile_game(content_of_source, &candidate.settings_of_options)
            .map_err(|error| {
                ErrorOfCatalogueOfVariants::FailureOfCompilationRequest(format!(
                    "requested options [{}]: {error}",
                    candidate.settings_of_options.join(", ")
                ))
            })?;

        if !compilation_matches_request(&compilation, &candidate.settings_of_options) {
            count_of_failed_candidates += 1;
            diagnostics.push(DiagnosticOfVariantCatalogue {
                severity: SeverityOfDiagnosticOfVariantCatalogue::Error,
                code: "COMPILATION_REQUEST_MISMATCH".to_owned(),
                message: "The Ludii service returned a compilation result for a different requested configuration.".to_owned(),
                details: Some(format!(
                    "Requested by Rust: [{}]; echoed by Kotlin: [{}]",
                    candidate.settings_of_options.join(", "),
                    compilation.options_of_request.join(", ")
                )),
                options_of_request: candidate.settings_of_options,
                origins: candidate.origins,
            });
            continue;
        }

        if let Some(materialization_diagnostic) = compilation
            .diagnostics
            .iter()
            .find(|diagnostic| diagnostic.code == "SOURCE_MATERIALIZATION_FAILED")
        {
            return Err(ErrorOfCatalogueOfVariants::FailureOfSourceMaterialization(
                format!(
                    "{}{}",
                    materialization_diagnostic.message,
                    materialization_diagnostic
                        .details
                        .as_deref()
                        .map(|details| format!(" Details: {details}"))
                        .unwrap_or_default()
                ),
            ));
        }

        if !compilation.success_of_compilation {
            count_of_failed_candidates += 1;
            append_compilation_diagnostics(
                &mut diagnostics,
                &compilation,
                &candidate.settings_of_options,
                &candidate.origins,
            );
            continue;
        }

        if compilation
            .options_in_effect
            .iter()
            .any(|option| option.trim().is_empty())
        {
            count_of_failed_candidates += 1;
            diagnostics.push(DiagnosticOfVariantCatalogue {
                severity: SeverityOfDiagnosticOfVariantCatalogue::Error,
                code: "INVALID_OPTIONS_IN_EFFECT".to_owned(),
                message: "Ludii returned a blank option selection for a successful compilation."
                    .to_owned(),
                details: Some(format!(
                    "Options in effect: {:?}",
                    compilation.options_in_effect
                )),
                options_of_request: candidate.settings_of_options,
                origins: candidate.origins,
            });
            continue;
        }

        let options_not_in_effect = candidate
            .settings_of_options
            .iter()
            .filter(|requested| !compilation.options_in_effect.contains(requested))
            .cloned()
            .collect::<Vec<_>>();
        if !options_not_in_effect.is_empty() {
            count_of_failed_candidates += 1;
            diagnostics.push(DiagnosticOfVariantCatalogue {
                severity: SeverityOfDiagnosticOfVariantCatalogue::Error,
                code: "OPTIONS_NOT_IN_EFFECT".to_owned(),
                message:
                    "Ludii compiled the game without applying every requested option selection."
                        .to_owned(),
                details: Some(format!(
                    "Requested but not in effect: [{}]; options in effect: [{}]",
                    options_not_in_effect.join(", "),
                    compilation.options_in_effect.join(", ")
                )),
                options_of_request: candidate.settings_of_options,
                origins: candidate.origins,
            });
            continue;
        }

        count_of_successful_candidates += 1;

        let mut origins = candidate.origins;
        let is_cartesian_candidate = origins
            .iter()
            .any(|origin| matches!(origin, OriginOfVariant::CartesianCombination { .. }));
        if is_cartesian_candidate
            && key_of_configuration(&compilation.options_in_effect) == key_of_default_configuration
        {
            default_configuration_matched = true;
            if !origins.contains(&OriginOfVariant::DefaultGame) {
                origins.push(OriginOfVariant::DefaultGame);
            }
            origins.sort_by_key(OriginOfVariant::key_of_precedence);
        }

        collect_compiled_variant(
            &mut collected_variants,
            &mut indices_of_variants_by_fingerprint,
            compilation,
            origins,
            &mut diagnostics,
            &candidate.settings_of_options,
        )?;
    }

    if !default_configuration_matched {
        diagnostics.push(DiagnosticOfVariantCatalogue {
            severity: SeverityOfDiagnosticOfVariantCatalogue::Error,
            code: "DEFAULT_CONFIGURATION_NOT_IN_CARTESIAN_PRODUCT".to_owned(),
            message: "Ludii's default configuration in effect did not match any successfully compiled Cartesian candidate.".to_owned(),
            details: Some(format!(
                "Default options in effect: {}",
                inspection.default_options_in_effect.join(", ")
            )),
            options_of_request: inspection.default_options_in_effect.clone(),
            origins: Vec::new(),
        });
    }

    // Assign imported names in deterministic ruleset declaration order. This
    // is intentionally independent of primary-origin precedence: a default
    // Variant must not steal a heading from an earlier-declared ruleset on a
    // different configuration. Fingerprints break otherwise-equal ties.
    collected_variants.sort_by_key(|collected| {
        let ruleset_name_order = order_key_for_name_of_initial_variant(&collected.origins);
        let has_no_ruleset_name = ruleset_name_order.is_none();
        let (index_of_declaration, index_of_configuration) = ruleset_name_order.unwrap_or_default();
        let fingerprint =
            super::super::fingerprint::FingerprintOfConfiguration::from_options_in_effect(
                &collected.options_in_effect,
            );
        (
            has_no_ruleset_name,
            index_of_declaration,
            index_of_configuration,
            fingerprint.to_string(),
        )
    });

    let mut claimed_keys_of_name = HashSet::<String>::new();
    let mut variants = collected_variants
        .into_iter()
        .map(|collected| {
            let name = claim_name_of_initial_variant(&collected.origins, &mut claimed_keys_of_name);
            let is_active = is_active_by_default(&collected.origins);

            Variant::build(AttributesOfVariant {
                id_of_prototype,
                name,
                notes: String::new(),
                options_in_effect: collected.options_in_effect,
                origins: collected.origins,
                metadata_of_game: collected.metadata_of_game,
                is_active,
            })
            .map_err(ErrorOfCatalogueOfVariants::from)
        })
        .collect::<Result<Vec<_>, _>>()?;

    variants.sort_by_key(|variant| {
        (
            variant.primary_origin().key_of_precedence(),
            variant.fingerprint().to_string(),
        )
    });

    Ok(CatalogueOfGeneratedVariants {
        id_of_prototype,
        inspection,
        variants,
        diagnostics,
        count_of_candidates,
        count_of_successful_candidates,
        count_of_failed_candidates,
    })
}

fn compilation_matches_request(
    compilation: &DtoOfCompilationOfGame,
    options_of_request: &[String],
) -> bool {
    key_of_configuration(&compilation.options_of_request)
        == key_of_configuration(options_of_request)
}

fn append_compilation_diagnostics(
    diagnostics: &mut Vec<DiagnosticOfVariantCatalogue>,
    compilation: &DtoOfCompilationOfGame,
    options_of_request: &[String],
    origins: &[OriginOfVariant],
) {
    if compilation.diagnostics.is_empty() {
        diagnostics.push(DiagnosticOfVariantCatalogue {
            severity: SeverityOfDiagnosticOfVariantCatalogue::Error,
            code: "GAME_COMPILATION_FAILED".to_owned(),
            message: "Ludii could not compile the requested configuration.".to_owned(),
            details: None,
            options_of_request: options_of_request.to_vec(),
            origins: origins.to_vec(),
        });
        return;
    }

    diagnostics.extend(compilation.diagnostics.iter().cloned().map(|diagnostic| {
        DiagnosticOfVariantCatalogue::from_diagnostic_of_game(
            diagnostic,
            options_of_request,
            origins,
        )
    }));
}

fn collect_compiled_variant(
    collected_variants: &mut Vec<VariantInCollection>,
    indices_of_variants_by_fingerprint: &mut HashMap<String, usize>,
    compilation: DtoOfCompilationOfGame,
    origins: Vec<OriginOfVariant>,
    diagnostics: &mut Vec<DiagnosticOfVariantCatalogue>,
    options_of_request: &[String],
) -> Result<(), ErrorOfCatalogueOfVariants> {
    let fingerprint =
        super::super::fingerprint::FingerprintOfConfiguration::from_options_in_effect(
            &compilation.options_in_effect,
        )
        .to_string();
    let metadata_of_game = compilation
        .metadata_of_game
        .map(Into::into)
        .unwrap_or_default();

    if let Some(index_of_variant) = indices_of_variants_by_fingerprint
        .get(&fingerprint)
        .copied()
    {
        let existing_variant = &mut collected_variants[index_of_variant];
        if key_of_canonical_options(&existing_variant.options_in_effect)
            != key_of_canonical_options(&compilation.options_in_effect)
        {
            return Err(ErrorOfCatalogueOfVariants::CollisionOfFingerprints { fingerprint });
        }

        if existing_variant.metadata_of_game != metadata_of_game {
            diagnostics.push(DiagnosticOfVariantCatalogue {
                severity: SeverityOfDiagnosticOfVariantCatalogue::Warning,
                code: "CONFIGURATION_IN_EFFECT_METADATA_MISMATCH".to_owned(),
                message: "Equivalent configuration in effects returned different Ludii metadata."
                    .to_owned(),
                details: Some(format!(
                    "Existing metadata: {:?}; repeated metadata: {:?}",
                    existing_variant.metadata_of_game, metadata_of_game
                )),
                options_of_request: options_of_request.to_vec(),
                origins: origins.clone(),
            });
        }

        for origin in origins {
            if !existing_variant.origins.contains(&origin) {
                existing_variant.origins.push(origin);
            }
        }
        existing_variant
            .origins
            .sort_by_key(OriginOfVariant::key_of_precedence);
        return Ok(());
    }

    let index_of_variant = collected_variants.len();
    collected_variants.push(VariantInCollection {
        options_in_effect: compilation.options_in_effect,
        origins,
        metadata_of_game,
    });
    indices_of_variants_by_fingerprint.insert(fingerprint, index_of_variant);
    Ok(())
}

fn key_of_canonical_options(options: &[String]) -> String {
    key_of_configuration(options)
}

impl From<super::dto::DtoOfMetadataOfGame> for MetadataOfGame {
    fn from(metadata: super::dto::DtoOfMetadataOfGame) -> Self {
        Self {
            name: metadata.name,
            count_of_players: metadata.count_of_players,
            count_of_board_sites: metadata.count_of_board_sites,
        }
    }
}

#[cfg(test)]
mod tests {
    use std::collections::{BTreeMap, HashMap};

    use crate::{
        features::variants::{
            catalogue::{
                DtoOfCategoryOfOptions, DtoOfChoiceOfOption, DtoOfCompilationOfGame,
                DtoOfConfigurationOfRuleset, DtoOfDiagnosticOfGame, DtoOfInspectionOfGame,
                DtoOfMetadataOfGame, DtoOfRuleset, ServiceForLudiiGame,
                SeverityOfDiagnosticOfVariantCatalogue, generate_catalogue_of_variants,
            },
            model::OriginOfVariant,
        },
        shared::domain::ids::IdOfPrototype,
    };

    #[derive(Clone)]
    struct MockLudiiService {
        inspection: DtoOfInspectionOfGame,
        compilations: HashMap<String, Result<DtoOfCompilationOfGame, String>>,
    }

    impl ServiceForLudiiGame for MockLudiiService {
        fn inspect_game(&self, _content_of_source: &str) -> Result<DtoOfInspectionOfGame, String> {
            Ok(self.inspection.clone())
        }

        fn compile_game(
            &self,
            _content_of_source: &str,
            settings_of_options: &[String],
        ) -> Result<DtoOfCompilationOfGame, String> {
            self.compilations
                .get(&key_of_configuration_for_test(settings_of_options))
                .cloned()
                .unwrap_or_else(|| Err("No mock compilation was configured.".to_owned()))
        }
    }

    fn choice(selection: &str) -> DtoOfChoiceOfOption {
        DtoOfChoiceOfOption {
            tag: selection.to_owned(),
            headings_of_menu: vec![selection.to_owned()],
            selection: selection.to_owned(),
            description: None,
            priority: 0,
            arguments: Vec::new(),
        }
    }

    fn inspection_with_fox_and_geese() -> DtoOfInspectionOfGame {
        let settings = [
            "Start Rules/13 Geese".to_owned(),
            "Start Rules/15 Geese".to_owned(),
            "Start Rules/17 Geese".to_owned(),
        ];
        DtoOfInspectionOfGame {
            metadata_of_game: DtoOfMetadataOfGame {
                name: Some("Fox and Geese".to_owned()),
                count_of_players: Some(2),
                count_of_board_sites: Some(33),
            },
            default_options_in_effect: vec![settings[0].clone()],
            categories_of_options: vec![DtoOfCategoryOfOptions {
                index_of_declaration: 0,
                heading: "Start Rules".to_owned(),
                tag: "Start Rules".to_owned(),
                tags_of_arguments: Vec::new(),
                choices: settings.iter().map(|setting| choice(setting)).collect(),
            }],
            rulesets: vec![
                ruleset(0, "Thirteen Geese", &settings[0]),
                ruleset(1, "Classic", &settings[0]),
            ],
        }
    }

    fn ruleset(index_of_declaration: usize, heading: &str, setting: &str) -> DtoOfRuleset {
        let setting = setting.to_owned();
        DtoOfRuleset {
            index_of_declaration,
            heading: heading.to_owned(),
            priority: 0,
            settings_of_options: vec![setting.clone()],
            all_settings_of_options: vec![vec![setting.clone()]],
            variations: BTreeMap::new(),
            configurations: vec![DtoOfConfigurationOfRuleset {
                index_of_configuration: 0,
                raw_settings_of_options: vec![setting.clone()],
                complete_settings_of_options: vec![setting],
            }],
        }
    }

    fn successful_compilation(setting: &str) -> DtoOfCompilationOfGame {
        DtoOfCompilationOfGame {
            success_of_compilation: true,
            options_of_request: vec![setting.to_owned()],
            options_in_effect: vec![setting.to_owned()],
            metadata_of_game: Some(DtoOfMetadataOfGame {
                name: Some("Fox and Geese".to_owned()),
                count_of_players: Some(2),
                count_of_board_sites: Some(33),
            }),
            diagnostics: Vec::new(),
        }
    }

    fn mock_for_fox_and_geese() -> MockLudiiService {
        let inspection = inspection_with_fox_and_geese();
        let mut compilations = HashMap::new();
        for setting in [
            "Start Rules/13 Geese",
            "Start Rules/15 Geese",
            "Start Rules/17 Geese",
        ] {
            compilations.insert(
                key_of_configuration_for_test(&[setting.to_owned()]),
                Ok(successful_compilation(setting)),
            );
        }
        MockLudiiService {
            inspection,
            compilations,
        }
    }

    fn key_of_configuration_for_test(options: &[String]) -> String {
        let mut options = options.to_vec();
        options.sort();
        options
            .into_iter()
            .map(|option| format!("{}:{option};", option.len()))
            .collect()
    }

    #[test]
    fn fox_and_geese_deduplicates_to_three_variants_and_preserves_all_origins() {
        let service = mock_for_fox_and_geese();
        let catalogue = generate_catalogue_of_variants(
            &service,
            IdOfPrototype::new_v4(),
            "(game \"Fox and Geese\")",
        )
        .unwrap();

        assert_eq!(catalogue.count_of_candidates(), 3);
        assert_eq!(catalogue.count_of_successful_candidates(), 3);
        assert_eq!(catalogue.count_of_failed_candidates(), 0);
        assert_eq!(catalogue.variants().len(), 3);
        assert_eq!(catalogue.inspection().categories_of_options.len(), 1);
        assert_eq!(catalogue.inspection().rulesets.len(), 2);

        let default_variant = catalogue
            .variants()
            .iter()
            .find(|variant| {
                variant.options_in_effect().len() == 1
                    && variant.options_in_effect()[0] == "Start Rules/13 Geese"
            })
            .unwrap();
        assert_eq!(default_variant.origins().len(), 4);
        assert_eq!(
            default_variant.primary_origin(),
            &OriginOfVariant::DefaultGame
        );
        assert_eq!(
            default_variant.name().map(|name| name.as_ref()),
            Some("Thirteen Geese")
        );
        assert_eq!(default_variant.notes().as_ref(), "");
        assert!(default_variant.is_active());

        for option in ["Start Rules/15 Geese", "Start Rules/17 Geese"] {
            let variant = catalogue
                .variants()
                .iter()
                .find(|variant| {
                    variant.options_in_effect().len() == 1
                        && variant.options_in_effect()[0] == option
                })
                .unwrap();
            assert!(!variant.is_active());
            assert!(matches!(
                variant.primary_origin(),
                OriginOfVariant::CartesianCombination { .. }
            ));
        }
    }

    #[test]
    fn ruleset_only_variants_are_active_while_cartesian_only_variants_are_hidden() {
        let mut service = mock_for_fox_and_geese();
        service.inspection.rulesets = vec![ruleset(0, "Tournament Rules", "Start Rules/15 Geese")];

        let catalogue = generate_catalogue_of_variants(
            &service,
            IdOfPrototype::new_v4(),
            "(game \"Fox and Geese\")",
        )
        .unwrap();

        let default_variant = catalogue
            .variants()
            .iter()
            .find(|variant| {
                variant
                    .options_in_effect()
                    .first()
                    .is_some_and(|option| option.as_str() == "Start Rules/13 Geese")
            })
            .unwrap();
        assert_eq!(default_variant.name(), None);
        assert!(default_variant.is_active());

        let ruleset_variant = catalogue
            .variants()
            .iter()
            .find(|variant| {
                variant
                    .options_in_effect()
                    .first()
                    .is_some_and(|option| option.as_str() == "Start Rules/15 Geese")
            })
            .unwrap();
        assert_eq!(
            ruleset_variant.name().map(|name| name.as_ref()),
            Some("Tournament Rules")
        );
        assert!(ruleset_variant.is_active());
        assert!(ruleset_variant.origins().iter().any(|origin| matches!(
            origin,
            OriginOfVariant::Ruleset {
                index_of_declaration: 0,
                index_of_configuration: 0,
                ..
            }
        )));

        let cartesian_only_variant = catalogue
            .variants()
            .iter()
            .find(|variant| {
                variant
                    .options_in_effect()
                    .first()
                    .is_some_and(|option| option.as_str() == "Start Rules/17 Geese")
            })
            .unwrap();
        assert!(!cartesian_only_variant.is_active());
    }

    #[test]
    fn duplicate_ruleset_headings_only_name_the_earliest_sibling_variant() {
        let mut service = mock_for_fox_and_geese();
        service.inspection.rulesets = vec![
            ruleset(0, "Standard Rules", "Start Rules/15 Geese"),
            ruleset(1, "Standard Rules", "Start Rules/17 Geese"),
        ];

        let catalogue = generate_catalogue_of_variants(
            &service,
            IdOfPrototype::new_v4(),
            "(game \"Fox and Geese\")",
        )
        .unwrap();

        let mut named_variants = catalogue
            .variants()
            .iter()
            .filter_map(|variant| variant.name().map(|name| name.as_ref()))
            .collect::<Vec<_>>();
        named_variants.sort_unstable();
        assert_eq!(named_variants, vec!["Standard Rules"]);

        let first_ruleset_variant = catalogue
            .variants()
            .iter()
            .find(|variant| {
                variant
                    .options_in_effect()
                    .first()
                    .is_some_and(|option| option.as_str() == "Start Rules/15 Geese")
            })
            .unwrap();
        assert_eq!(
            first_ruleset_variant.name().map(|name| name.as_ref()),
            Some("Standard Rules")
        );

        let later_ruleset_variant = catalogue
            .variants()
            .iter()
            .find(|variant| {
                variant
                    .options_in_effect()
                    .first()
                    .is_some_and(|option| option.as_str() == "Start Rules/17 Geese")
            })
            .unwrap();
        assert_eq!(later_ruleset_variant.name(), None);

        let default_variant = catalogue
            .variants()
            .iter()
            .find(|variant| variant.origins().contains(&OriginOfVariant::DefaultGame))
            .unwrap();
        assert_eq!(default_variant.name(), None);
        assert!(default_variant.is_active());

        assert!(
            catalogue
                .variants()
                .iter()
                .filter(|variant| {
                    variant
                        .origins()
                        .iter()
                        .any(|origin| matches!(origin, OriginOfVariant::Ruleset { .. }))
                })
                .all(|variant| variant.is_active())
        );
    }

    #[test]
    fn compilation_failure_is_a_diagnostic_and_does_not_stop_later_candidates() {
        let mut service = mock_for_fox_and_geese();
        service.compilations.insert(
            key_of_configuration_for_test(&["Start Rules/15 Geese".to_owned()]),
            Ok(DtoOfCompilationOfGame {
                success_of_compilation: false,
                options_of_request: vec!["Start Rules/15 Geese".to_owned()],
                options_in_effect: Vec::new(),
                metadata_of_game: None,
                diagnostics: vec![DtoOfDiagnosticOfGame {
                    code: "GAME_COMPILATION_FAILED".to_owned(),
                    message: "Invalid configuration".to_owned(),
                    details: Some("test diagnostic".to_owned()),
                }],
            }),
        );

        let catalogue = generate_catalogue_of_variants(
            &service,
            IdOfPrototype::new_v4(),
            "(game \"Fox and Geese\")",
        )
        .unwrap();

        assert_eq!(catalogue.variants().len(), 2);
        assert_eq!(catalogue.count_of_successful_candidates(), 2);
        assert_eq!(catalogue.count_of_failed_candidates(), 1);
        assert!(catalogue.diagnostics().iter().any(|diagnostic| {
            diagnostic.code == "GAME_COMPILATION_FAILED"
                && diagnostic.options_of_request.len() == 1
                && diagnostic.options_of_request[0] == "Start Rules/15 Geese"
        }));
    }

    #[test]
    fn a_candidate_whose_requested_option_is_not_in_effect_is_rejected() {
        let mut service = mock_for_fox_and_geese();
        service.compilations.insert(
            key_of_configuration_for_test(&["Start Rules/15 Geese".to_owned()]),
            Ok(DtoOfCompilationOfGame {
                success_of_compilation: true,
                options_of_request: vec!["Start Rules/15 Geese".to_owned()],
                options_in_effect: vec!["Start Rules/13 Geese".to_owned()],
                metadata_of_game: Some(DtoOfMetadataOfGame {
                    name: Some("Fox and Geese".to_owned()),
                    count_of_players: Some(2),
                    count_of_board_sites: Some(33),
                }),
                diagnostics: Vec::new(),
            }),
        );

        let catalogue = generate_catalogue_of_variants(
            &service,
            IdOfPrototype::new_v4(),
            "(game \"Fox and Geese\")",
        )
        .unwrap();

        assert_eq!(catalogue.count_of_candidates(), 3);
        assert_eq!(catalogue.count_of_successful_candidates(), 2);
        assert_eq!(catalogue.count_of_failed_candidates(), 1);
        assert_eq!(catalogue.variants().len(), 2);
        assert!(catalogue.diagnostics().iter().any(|diagnostic| {
            diagnostic.code == "OPTIONS_NOT_IN_EFFECT"
                && diagnostic.severity == SeverityOfDiagnosticOfVariantCatalogue::Error
                && diagnostic.options_of_request == vec!["Start Rules/15 Geese".to_owned()]
                && diagnostic.details.as_deref().is_some_and(|details| {
                    details.contains("Start Rules/15 Geese")
                        && details.contains("Start Rules/13 Geese")
                })
        }));

        let default_variant = catalogue
            .variants()
            .iter()
            .find(|variant| {
                variant.options_in_effect().len() == 1
                    && variant.options_in_effect()[0] == "Start Rules/13 Geese"
            })
            .unwrap();
        assert!(
            default_variant
                .origins()
                .contains(&OriginOfVariant::DefaultGame)
        );
        assert!(
            !default_variant
                .origins()
                .contains(&OriginOfVariant::CartesianCombination {
                    index_of_combination: 1
                })
        );
    }

    #[test]
    fn an_option_not_in_effect_cannot_claim_the_default_game_origin() {
        let mut service = mock_for_fox_and_geese();
        service.compilations.insert(
            key_of_configuration_for_test(&["Start Rules/15 Geese".to_owned()]),
            Ok(DtoOfCompilationOfGame {
                success_of_compilation: true,
                options_of_request: vec!["Start Rules/15 Geese".to_owned()],
                options_in_effect: vec!["Start Rules/13 Geese".to_owned()],
                metadata_of_game: Some(DtoOfMetadataOfGame {
                    name: Some("Fox and Geese".to_owned()),
                    count_of_players: Some(2),
                    count_of_board_sites: Some(33),
                }),
                diagnostics: Vec::new(),
            }),
        );

        let catalogue = generate_catalogue_of_variants(
            &service,
            IdOfPrototype::new_v4(),
            "(game \"Fox and Geese\")",
        )
        .unwrap();
        let default_variant = catalogue
            .variants()
            .iter()
            .find(|variant| {
                variant.options_in_effect().len() == 1
                    && variant.options_in_effect()[0] == "Start Rules/13 Geese"
            })
            .unwrap();

        assert!(
            default_variant
                .origins()
                .contains(&OriginOfVariant::DefaultGame)
        );
        assert!(
            !default_variant
                .origins()
                .contains(&OriginOfVariant::CartesianCombination {
                    index_of_combination: 1
                })
        );
        assert_eq!(catalogue.count_of_failed_candidates(), 1);
        assert!(!catalogue.is_complete());
    }

    #[test]
    fn game_without_option_categories_compiles_to_one_active_default_variant() {
        let inspection = DtoOfInspectionOfGame {
            metadata_of_game: DtoOfMetadataOfGame {
                name: Some("Tic-Tac-Toe".to_owned()),
                count_of_players: Some(2),
                count_of_board_sites: Some(9),
            },
            default_options_in_effect: Vec::new(),
            categories_of_options: Vec::new(),
            rulesets: Vec::new(),
        };
        let mut compilations = HashMap::new();
        compilations.insert(
            key_of_configuration_for_test(&[]),
            Ok(DtoOfCompilationOfGame {
                success_of_compilation: true,
                options_of_request: Vec::new(),
                options_in_effect: Vec::new(),
                metadata_of_game: Some(inspection.metadata_of_game.clone()),
                diagnostics: Vec::new(),
            }),
        );
        let service = MockLudiiService {
            inspection,
            compilations,
        };

        let catalogue = generate_catalogue_of_variants(
            &service,
            IdOfPrototype::new_v4(),
            "(game \"Tic-Tac-Toe\")",
        )
        .unwrap();

        assert_eq!(catalogue.count_of_candidates(), 1);
        assert_eq!(catalogue.variants().len(), 1);
        assert_eq!(catalogue.variants()[0].name(), None);
        assert!(catalogue.variants()[0].is_active());
        assert!(catalogue.variants()[0].options_in_effect().is_empty());
        assert!(catalogue.is_complete());
    }

    #[test]
    fn a_failed_default_cartesian_candidate_does_not_create_a_synthetic_default_variant() {
        let mut service = mock_for_fox_and_geese();
        service.compilations.insert(
            key_of_configuration_for_test(&["Start Rules/13 Geese".to_owned()]),
            Ok(DtoOfCompilationOfGame {
                success_of_compilation: false,
                options_of_request: vec!["Start Rules/13 Geese".to_owned()],
                options_in_effect: Vec::new(),
                metadata_of_game: None,
                diagnostics: vec![DtoOfDiagnosticOfGame {
                    code: "GAME_COMPILATION_FAILED".to_owned(),
                    message: "The default configuration could not be compiled.".to_owned(),
                    details: None,
                }],
            }),
        );

        let catalogue = generate_catalogue_of_variants(
            &service,
            IdOfPrototype::new_v4(),
            "(game \"Fox and Geese\")",
        )
        .unwrap();
        assert_eq!(catalogue.variants().len(), 2);
        assert!(
            catalogue
                .variants()
                .iter()
                .all(|variant| { !variant.origins().contains(&OriginOfVariant::DefaultGame) })
        );
    }
    #[test]
    fn source_materialization_failure_aborts_catalogue_generation() {
        let mut service = mock_for_fox_and_geese();
        service.compilations.insert(
            key_of_configuration_for_test(&["Start Rules/13 Geese".to_owned()]),
            Ok(DtoOfCompilationOfGame {
                success_of_compilation: false,
                options_of_request: vec!["Start Rules/13 Geese".to_owned()],
                options_in_effect: Vec::new(),
                metadata_of_game: None,
                diagnostics: vec![DtoOfDiagnosticOfGame {
                    code: "SOURCE_MATERIALIZATION_FAILED".to_owned(),
                    message: "The source file could not be created.".to_owned(),
                    details: Some("java.io.IOException".to_owned()),
                }],
            }),
        );

        let result = generate_catalogue_of_variants(
            &service,
            IdOfPrototype::new_v4(),
            "(game \"Fox and Geese\")",
        );

        assert!(matches!(
            result,
            Err(
                super::super::errors::ErrorOfCatalogueOfVariants::FailureOfSourceMaterialization(_)
            )
        ));
    }

    #[test]
    fn json_rpc_failure_aborts_catalogue_generation_instead_of_repeating_timeouts() {
        let mut service = mock_for_fox_and_geese();
        service.compilations.insert(
            key_of_configuration_for_test(&["Start Rules/13 Geese".to_owned()]),
            Err("request timed out".to_owned()),
        );

        let result = generate_catalogue_of_variants(
            &service,
            IdOfPrototype::new_v4(),
            "(game \"Fox and Geese\")",
        );

        assert!(matches!(
            result,
            Err(super::super::errors::ErrorOfCatalogueOfVariants::FailureOfCompilationRequest(_))
        ));
    }
}
