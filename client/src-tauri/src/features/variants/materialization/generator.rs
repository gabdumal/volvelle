use std::collections::HashMap;

use crate::{
    features::variants::{
        fingerprint::FingerprintOfConfiguration,
        inspection::{InspectionOfPrototype, OptionSelection},
        materialization::SelectionOfOption,
        model::{AttributesOfVariant, Variant},
    },
    shared::domain::ids::IdOfPrototype,
};

use super::{
    dto::{ResponseOfLudiiGameCompilation, ResponseOfLudiiGameInspection},
    errors::ErrorOfAutomaticVariantMaterialization,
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
        selections: &[SelectionOfOption],
    ) -> Result<ResponseOfLudiiGameCompilation, String>;
}

/// Inspection and successfully compiled automatic base Variants persisted with a Prototype.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct PartsOfAutomaticVariantMaterialization {
    pub id_of_prototype: IdOfPrototype,
    pub inspection: InspectionOfPrototype,
    pub variants: Vec<Variant>,
}

#[derive(Debug, Clone)]
struct CandidateForBaseConfiguration {
    selections: Vec<OptionSelection>,
    selections_for_ludii: Vec<SelectionOfOption>,
}

/// Compiles only each Origin's base configuration. Variation products are never expanded.
pub fn materialize_automatic_variants(
    ludii_service: &impl ServiceForLudiiGame,
    id_of_prototype: IdOfPrototype,
    content_of_source: &str,
) -> Result<PartsOfAutomaticVariantMaterialization, ErrorOfAutomaticVariantMaterialization> {
    let inspected_by_ludii = ludii_service
        .inspect_game(content_of_source)
        .map_err(ErrorOfAutomaticVariantMaterialization::FailureOfInspection)?;
    let inspection =
        InspectionOfPrototype::from_ludii_inspection(id_of_prototype, &inspected_by_ludii)
            .map_err(|error| {
                ErrorOfAutomaticVariantMaterialization::InvalidInspection(error.to_string())
            })?;

    let candidates = base_configurations(&inspection)?;
    let mut variants: Vec<Variant> = Vec::new();
    let mut indices_by_fingerprint = HashMap::<String, usize>::new();

    for candidate in candidates {
        let origins = inspection.all_matching_origins(&candidate.selections);
        let compilation =
            match ludii_service.compile_game(content_of_source, &candidate.selections_for_ludii) {
                Ok(compilation) => compilation,
                Err(error) => {
                    warn_of_failed_base_configuration(
                        "COMPILATION_REQUEST_FAILED",
                        "The Ludii service could not process this automatic base configuration.",
                        Some(error),
                        &candidate.selections_for_ludii,
                        &origins,
                    );
                    continue;
                }
            };

        if let Some(diagnostic) = compilation
            .diagnostics
            .iter()
            .find(|item| item.code == "SOURCE_MATERIALIZATION_FAILED")
        {
            warn_of_failed_base_configuration(
                &diagnostic.code,
                &diagnostic.message,
                diagnostic.details.clone(),
                &candidate.selections_for_ludii,
                &origins,
            );
            continue;
        }
        if !compilation.success_of_compilation {
            if compilation.diagnostics.is_empty() {
                warn_of_failed_base_configuration(
                    "GAME_COMPILATION_FAILED",
                    "Ludii could not compile the requested configuration.",
                    None,
                    &candidate.selections_for_ludii,
                    &origins,
                );
            } else {
                for diagnostic in &compilation.diagnostics {
                    warn_of_failed_base_configuration(
                        &diagnostic.code,
                        &diagnostic.message,
                        diagnostic.details.clone(),
                        &candidate.selections_for_ludii,
                        &origins,
                    );
                }
            }
            continue;
        }

        let fingerprint =
            FingerprintOfConfiguration::from_selections(&candidate.selections).to_string();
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
            option_selections: candidate.selections,
            origins,
            is_active: true,
        })
        .map_err(ErrorOfAutomaticVariantMaterialization::from)?;

        indices_by_fingerprint.insert(fingerprint, variants.len());
        variants.push(variant);
    }

    variants.sort_by_key(|variant| variant.fingerprint().to_string());
    Ok(PartsOfAutomaticVariantMaterialization {
        id_of_prototype,
        inspection,
        variants,
    })
}

fn base_configurations(
    inspection: &InspectionOfPrototype,
) -> Result<Vec<CandidateForBaseConfiguration>, ErrorOfAutomaticVariantMaterialization> {
    let mut candidates = Vec::<CandidateForBaseConfiguration>::new();
    let mut indices_by_key = HashMap::<String, usize>::new();
    for origin in &inspection.origin_definitions {
        let selections = inspection.base_configuration_of_origin(origin);
        let selections_for_ludii =
            inspection
                .selections_for_ludii(&selections)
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
            selections_for_ludii,
        });
    }
    Ok(candidates)
}

fn key_of_selections(selections: &[OptionSelection]) -> String {
    let mut keys = selections
        .iter()
        .map(|selection| format!("{}:{}", selection.id_of_option, selection.id_of_option_item))
        .collect::<Vec<_>>();
    keys.sort();
    keys.into_iter()
        .map(|key| format!("{}:{key};", key.len()))
        .collect()
}

fn warn_of_failed_base_configuration(
    code: &str,
    message: &str,
    details: Option<String>,
    selections: &[SelectionOfOption],
    origins: &[crate::features::variants::inspection::OriginOfVariant],
) {
    tracing::warn!(
        code = %code,
        message = %message,
        details = details.as_deref().unwrap_or_default(),
        selections = ?selections,
        origins = ?origins,
        "Automatic base-Variant compilation did not produce a Variant"
    );
}

#[cfg(test)]
mod tests {
    use crate::{
        features::variants::{
            inspection::KindOfOriginDefinition,
            materialization::{
                GameDiagnostic, ItemOfLudiiOption, KindOfOriginDefinitionInLudiiInspection,
                OptionDefinitionOfOriginInLudiiInspection, OptionOfLudiiGameInspection,
                OriginDefinitionInLudiiInspection, ResponseOfLudiiGameCompilation,
                ResponseOfLudiiGameInspection, SelectionModeOfOriginDefinitionInLudiiInspection,
                SelectionOfOption, ServiceForLudiiGame, materialize_automatic_variants,
            },
        },
        shared::domain::ids::IdOfPrototype,
    };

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
            selections: &[SelectionOfOption],
        ) -> Result<ResponseOfLudiiGameCompilation, String> {
            if self.request_error {
                return Err("Mock compilation transport failure".to_owned());
            }
            if self.failures.iter().any(|failed| {
                selections
                    .iter()
                    .any(|selection| selection.name_of_item == *failed)
            }) {
                return Ok(ResponseOfLudiiGameCompilation {
                    success_of_compilation: false,
                    diagnostics: vec![GameDiagnostic {
                        code: "GAME_COMPILATION_FAILED".to_owned(),
                        message: "Mock compilation failed".to_owned(),
                        details: None,
                    }],
                });
            }
            Ok(ResponseOfLudiiGameCompilation {
                success_of_compilation: true,
                diagnostics: Vec::new(),
            })
        }
    }

    fn inspection() -> ResponseOfLudiiGameInspection {
        let option = OptionOfLudiiGameInspection {
            index_of_declaration: 0,
            name: "Board Size".to_owned(),
            items: ["7x7", "8x8"]
                .into_iter()
                .map(|name| ItemOfLudiiOption {
                    name: name.to_owned(),
                    description: None,
                })
                .collect(),
        };
        let origin = |kind, name: &str, index, mode, base: &str, allowed: Vec<&str>| {
            OriginDefinitionInLudiiInspection {
                kind,
                display_name: name.to_owned(),
                index_of_declaration: index,
                options: vec![OptionDefinitionOfOriginInLudiiInspection {
                    name_of_option: "Board Size".to_owned(),
                    selection_mode: mode,
                    name_of_base_item: base.to_owned(),
                    names_of_allowed_items: allowed.into_iter().map(str::to_owned).collect(),
                }],
            }
        };
        ResponseOfLudiiGameInspection {
            options: vec![option],
            origin_definitions: vec![
                origin(
                    KindOfOriginDefinitionInLudiiInspection::DefaultGame,
                    "Default game",
                    0,
                    SelectionModeOfOriginDefinitionInLudiiInspection::Fixed,
                    "7x7",
                    vec!["7x7"],
                ),
                origin(
                    KindOfOriginDefinitionInLudiiInspection::Ruleset,
                    "Small",
                    1,
                    SelectionModeOfOriginDefinitionInLudiiInspection::Variation,
                    "7x7",
                    vec!["7x7", "8x8"],
                ),
                origin(
                    KindOfOriginDefinitionInLudiiInspection::Ruleset,
                    "Large",
                    2,
                    SelectionModeOfOriginDefinitionInLudiiInspection::Fixed,
                    "8x8",
                    vec!["8x8"],
                ),
            ],
        }
    }

    #[test]
    fn compiles_only_distinct_base_configurations_and_attributes_all_matches() {
        let service = MockLudiiService {
            inspection: inspection(),
            failures: Vec::new(),
            request_error: false,
        };
        let materialization =
            materialize_automatic_variants(&service, IdOfPrototype::new_v4(), "(game \"Test\")")
                .unwrap();
        assert_eq!(materialization.variants.len(), 2);
        let default = materialization
            .variants
            .iter()
            .find(|variant| {
                variant
                    .origins()
                    .iter()
                    .any(|origin| origin.kind == KindOfOriginDefinition::DefaultGame)
            })
            .unwrap();
        assert_eq!(default.origins().len(), 2);
        assert!(
            default
                .origins()
                .iter()
                .any(|origin| origin.display_name == "Small")
        );
        assert_eq!(materialization.inspection.origin_definitions.len(), 3);
    }

    #[test]
    fn inspection_survives_compilation_request_failure() {
        let service = MockLudiiService {
            inspection: inspection(),
            failures: Vec::new(),
            request_error: true,
        };
        let materialization =
            materialize_automatic_variants(&service, IdOfPrototype::new_v4(), "(game \"Test\")")
                .unwrap();
        assert!(materialization.variants.is_empty());
        assert_eq!(materialization.inspection.origin_definitions.len(), 3);
    }

    #[test]
    fn inspection_survives_when_all_base_compilations_fail() {
        let service = MockLudiiService {
            inspection: inspection(),
            failures: vec!["7x7".to_owned(), "8x8".to_owned()],
            request_error: false,
        };
        let materialization =
            materialize_automatic_variants(&service, IdOfPrototype::new_v4(), "(game \"Test\")")
                .unwrap();
        assert!(materialization.variants.is_empty());
        assert_eq!(materialization.inspection.origin_definitions.len(), 3);
    }
}
