use std::collections::HashMap;

use crate::{
    features::variants::{
        inspection::{InspectionOfPrototype, OptionSelection, OriginOfVariant},
        model::{AttributesOfVariant, Variant},
    },
    shared::domain::ids::IdOfPrototype,
};

use super::{
    dto::{ResponseOfLudiiGameCompilation, ResponseOfLudiiGameInspection},
    errors::{
        DiagnosticOfAutomaticVariantMaterialization, ErrorOfAutomaticVariantMaterialization,
        SeverityOfAutomaticVariantMaterializationDiagnostic,
    },
};

/// Boundary implemented by the persistent Kotlin Ludii sidecar and by test doubles.
pub trait ServiceForLudiiGame {
    fn inspect_game(
        &self,
        content_of_source: &str,
    ) -> Result<ResponseOfLudiiGameInspection, String>;

    fn compile_game(
        &self,
        content_of_source: &str,
        settings_of_options: &[String],
    ) -> Result<ResponseOfLudiiGameCompilation, String>;
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ResultOfAutomaticVariantMaterialization {
    id_of_prototype: IdOfPrototype,
    inspection: InspectionOfPrototype,
    variants: Vec<Variant>,
    diagnostics: Vec<DiagnosticOfAutomaticVariantMaterialization>,
    count_of_candidates: u32,
    count_of_successful_candidates: u32,
    count_of_failed_candidates: u32,
}

/// Owned immutable inspection and automatically compiled base variants.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct PartsOfAutomaticVariantMaterialization {
    pub id_of_prototype: IdOfPrototype,
    pub inspection: InspectionOfPrototype,
    pub variants: Vec<Variant>,
    pub diagnostics: Vec<DiagnosticOfAutomaticVariantMaterialization>,
    pub count_of_candidates: u32,
    pub count_of_successful_candidates: u32,
    pub count_of_failed_candidates: u32,
}

impl ResultOfAutomaticVariantMaterialization {
    pub fn id_of_prototype(&self) -> &IdOfPrototype {
        &self.id_of_prototype
    }

    pub fn inspection(&self) -> &InspectionOfPrototype {
        &self.inspection
    }

    pub fn variants(&self) -> &[Variant] {
        &self.variants
    }

    pub fn diagnostics(&self) -> &[DiagnosticOfAutomaticVariantMaterialization] {
        &self.diagnostics
    }

    pub fn count_of_candidates(&self) -> u32 {
        self.count_of_candidates
    }

    pub fn count_of_successful_candidates(&self) -> u32 {
        self.count_of_successful_candidates
    }

    pub fn count_of_failed_candidates(&self) -> u32 {
        self.count_of_failed_candidates
    }

    pub fn is_complete(&self) -> bool {
        self.count_of_failed_candidates == 0
            && self.diagnostics.iter().all(|diagnostic| {
                diagnostic.severity == SeverityOfAutomaticVariantMaterializationDiagnostic::Warning
            })
    }

    pub fn into_parts(self) -> PartsOfAutomaticVariantMaterialization {
        PartsOfAutomaticVariantMaterialization {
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

#[derive(Debug, Clone)]
struct CandidateForBaseConfiguration {
    selections: Vec<OptionSelection>,
    settings_of_options: Vec<String>,
}

/// Inspects the source and compiles only the default configuration and each
/// named Origin Definition's base configuration. Variation products are never
/// expanded here; users can create additional complete selections explicitly.
pub fn materialize_automatic_variants(
    ludii_service: &impl ServiceForLudiiGame,
    id_of_prototype: IdOfPrototype,
    content_of_source: &str,
) -> Result<ResultOfAutomaticVariantMaterialization, ErrorOfAutomaticVariantMaterialization> {
    let inspected_by_ludii = ludii_service
        .inspect_game(content_of_source)
        .map_err(ErrorOfAutomaticVariantMaterialization::FailureOfInspection)?;
    let inspection =
        InspectionOfPrototype::from_ludii_inspection(id_of_prototype, &inspected_by_ludii)
            .map_err(|error| {
                ErrorOfAutomaticVariantMaterialization::InvalidInspection(error.to_string())
            })?;

    let candidates = base_configurations(&inspection)?;
    let count_of_candidates = u32::try_from(candidates.len())
        .map_err(|_| ErrorOfAutomaticVariantMaterialization::OverflowOfCandidateSpaceSize)?;
    let mut count_of_successful_candidates = 0_u32;
    let mut count_of_failed_candidates = 0_u32;
    let mut diagnostics = Vec::new();
    let mut variants: Vec<Variant> = Vec::new();
    let mut indices_by_fingerprint = HashMap::<String, usize>::new();

    for candidate in candidates {
        let origins = inspection.all_matching_origins(&candidate.selections);
        let compilation =
            match ludii_service.compile_game(content_of_source, &candidate.settings_of_options) {
                Ok(compilation) => compilation,
                Err(error) => {
                    count_of_failed_candidates += 1;
                    diagnostics.push(diagnostic(
                        "COMPILATION_REQUEST_FAILED",
                        "The Ludii service could not process this automatic base configuration.",
                        Some(format!(
                            "Requested options [{}]: {error}",
                            candidate.settings_of_options.join(", ")
                        )),
                        &candidate.settings_of_options,
                        &origins,
                    ));
                    continue;
                }
            };

        if !compilation_matches_request(&compilation, &candidate.settings_of_options) {
            count_of_failed_candidates += 1;
            diagnostics.push(diagnostic(
                "COMPILATION_REQUEST_MISMATCH",
                "The Ludii service returned a compilation result for a different requested configuration.",
                Some(format!(
                    "Requested by Rust: [{}]; echoed by Kotlin: [{}]",
                    candidate.settings_of_options.join(", "),
                    compilation.options_of_request.join(", ")
                )),
                &candidate.settings_of_options,
                &origins,
            ));
            continue;
        }

        if let Some(materialization_diagnostic) = compilation
            .diagnostics
            .iter()
            .find(|item| item.code == "SOURCE_MATERIALIZATION_FAILED")
        {
            count_of_failed_candidates += 1;
            diagnostics.push(diagnostic(
                "SOURCE_MATERIALIZATION_FAILED",
                &materialization_diagnostic.message,
                materialization_diagnostic.details.clone(),
                &candidate.settings_of_options,
                &origins,
            ));
            continue;
        }

        if !compilation.success_of_compilation {
            count_of_failed_candidates += 1;
            append_compilation_diagnostics(
                &mut diagnostics,
                &compilation,
                &candidate.settings_of_options,
                &origins,
            );
            continue;
        }

        if compilation
            .options_in_effect
            .iter()
            .any(|setting| setting.trim().is_empty())
        {
            count_of_failed_candidates += 1;
            diagnostics.push(diagnostic(
                "INVALID_OPTIONS_IN_EFFECT",
                "Ludii returned a blank option selection for a successful compilation.",
                Some(format!(
                    "Options in effect: {:?}",
                    compilation.options_in_effect
                )),
                &candidate.settings_of_options,
                &origins,
            ));
            continue;
        }

        let selections_in_effect = match inspection
            .selections_for_settings(&compilation.options_in_effect)
        {
            Ok(selections) => selections,
            Err(error) => {
                count_of_failed_candidates += 1;
                diagnostics.push(diagnostic(
                    "INVALID_OPTIONS_IN_EFFECT",
                    "Ludii compiled a configuration that does not map to exactly one declared item per option category.",
                    Some(error.to_string()),
                    &candidate.settings_of_options,
                    &origins,
                ));
                continue;
            }
        };
        if selections_in_effect != candidate.selections {
            count_of_failed_candidates += 1;
            diagnostics.push(diagnostic(
                "OPTIONS_NOT_IN_EFFECT",
                "Ludii compiled the game without applying the submitted option-item selections.",
                Some(format!(
                    "Requested: [{}]; effective: [{}]",
                    candidate.settings_of_options.join(", "),
                    compilation.options_in_effect.join(", ")
                )),
                &candidate.settings_of_options,
                &origins,
            ));
            continue;
        }

        count_of_successful_candidates += 1;
        let metadata_of_game = compilation
            .metadata_of_game
            .clone()
            .unwrap_or_default()
            .into();
        let fingerprint =
            crate::features::variants::fingerprint::FingerprintOfConfiguration::from_options_in_effect(
                &compilation.options_in_effect,
            )
            .to_string();

        if let Some(index) = indices_by_fingerprint.get(&fingerprint).copied() {
            if variants[index].option_selections() != candidate.selections.as_slice() {
                return Err(
                    ErrorOfAutomaticVariantMaterialization::CollisionOfFingerprints { fingerprint },
                );
            }
            continue;
        }

        let variant = Variant::build(AttributesOfVariant {
            id_of_prototype,
            name: None,
            notes: String::new(),
            options_in_effect: compilation.options_in_effect,
            option_selections: candidate.selections,
            origins,
            metadata_of_game,
            is_active: true,
        })
        .map_err(ErrorOfAutomaticVariantMaterialization::from)?;

        indices_by_fingerprint.insert(fingerprint, variants.len());
        variants.push(variant);
    }

    variants.sort_by_key(|variant| variant.fingerprint().to_string());

    Ok(ResultOfAutomaticVariantMaterialization {
        id_of_prototype,
        inspection,
        variants,
        diagnostics,
        count_of_candidates,
        count_of_successful_candidates,
        count_of_failed_candidates,
    })
}

fn base_configurations(
    inspection: &InspectionOfPrototype,
) -> Result<Vec<CandidateForBaseConfiguration>, ErrorOfAutomaticVariantMaterialization> {
    let mut candidates = Vec::<CandidateForBaseConfiguration>::new();
    let mut indices_by_key = HashMap::<String, usize>::new();
    for origin in &inspection.origin_definitions {
        let selections = inspection.base_configuration_of_origin(origin);
        let settings_of_options =
            inspection
                .settings_of_selection(&selections)
                .map_err(|error| {
                    ErrorOfAutomaticVariantMaterialization::InvalidInspection(error.to_string())
                })?;
        let key = key_of_selections(&selections);
        if indices_by_key.contains_key(&key) {
            continue;
        }
        indices_by_key.insert(key, candidates.len());
        candidates.push(CandidateForBaseConfiguration {
            selections,
            settings_of_options,
        });
    }
    Ok(candidates)
}

fn key_of_selections(selections: &[OptionSelection]) -> String {
    let mut keys = selections
        .iter()
        .map(|selection| {
            format!(
                "{}:{}",
                selection.id_of_option_category, selection.id_of_option_item
            )
        })
        .collect::<Vec<_>>();
    keys.sort();
    keys.into_iter()
        .map(|key| format!("{}:{key};", key.len()))
        .collect()
}

fn compilation_matches_request(
    compilation: &ResponseOfLudiiGameCompilation,
    options_of_request: &[String],
) -> bool {
    key_of_settings(&compilation.options_of_request) == key_of_settings(options_of_request)
}

fn key_of_settings(settings: &[String]) -> String {
    let mut settings = settings.to_vec();
    settings.sort();
    settings
        .into_iter()
        .map(|setting| format!("{}:{setting};", setting.len()))
        .collect()
}

fn append_compilation_diagnostics(
    diagnostics: &mut Vec<DiagnosticOfAutomaticVariantMaterialization>,
    compilation: &ResponseOfLudiiGameCompilation,
    options_of_request: &[String],
    origins: &[OriginOfVariant],
) {
    if compilation.diagnostics.is_empty() {
        diagnostics.push(diagnostic(
            "GAME_COMPILATION_FAILED",
            "Ludii could not compile the requested configuration.",
            None,
            options_of_request,
            origins,
        ));
        return;
    }

    diagnostics.extend(compilation.diagnostics.iter().cloned().map(|item| {
        DiagnosticOfAutomaticVariantMaterialization::from_diagnostic_of_game(
            item,
            options_of_request,
            origins,
        )
    }));
}

fn diagnostic(
    code: &str,
    message: &str,
    details: Option<String>,
    options_of_request: &[String],
    origins: &[OriginOfVariant],
) -> DiagnosticOfAutomaticVariantMaterialization {
    DiagnosticOfAutomaticVariantMaterialization {
        severity: SeverityOfAutomaticVariantMaterializationDiagnostic::Error,
        code: code.to_owned(),
        message: message.to_owned(),
        details,
        options_of_request: options_of_request.to_vec(),
        origins: origins.to_vec(),
    }
}

#[cfg(test)]
mod tests {
    use crate::{
        features::variants::{
            inspection::KindOfOriginDefinition,
            materialization::{
                CategoryOfOriginDefinitionInLudiiInspection, GameDiagnostic, GameMetadata,
                KindOfOriginDefinitionInLudiiInspection, OptionCategory, OptionChoice,
                OriginDefinitionInLudiiInspection, ResponseOfLudiiGameCompilation,
                ResponseOfLudiiGameInspection, SelectionModeOfOriginDefinitionInLudiiInspection,
                ServiceForLudiiGame, materialize_automatic_variants,
            },
        },
        shared::domain::ids::IdOfPrototype,
    };

    use super::key_of_settings;

    #[derive(Clone)]
    struct MockLudiiService {
        inspection: ResponseOfLudiiGameInspection,
        failures: Vec<String>,
        request_error: bool,
    }

    impl ServiceForLudiiGame for MockLudiiService {
        fn inspect_game(
            &self,
            _content_of_source: &str,
        ) -> Result<ResponseOfLudiiGameInspection, String> {
            Ok(self.inspection.clone())
        }

        fn compile_game(
            &self,
            _content_of_source: &str,
            settings_of_options: &[String],
        ) -> Result<ResponseOfLudiiGameCompilation, String> {
            if self.request_error {
                return Err("Mock compilation transport failure".to_owned());
            }
            if self.failures.iter().any(|failed| {
                key_of_settings(std::slice::from_ref(failed))
                    == key_of_settings(settings_of_options)
            }) {
                return Ok(ResponseOfLudiiGameCompilation {
                    success_of_compilation: false,
                    options_of_request: settings_of_options.to_vec(),
                    options_in_effect: Vec::new(),
                    metadata_of_game: None,
                    diagnostics: vec![GameDiagnostic {
                        code: "GAME_COMPILATION_FAILED".to_owned(),
                        message: "Mock compilation failed".to_owned(),
                        details: None,
                    }],
                });
            }
            Ok(ResponseOfLudiiGameCompilation {
                success_of_compilation: true,
                options_of_request: settings_of_options.to_vec(),
                options_in_effect: settings_of_options.to_vec(),
                metadata_of_game: Some(GameMetadata {
                    name: Some("Test".to_owned()),
                    count_of_players: Some(2),
                    count_of_board_sites: Some(9),
                }),
                diagnostics: Vec::new(),
            })
        }
    }

    fn inspection() -> ResponseOfLudiiGameInspection {
        let category = OptionCategory {
            index_of_declaration: 0,
            heading: "Board Size".to_owned(),
            tag: "Board".to_owned(),
            tags_of_arguments: vec!["size".to_owned()],
            choices: vec![
                OptionChoice {
                    headings_of_menu: vec!["7".to_owned()],
                    selection: "Board Size/7".to_owned(),
                    description: None,
                    priority: 1,
                    arguments: Vec::new(),
                },
                OptionChoice {
                    headings_of_menu: vec!["8".to_owned()],
                    selection: "Board Size/8".to_owned(),
                    description: None,
                    priority: 0,
                    arguments: Vec::new(),
                },
            ],
        };
        let origin =
            |kind: KindOfOriginDefinitionInLudiiInspection,
             name: &str,
             index: usize,
             mode: SelectionModeOfOriginDefinitionInLudiiInspection,
             base: &str,
             selections: Vec<String>| OriginDefinitionInLudiiInspection {
                kind,
                display_name: name.to_owned(),
                index_of_declaration: index,
                priority: 0,
                categories: vec![CategoryOfOriginDefinitionInLudiiInspection {
                    heading_of_option_category: "Board Size".to_owned(),
                    selection_mode: mode,
                    selection_of_base: base.to_owned(),
                    selections,
                }],
            };
        ResponseOfLudiiGameInspection {
            metadata_of_game: GameMetadata {
                name: Some("Test".to_owned()),
                count_of_players: Some(2),
                count_of_board_sites: Some(9),
            },
            default_options_in_effect: vec!["Board Size/7".to_owned()],
            categories_of_options: vec![category],
            origin_definitions: vec![
                origin(
                    KindOfOriginDefinitionInLudiiInspection::DefaultGame,
                    "Default Game",
                    0,
                    SelectionModeOfOriginDefinitionInLudiiInspection::Fixed,
                    "Board Size/7",
                    vec!["Board Size/7".to_owned()],
                ),
                origin(
                    KindOfOriginDefinitionInLudiiInspection::Ruleset,
                    "Small",
                    1,
                    SelectionModeOfOriginDefinitionInLudiiInspection::Variation,
                    "Board Size/7",
                    vec!["Board Size/7".to_owned(), "Board Size/8".to_owned()],
                ),
                origin(
                    KindOfOriginDefinitionInLudiiInspection::Ruleset,
                    "Large",
                    2,
                    SelectionModeOfOriginDefinitionInLudiiInspection::Fixed,
                    "Board Size/8",
                    vec!["Board Size/8".to_owned()],
                ),
            ],
        }
    }

    #[test]
    fn only_default_and_ruleset_base_configurations_are_compiled_and_deduplicated() {
        let service = MockLudiiService {
            inspection: inspection(),
            failures: Vec::new(),
            request_error: false,
        };
        let materialization =
            materialize_automatic_variants(&service, IdOfPrototype::new_v4(), "(game \"Test\")")
                .unwrap();
        assert_eq!(materialization.count_of_candidates(), 2);
        assert_eq!(materialization.count_of_successful_candidates(), 2);
        assert_eq!(materialization.count_of_failed_candidates(), 0);
        assert_eq!(materialization.variants().len(), 2);
        let default = materialization
            .variants()
            .iter()
            .find(|variant| variant.options_in_effect() == ["Board Size/7"])
            .unwrap();
        assert_eq!(default.origins().len(), 2);
        assert!(
            default
                .origins()
                .iter()
                .any(|origin| origin.kind == KindOfOriginDefinition::DefaultGame)
        );
        assert!(
            default
                .origins()
                .iter()
                .any(|origin| origin.display_name == "Small")
        );
        assert_eq!(materialization.inspection().origin_definitions.len(), 3);
    }

    #[test]
    fn prototype_inspection_survives_when_the_compilation_service_request_fails() {
        let service = MockLudiiService {
            inspection: inspection(),
            failures: Vec::new(),
            request_error: true,
        };
        let materialization =
            materialize_automatic_variants(&service, IdOfPrototype::new_v4(), "(game \"Test\")")
                .unwrap();
        assert!(materialization.variants().is_empty());
        assert_eq!(materialization.inspection().origin_definitions.len(), 3);
        assert_eq!(materialization.count_of_failed_candidates(), 2);
        assert!(
            materialization
                .diagnostics()
                .iter()
                .all(|diagnostic| diagnostic.code == "COMPILATION_REQUEST_FAILED")
        );
    }

    #[test]
    fn prototype_inspection_survives_when_all_automatic_base_compilations_fail() {
        let service = MockLudiiService {
            inspection: inspection(),
            failures: vec!["Board Size/7".to_owned(), "Board Size/8".to_owned()],
            request_error: false,
        };
        let materialization =
            materialize_automatic_variants(&service, IdOfPrototype::new_v4(), "(game \"Test\")")
                .unwrap();
        assert!(materialization.variants().is_empty());
        assert_eq!(materialization.inspection().origin_definitions.len(), 3);
        assert_eq!(materialization.count_of_failed_candidates(), 2);
    }
}
