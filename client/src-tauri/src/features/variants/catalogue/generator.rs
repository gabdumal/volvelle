use std::collections::{HashMap, HashSet};

use crate::{
    features::variants::{
        activation::is_active_by_default,
        model::{GameMetadata, Variant, VariantAttributes, VariantOrigin},
    },
    shared::domain::ids::IdOfPrototype,
};

use super::{
    candidates::{configuration_key, generate_compilation_candidates},
    dto::{GameCompilationDto, GameInspectionDto},
    errors::{
        ErrorOfVariantCatalogue, VariantCatalogueDiagnostic, VariantCatalogueDiagnosticSeverity,
    },
    naming::{claim_initial_variant_name, initial_variant_name_order_key},
};

/// Boundary implemented by the persistent Kotlin Ludii sidecar and by test doubles.
pub trait LudiiGameService {
    fn inspect_game(&self, source_content: &str) -> Result<GameInspectionDto, String>;

    fn compile_game(
        &self,
        source_content: &str,
        option_settings: &[String],
    ) -> Result<GameCompilationDto, String>;
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct GeneratedVariantCatalogue {
    id_of_prototype: IdOfPrototype,
    inspection: GameInspectionDto,
    variants: Vec<Variant>,
    diagnostics: Vec<VariantCatalogueDiagnostic>,
    candidate_count: u32,
    successful_candidate_count: u32,
    failed_candidate_count: u32,
}

/// Owned catalogue data for the persistence/application layer.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct GeneratedVariantCatalogueParts {
    pub id_of_prototype: IdOfPrototype,
    pub inspection: GameInspectionDto,
    pub variants: Vec<Variant>,
    pub diagnostics: Vec<VariantCatalogueDiagnostic>,
    pub candidate_count: u32,
    pub successful_candidate_count: u32,
    pub failed_candidate_count: u32,
}

impl GeneratedVariantCatalogue {
    pub fn id_of_prototype(&self) -> &IdOfPrototype {
        &self.id_of_prototype
    }

    pub fn inspection(&self) -> &GameInspectionDto {
        &self.inspection
    }

    pub fn variants(&self) -> &[Variant] {
        &self.variants
    }

    pub fn diagnostics(&self) -> &[VariantCatalogueDiagnostic] {
        &self.diagnostics
    }

    /// Number of unique requested configurations, exported as a TypeScript-safe integer.
    pub fn candidate_count(&self) -> u32 {
        self.candidate_count
    }

    /// Number of successfully compiled candidate configurations.
    pub fn successful_candidate_count(&self) -> u32 {
        self.successful_candidate_count
    }

    /// Number of candidate configurations that failed compilation.
    pub fn failed_candidate_count(&self) -> u32 {
        self.failed_candidate_count
    }

    pub fn is_complete(&self) -> bool {
        self.failed_candidate_count == 0
            && self.diagnostics.iter().all(|diagnostic| {
                diagnostic.severity == VariantCatalogueDiagnosticSeverity::Warning
            })
    }

    pub fn into_parts(self) -> GeneratedVariantCatalogueParts {
        GeneratedVariantCatalogueParts {
            id_of_prototype: self.id_of_prototype,
            inspection: self.inspection,
            variants: self.variants,
            diagnostics: self.diagnostics,
            candidate_count: self.candidate_count,
            successful_candidate_count: self.successful_candidate_count,
            failed_candidate_count: self.failed_candidate_count,
        }
    }
}

#[derive(Debug)]
struct CollectedVariant {
    effective_options: Vec<String>,
    origins: Vec<VariantOrigin>,
    game_metadata: GameMetadata,
}

/// Inspects the source, compiles one unique requested candidate at a time, and
/// builds the deduplicated in-memory Variant catalogue.
///
/// This operation is synchronous because the current `rpc-io` Peer call is blocking.
/// Callers on Tauri's async executor should execute it inside `spawn_blocking`.
pub fn generate_variant_catalogue(
    ludii_service: &impl LudiiGameService,
    id_of_prototype: IdOfPrototype,
    source_content: &str,
) -> Result<GeneratedVariantCatalogue, ErrorOfVariantCatalogue> {
    let inspection = ludii_service
        .inspect_game(source_content)
        .map_err(ErrorOfVariantCatalogue::InspectionFailed)?;

    let candidates = generate_compilation_candidates(&inspection)?;
    let mut diagnostics = Vec::new();
    let candidate_count = u32::try_from(candidates.len())
        .map_err(|_| ErrorOfVariantCatalogue::CandidateSpaceSizeOverflow)?;
    let default_configuration_key = configuration_key(&inspection.default_effective_options);
    let mut default_configuration_matched = false;
    let mut successful_candidate_count = 0;
    let mut failed_candidate_count = 0;
    let mut collected_variants = Vec::<CollectedVariant>::new();
    let mut variant_indices_by_fingerprint = HashMap::<String, usize>::new();

    for candidate in candidates {
        let compilation = ludii_service
            .compile_game(source_content, &candidate.option_settings)
            .map_err(|error| {
                ErrorOfVariantCatalogue::CompilationRequestFailed(format!(
                    "requested options [{}]: {error}",
                    candidate.option_settings.join(", ")
                ))
            })?;

        if !compilation_matches_request(&compilation, &candidate.option_settings) {
            failed_candidate_count += 1;
            diagnostics.push(VariantCatalogueDiagnostic {
                severity: VariantCatalogueDiagnosticSeverity::Error,
                code: "COMPILATION_REQUEST_MISMATCH".to_owned(),
                message: "The Ludii service returned a compilation result for a different requested configuration.".to_owned(),
                details: Some(format!(
                    "Requested by Rust: [{}]; echoed by Kotlin: [{}]",
                    candidate.option_settings.join(", "),
                    compilation.requested_options.join(", ")
                )),
                requested_options: candidate.option_settings,
                origins: candidate.origins,
            });
            continue;
        }

        if let Some(materialization_diagnostic) = compilation
            .diagnostics
            .iter()
            .find(|diagnostic| diagnostic.code == "SOURCE_MATERIALIZATION_FAILED")
        {
            return Err(ErrorOfVariantCatalogue::SourceMaterializationFailed(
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

        if !compilation.successful {
            failed_candidate_count += 1;
            append_compilation_diagnostics(
                &mut diagnostics,
                &compilation,
                &candidate.option_settings,
                &candidate.origins,
            );
            continue;
        }

        if compilation
            .effective_options
            .iter()
            .any(|option| option.trim().is_empty())
        {
            failed_candidate_count += 1;
            diagnostics.push(VariantCatalogueDiagnostic {
                severity: VariantCatalogueDiagnosticSeverity::Error,
                code: "INVALID_EFFECTIVE_OPTIONS".to_owned(),
                message: "Ludii returned a blank effective option selection for a successful compilation.".to_owned(),
                details: Some(format!("Effective options: {:?}", compilation.effective_options)),
                requested_options: candidate.option_settings,
                origins: candidate.origins,
            });
            continue;
        }

        let unapplied_options = candidate
            .option_settings
            .iter()
            .filter(|requested| !compilation.effective_options.contains(requested))
            .cloned()
            .collect::<Vec<_>>();
        if !unapplied_options.is_empty() {
            failed_candidate_count += 1;
            diagnostics.push(VariantCatalogueDiagnostic {
                severity: VariantCatalogueDiagnosticSeverity::Error,
                code: "OPTION_SETTINGS_NOT_APPLIED".to_owned(),
                message:
                    "Ludii compiled the game without applying every requested option selection."
                        .to_owned(),
                details: Some(format!(
                    "Requested but not effective: [{}]; effective options: [{}]",
                    unapplied_options.join(", "),
                    compilation.effective_options.join(", ")
                )),
                requested_options: candidate.option_settings,
                origins: candidate.origins,
            });
            continue;
        }

        successful_candidate_count += 1;

        let mut origins = candidate.origins;
        let is_cartesian_candidate = origins
            .iter()
            .any(|origin| matches!(origin, VariantOrigin::CartesianCombination { .. }));
        if is_cartesian_candidate
            && configuration_key(&compilation.effective_options) == default_configuration_key
        {
            default_configuration_matched = true;
            if !origins.contains(&VariantOrigin::DefaultGame) {
                origins.push(VariantOrigin::DefaultGame);
            }
            origins.sort_by_key(VariantOrigin::precedence_key);
        }

        collect_compiled_variant(
            &mut collected_variants,
            &mut variant_indices_by_fingerprint,
            compilation,
            origins,
            &mut diagnostics,
            &candidate.option_settings,
        )?;
    }

    if !default_configuration_matched {
        diagnostics.push(VariantCatalogueDiagnostic {
            severity: VariantCatalogueDiagnosticSeverity::Error,
            code: "DEFAULT_CONFIGURATION_NOT_IN_CARTESIAN_PRODUCT".to_owned(),
            message: "Ludii's default effective configuration did not match any successfully compiled Cartesian candidate.".to_owned(),
            details: Some(format!(
                "Default effective options: {}",
                inspection.default_effective_options.join(", ")
            )),
            requested_options: inspection.default_effective_options.clone(),
            origins: Vec::new(),
        });
    }

    // Assign imported names in deterministic ruleset declaration order. This
    // is intentionally independent of primary-origin precedence: a default
    // Variant must not steal a heading from an earlier-declared ruleset on a
    // different configuration. Fingerprints break otherwise-equal ties.
    collected_variants.sort_by_key(|collected| {
        let ruleset_name_order = initial_variant_name_order_key(&collected.origins);
        let has_no_ruleset_name = ruleset_name_order.is_none();
        let (ruleset_index, configuration_index) = ruleset_name_order.unwrap_or_default();
        let fingerprint =
            super::super::fingerprint::ConfigurationFingerprint::from_effective_options(
                &collected.effective_options,
            );
        (
            has_no_ruleset_name,
            ruleset_index,
            configuration_index,
            fingerprint.to_string(),
        )
    });

    let mut claimed_name_keys = HashSet::<String>::new();
    let mut variants = collected_variants
        .into_iter()
        .map(|collected| {
            let name = claim_initial_variant_name(&collected.origins, &mut claimed_name_keys);
            let is_active = is_active_by_default(&collected.origins);

            Variant::build(VariantAttributes {
                id_of_prototype,
                name,
                notes: String::new(),
                effective_options: collected.effective_options,
                origins: collected.origins,
                game_metadata: collected.game_metadata,
                is_active,
            })
            .map_err(ErrorOfVariantCatalogue::from)
        })
        .collect::<Result<Vec<_>, _>>()?;

    variants.sort_by_key(|variant| {
        (
            variant.primary_origin().precedence_key(),
            variant.fingerprint().to_string(),
        )
    });

    Ok(GeneratedVariantCatalogue {
        id_of_prototype,
        inspection,
        variants,
        diagnostics,
        candidate_count,
        successful_candidate_count,
        failed_candidate_count,
    })
}

fn compilation_matches_request(
    compilation: &GameCompilationDto,
    requested_options: &[String],
) -> bool {
    configuration_key(&compilation.requested_options) == configuration_key(requested_options)
}

fn append_compilation_diagnostics(
    diagnostics: &mut Vec<VariantCatalogueDiagnostic>,
    compilation: &GameCompilationDto,
    requested_options: &[String],
    origins: &[VariantOrigin],
) {
    if compilation.diagnostics.is_empty() {
        diagnostics.push(VariantCatalogueDiagnostic {
            severity: VariantCatalogueDiagnosticSeverity::Error,
            code: "GAME_COMPILATION_FAILED".to_owned(),
            message: "Ludii could not compile the requested configuration.".to_owned(),
            details: None,
            requested_options: requested_options.to_vec(),
            origins: origins.to_vec(),
        });
        return;
    }

    diagnostics.extend(compilation.diagnostics.iter().cloned().map(|diagnostic| {
        VariantCatalogueDiagnostic::from_game_diagnostic(diagnostic, requested_options, origins)
    }));
}

fn collect_compiled_variant(
    collected_variants: &mut Vec<CollectedVariant>,
    variant_indices_by_fingerprint: &mut HashMap<String, usize>,
    compilation: GameCompilationDto,
    origins: Vec<VariantOrigin>,
    diagnostics: &mut Vec<VariantCatalogueDiagnostic>,
    requested_options: &[String],
) -> Result<(), ErrorOfVariantCatalogue> {
    let fingerprint = super::super::fingerprint::ConfigurationFingerprint::from_effective_options(
        &compilation.effective_options,
    )
    .to_string();
    let game_metadata = compilation
        .game_metadata
        .map(Into::into)
        .unwrap_or_default();

    if let Some(variant_index) = variant_indices_by_fingerprint.get(&fingerprint).copied() {
        let existing_variant = &mut collected_variants[variant_index];
        if canonical_options_key(&existing_variant.effective_options)
            != canonical_options_key(&compilation.effective_options)
        {
            return Err(ErrorOfVariantCatalogue::FingerprintCollision { fingerprint });
        }

        if existing_variant.game_metadata != game_metadata {
            diagnostics.push(VariantCatalogueDiagnostic {
                severity: VariantCatalogueDiagnosticSeverity::Warning,
                code: "EFFECTIVE_CONFIGURATION_METADATA_MISMATCH".to_owned(),
                message: "Equivalent effective configurations returned different Ludii metadata."
                    .to_owned(),
                details: Some(format!(
                    "Existing metadata: {:?}; repeated metadata: {:?}",
                    existing_variant.game_metadata, game_metadata
                )),
                requested_options: requested_options.to_vec(),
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
            .sort_by_key(VariantOrigin::precedence_key);
        return Ok(());
    }

    let variant_index = collected_variants.len();
    collected_variants.push(CollectedVariant {
        effective_options: compilation.effective_options,
        origins,
        game_metadata,
    });
    variant_indices_by_fingerprint.insert(fingerprint, variant_index);
    Ok(())
}

fn canonical_options_key(options: &[String]) -> String {
    configuration_key(options)
}

impl From<super::dto::GameMetadataDto> for GameMetadata {
    fn from(metadata: super::dto::GameMetadataDto) -> Self {
        Self {
            name: metadata.name,
            player_count: metadata.player_count,
            board_site_count: metadata.board_site_count,
        }
    }
}

#[cfg(test)]
mod tests {
    use std::collections::{BTreeMap, HashMap};

    use crate::{
        features::variants::{
            catalogue::{
                GameCompilationDto, GameDiagnosticDto, GameInspectionDto, GameMetadataDto,
                LudiiGameService, OptionCategoryDto, OptionChoiceDto, RulesetConfigurationDto,
                RulesetDto, VariantCatalogueDiagnosticSeverity, generate_variant_catalogue,
            },
            model::VariantOrigin,
        },
        shared::domain::ids::IdOfPrototype,
    };

    #[derive(Clone)]
    struct MockLudiiService {
        inspection: GameInspectionDto,
        compilations: HashMap<String, Result<GameCompilationDto, String>>,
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
            self.compilations
                .get(&configuration_key_for_test(option_settings))
                .cloned()
                .unwrap_or_else(|| Err("No mock compilation was configured.".to_owned()))
        }
    }

    fn choice(selection: &str) -> OptionChoiceDto {
        OptionChoiceDto {
            tag: selection.to_owned(),
            menu_headings: vec![selection.to_owned()],
            selection: selection.to_owned(),
            description: None,
            priority: 0,
            arguments: Vec::new(),
        }
    }

    fn inspection_with_fox_and_geese() -> GameInspectionDto {
        let settings = [
            "Start Rules/13 Geese".to_owned(),
            "Start Rules/15 Geese".to_owned(),
            "Start Rules/17 Geese".to_owned(),
        ];
        GameInspectionDto {
            game_metadata: GameMetadataDto {
                name: Some("Fox and Geese".to_owned()),
                player_count: Some(2),
                board_site_count: Some(33),
            },
            default_effective_options: vec![settings[0].clone()],
            option_categories: vec![OptionCategoryDto {
                declaration_index: 0,
                heading: "Start Rules".to_owned(),
                tag: "Start Rules".to_owned(),
                arg_tags: Vec::new(),
                choices: settings.iter().map(|setting| choice(setting)).collect(),
            }],
            rulesets: vec![
                ruleset(0, "Thirteen Geese", &settings[0]),
                ruleset(1, "Classic", &settings[0]),
            ],
        }
    }

    fn ruleset(declaration_index: usize, heading: &str, setting: &str) -> RulesetDto {
        let setting = setting.to_owned();
        RulesetDto {
            declaration_index,
            heading: heading.to_owned(),
            priority: 0,
            option_settings: vec![setting.clone()],
            all_option_settings: vec![vec![setting.clone()]],
            variations: BTreeMap::new(),
            configurations: vec![RulesetConfigurationDto {
                configuration_index: 0,
                raw_option_settings: vec![setting.clone()],
                complete_option_settings: vec![setting],
            }],
        }
    }

    fn successful_compilation(setting: &str) -> GameCompilationDto {
        GameCompilationDto {
            successful: true,
            requested_options: vec![setting.to_owned()],
            effective_options: vec![setting.to_owned()],
            game_metadata: Some(GameMetadataDto {
                name: Some("Fox and Geese".to_owned()),
                player_count: Some(2),
                board_site_count: Some(33),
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
                configuration_key_for_test(&[setting.to_owned()]),
                Ok(successful_compilation(setting)),
            );
        }
        MockLudiiService {
            inspection,
            compilations,
        }
    }

    fn configuration_key_for_test(options: &[String]) -> String {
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
        let catalogue = generate_variant_catalogue(
            &service,
            IdOfPrototype::new_v4(),
            "(game \"Fox and Geese\")",
        )
        .unwrap();

        assert_eq!(catalogue.candidate_count(), 3);
        assert_eq!(catalogue.successful_candidate_count(), 3);
        assert_eq!(catalogue.failed_candidate_count(), 0);
        assert_eq!(catalogue.variants().len(), 3);
        assert_eq!(catalogue.inspection().option_categories.len(), 1);
        assert_eq!(catalogue.inspection().rulesets.len(), 2);

        let default_variant = catalogue
            .variants()
            .iter()
            .find(|variant| {
                variant.effective_options().len() == 1
                    && variant.effective_options()[0] == "Start Rules/13 Geese"
            })
            .unwrap();
        assert_eq!(default_variant.origins().len(), 4);
        assert_eq!(
            default_variant.primary_origin(),
            &VariantOrigin::DefaultGame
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
                    variant.effective_options().len() == 1
                        && variant.effective_options()[0] == option
                })
                .unwrap();
            assert!(!variant.is_active());
            assert!(matches!(
                variant.primary_origin(),
                VariantOrigin::CartesianCombination { .. }
            ));
        }
    }

    #[test]
    fn ruleset_only_variants_are_active_while_cartesian_only_variants_are_hidden() {
        let mut service = mock_for_fox_and_geese();
        service.inspection.rulesets = vec![ruleset(0, "Tournament Rules", "Start Rules/15 Geese")];

        let catalogue = generate_variant_catalogue(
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
                    .effective_options()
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
                    .effective_options()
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
            VariantOrigin::Ruleset {
                ruleset_declaration_index: 0,
                configuration_index: 0,
                ..
            }
        )));

        let cartesian_only_variant = catalogue
            .variants()
            .iter()
            .find(|variant| {
                variant
                    .effective_options()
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

        let catalogue = generate_variant_catalogue(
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
                    .effective_options()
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
                    .effective_options()
                    .first()
                    .is_some_and(|option| option.as_str() == "Start Rules/17 Geese")
            })
            .unwrap();
        assert_eq!(later_ruleset_variant.name(), None);

        let default_variant = catalogue
            .variants()
            .iter()
            .find(|variant| variant.origins().contains(&VariantOrigin::DefaultGame))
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
                        .any(|origin| matches!(origin, VariantOrigin::Ruleset { .. }))
                })
                .all(|variant| variant.is_active())
        );
    }

    #[test]
    fn compilation_failure_is_a_diagnostic_and_does_not_stop_later_candidates() {
        let mut service = mock_for_fox_and_geese();
        service.compilations.insert(
            configuration_key_for_test(&["Start Rules/15 Geese".to_owned()]),
            Ok(GameCompilationDto {
                successful: false,
                requested_options: vec!["Start Rules/15 Geese".to_owned()],
                effective_options: Vec::new(),
                game_metadata: None,
                diagnostics: vec![GameDiagnosticDto {
                    code: "GAME_COMPILATION_FAILED".to_owned(),
                    message: "Invalid configuration".to_owned(),
                    details: Some("test diagnostic".to_owned()),
                }],
            }),
        );

        let catalogue = generate_variant_catalogue(
            &service,
            IdOfPrototype::new_v4(),
            "(game \"Fox and Geese\")",
        )
        .unwrap();

        assert_eq!(catalogue.variants().len(), 2);
        assert_eq!(catalogue.successful_candidate_count(), 2);
        assert_eq!(catalogue.failed_candidate_count(), 1);
        assert!(catalogue.diagnostics().iter().any(|diagnostic| {
            diagnostic.code == "GAME_COMPILATION_FAILED"
                && diagnostic.requested_options.len() == 1
                && diagnostic.requested_options[0] == "Start Rules/15 Geese"
        }));
    }

    #[test]
    fn a_candidate_whose_requested_option_is_not_effective_is_rejected() {
        let mut service = mock_for_fox_and_geese();
        service.compilations.insert(
            configuration_key_for_test(&["Start Rules/15 Geese".to_owned()]),
            Ok(GameCompilationDto {
                successful: true,
                requested_options: vec!["Start Rules/15 Geese".to_owned()],
                effective_options: vec!["Start Rules/13 Geese".to_owned()],
                game_metadata: Some(GameMetadataDto {
                    name: Some("Fox and Geese".to_owned()),
                    player_count: Some(2),
                    board_site_count: Some(33),
                }),
                diagnostics: Vec::new(),
            }),
        );

        let catalogue = generate_variant_catalogue(
            &service,
            IdOfPrototype::new_v4(),
            "(game \"Fox and Geese\")",
        )
        .unwrap();

        assert_eq!(catalogue.candidate_count(), 3);
        assert_eq!(catalogue.successful_candidate_count(), 2);
        assert_eq!(catalogue.failed_candidate_count(), 1);
        assert_eq!(catalogue.variants().len(), 2);
        assert!(catalogue.diagnostics().iter().any(|diagnostic| {
            diagnostic.code == "OPTION_SETTINGS_NOT_APPLIED"
                && diagnostic.severity == VariantCatalogueDiagnosticSeverity::Error
                && diagnostic.requested_options == vec!["Start Rules/15 Geese".to_owned()]
                && diagnostic.details.as_deref().is_some_and(|details| {
                    details.contains("Start Rules/15 Geese")
                        && details.contains("Start Rules/13 Geese")
                })
        }));

        let default_variant = catalogue
            .variants()
            .iter()
            .find(|variant| {
                variant.effective_options().len() == 1
                    && variant.effective_options()[0] == "Start Rules/13 Geese"
            })
            .unwrap();
        assert!(
            default_variant
                .origins()
                .contains(&VariantOrigin::DefaultGame)
        );
        assert!(
            !default_variant
                .origins()
                .contains(&VariantOrigin::CartesianCombination {
                    combination_index: 1
                })
        );
    }

    #[test]
    fn an_unapplied_option_cannot_claim_the_default_game_origin() {
        let mut service = mock_for_fox_and_geese();
        service.compilations.insert(
            configuration_key_for_test(&["Start Rules/15 Geese".to_owned()]),
            Ok(GameCompilationDto {
                successful: true,
                requested_options: vec!["Start Rules/15 Geese".to_owned()],
                effective_options: vec!["Start Rules/13 Geese".to_owned()],
                game_metadata: Some(GameMetadataDto {
                    name: Some("Fox and Geese".to_owned()),
                    player_count: Some(2),
                    board_site_count: Some(33),
                }),
                diagnostics: Vec::new(),
            }),
        );

        let catalogue = generate_variant_catalogue(
            &service,
            IdOfPrototype::new_v4(),
            "(game \"Fox and Geese\")",
        )
        .unwrap();
        let default_variant = catalogue
            .variants()
            .iter()
            .find(|variant| {
                variant.effective_options().len() == 1
                    && variant.effective_options()[0] == "Start Rules/13 Geese"
            })
            .unwrap();

        assert!(
            default_variant
                .origins()
                .contains(&VariantOrigin::DefaultGame)
        );
        assert!(
            !default_variant
                .origins()
                .contains(&VariantOrigin::CartesianCombination {
                    combination_index: 1
                })
        );
        assert_eq!(catalogue.failed_candidate_count(), 1);
        assert!(!catalogue.is_complete());
    }

    #[test]
    fn game_without_option_categories_compiles_to_one_active_default_variant() {
        let inspection = GameInspectionDto {
            game_metadata: GameMetadataDto {
                name: Some("Tic-Tac-Toe".to_owned()),
                player_count: Some(2),
                board_site_count: Some(9),
            },
            default_effective_options: Vec::new(),
            option_categories: Vec::new(),
            rulesets: Vec::new(),
        };
        let mut compilations = HashMap::new();
        compilations.insert(
            configuration_key_for_test(&[]),
            Ok(GameCompilationDto {
                successful: true,
                requested_options: Vec::new(),
                effective_options: Vec::new(),
                game_metadata: Some(inspection.game_metadata.clone()),
                diagnostics: Vec::new(),
            }),
        );
        let service = MockLudiiService {
            inspection,
            compilations,
        };

        let catalogue =
            generate_variant_catalogue(&service, IdOfPrototype::new_v4(), "(game \"Tic-Tac-Toe\")")
                .unwrap();

        assert_eq!(catalogue.candidate_count(), 1);
        assert_eq!(catalogue.variants().len(), 1);
        assert_eq!(catalogue.variants()[0].name(), None);
        assert!(catalogue.variants()[0].is_active());
        assert!(catalogue.variants()[0].effective_options().is_empty());
        assert!(catalogue.is_complete());
    }

    #[test]
    fn a_failed_default_cartesian_candidate_does_not_create_a_synthetic_default_variant() {
        let mut service = mock_for_fox_and_geese();
        service.compilations.insert(
            configuration_key_for_test(&["Start Rules/13 Geese".to_owned()]),
            Ok(GameCompilationDto {
                successful: false,
                requested_options: vec!["Start Rules/13 Geese".to_owned()],
                effective_options: Vec::new(),
                game_metadata: None,
                diagnostics: vec![GameDiagnosticDto {
                    code: "GAME_COMPILATION_FAILED".to_owned(),
                    message: "The default configuration could not be compiled.".to_owned(),
                    details: None,
                }],
            }),
        );

        let catalogue = generate_variant_catalogue(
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
                .all(|variant| { !variant.origins().contains(&VariantOrigin::DefaultGame) })
        );
    }
    #[test]
    fn source_materialization_failure_aborts_catalogue_generation() {
        let mut service = mock_for_fox_and_geese();
        service.compilations.insert(
            configuration_key_for_test(&["Start Rules/13 Geese".to_owned()]),
            Ok(GameCompilationDto {
                successful: false,
                requested_options: vec!["Start Rules/13 Geese".to_owned()],
                effective_options: Vec::new(),
                game_metadata: None,
                diagnostics: vec![GameDiagnosticDto {
                    code: "SOURCE_MATERIALIZATION_FAILED".to_owned(),
                    message: "The source file could not be created.".to_owned(),
                    details: Some("java.io.IOException".to_owned()),
                }],
            }),
        );

        let result = generate_variant_catalogue(
            &service,
            IdOfPrototype::new_v4(),
            "(game \"Fox and Geese\")",
        );

        assert!(matches!(
            result,
            Err(super::super::errors::ErrorOfVariantCatalogue::SourceMaterializationFailed(_))
        ));
    }

    #[test]
    fn json_rpc_failure_aborts_catalogue_generation_instead_of_repeating_timeouts() {
        let mut service = mock_for_fox_and_geese();
        service.compilations.insert(
            configuration_key_for_test(&["Start Rules/13 Geese".to_owned()]),
            Err("request timed out".to_owned()),
        );

        let result = generate_variant_catalogue(
            &service,
            IdOfPrototype::new_v4(),
            "(game \"Fox and Geese\")",
        );

        assert!(matches!(
            result,
            Err(super::super::errors::ErrorOfVariantCatalogue::CompilationRequestFailed(_))
        ));
    }
}
