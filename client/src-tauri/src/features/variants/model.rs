use serde::{Deserialize, Serialize};
use specta::Type;

use crate::shared::domain::ids::{IdOfPrototype, IdOfVariant};

use super::{
    errors::ErrorOfVariant,
    fingerprint::FingerprintOfConfiguration,
    validation::{NameOfVariant, NotesOfVariant},
};

/// Immutable provenance for a compiled variant.
///
/// Provenance indexes use `u32` so Specta can export them as precise JavaScript
/// `number` values. Conversion from Ludii's `usize` indexes is checked when
/// candidate origins are created.
#[derive(Debug, Clone, PartialEq, Eq, Hash, Serialize, Deserialize, Type)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum OriginOfVariant {
    DefaultGame,
    Ruleset {
        #[serde(rename = "indexOfDeclaration", alias = "rulesetDeclarationIndex")]
        index_of_declaration: u32,
        #[serde(rename = "indexOfConfiguration", alias = "configurationIndex")]
        index_of_configuration: u32,
        heading: String,
    },
    CartesianCombination {
        #[serde(rename = "indexOfCombination", alias = "combinationIndex")]
        index_of_combination: u32,
    },
}

impl OriginOfVariant {
    /// A stable ordering implementing Default > Ruleset > Cartesian provenance.
    pub fn key_of_precedence(&self) -> (u8, u32, u32) {
        match self {
            Self::DefaultGame => (0, 0, 0),
            Self::Ruleset {
                index_of_declaration,
                index_of_configuration,
                ..
            } => (1, *index_of_declaration, *index_of_configuration),
            Self::CartesianCombination {
                index_of_combination,
            } => (2, *index_of_combination, 0),
        }
    }

    /// Whether this origin makes its generated variant initially active.
    pub fn qualifies_for_initial_activation(&self) -> bool {
        matches!(self, Self::DefaultGame | Self::Ruleset { .. })
    }
}

/// Metadata read from the successfully compiled Ludii game.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct MetadataOfGame {
    pub name: Option<String>,
    #[serde(alias = "playerCount")]
    pub count_of_players: Option<i32>,
    #[serde(alias = "boardSiteCount")]
    pub count_of_board_sites: Option<i32>,
}

/// Input data shared by generated variant construction and persistence reconstitution.
///
/// Keeping these related fields together makes the constructor APIs explicit and
/// prevents long positional argument lists from becoming fragile as the domain grows.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct AttributesOfVariant {
    pub id_of_prototype: IdOfPrototype,
    pub name: Option<String>,
    pub notes: String,
    pub options_in_effect: Vec<String>,
    pub origins: Vec<OriginOfVariant>,
    pub metadata_of_game: MetadataOfGame,
    pub is_active: bool,
}

/// Designer-editable variant annotations. Compiled data and provenance are excluded.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct AnnotationsOfVariant {
    pub name: Option<String>,
    pub notes: String,
}

impl AnnotationsOfVariant {
    /// Validates and normalizes the editable values before applying or persisting them.
    pub(crate) fn into_validated(
        self,
    ) -> Result<(Option<NameOfVariant>, NotesOfVariant), ErrorOfVariant> {
        let name = self
            .name
            .as_deref()
            .map(str::trim)
            .filter(|name| !name.is_empty())
            .map(|name| NameOfVariant::try_new(name.to_owned()))
            .transpose()?;
        let notes = NotesOfVariant::try_new(self.notes)?;
        Ok((name, notes))
    }
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Variant {
    id: IdOfVariant,
    id_of_prototype: IdOfPrototype,
    name: Option<NameOfVariant>,
    notes: NotesOfVariant,
    fingerprint: FingerprintOfConfiguration,
    options_in_effect: Vec<String>,
    primary_origin: OriginOfVariant,
    origins: Vec<OriginOfVariant>,
    metadata_of_game: MetadataOfGame,
    is_active: bool,
}

impl Variant {
    /// Builds a new generated variant and assigns it a fresh identifier.
    pub fn build(attributes: AttributesOfVariant) -> Result<Self, ErrorOfVariant> {
        Self::reconstitute(IdOfVariant::new_v4(), attributes)
    }

    /// Rebuilds a variant while preserving its persisted identifier.
    pub fn reconstitute(
        id: IdOfVariant,
        mut attributes: AttributesOfVariant,
    ) -> Result<Self, ErrorOfVariant> {
        validate_options_in_effect(&attributes.options_in_effect)?;

        if attributes.origins.is_empty() {
            return Err(ErrorOfVariant::RequiredOrigin);
        }

        attributes
            .origins
            .sort_by_key(OriginOfVariant::key_of_precedence);
        attributes.origins.dedup();
        let primary_origin = attributes
            .origins
            .first()
            .cloned()
            .ok_or(ErrorOfVariant::RequiredOrigin)?;

        let name = attributes.name.map(NameOfVariant::try_new).transpose()?;
        let notes = NotesOfVariant::try_new(attributes.notes)?;
        let fingerprint =
            FingerprintOfConfiguration::from_options_in_effect(&attributes.options_in_effect);

        Ok(Self {
            id,
            id_of_prototype: attributes.id_of_prototype,
            name,
            notes,
            fingerprint,
            options_in_effect: attributes.options_in_effect,
            primary_origin,
            origins: attributes.origins,
            metadata_of_game: attributes.metadata_of_game,
            is_active: attributes.is_active,
        })
    }

    /// Edits only designer-authored annotations. Compiled data and provenance do not change.
    pub fn update_annotations(
        &mut self,
        annotations: AnnotationsOfVariant,
    ) -> Result<(), ErrorOfVariant> {
        let (name, notes) = annotations.into_validated()?;
        self.name = name;
        self.notes = notes;
        Ok(())
    }

    pub fn set_active(&mut self, is_active: bool) {
        self.is_active = is_active;
    }

    pub fn id(&self) -> &IdOfVariant {
        &self.id
    }

    pub fn id_of_prototype(&self) -> &IdOfPrototype {
        &self.id_of_prototype
    }

    pub fn name(&self) -> Option<&NameOfVariant> {
        self.name.as_ref()
    }

    pub fn notes(&self) -> &NotesOfVariant {
        &self.notes
    }

    pub fn fingerprint(&self) -> &FingerprintOfConfiguration {
        &self.fingerprint
    }

    pub fn options_in_effect(&self) -> &[String] {
        &self.options_in_effect
    }

    pub fn primary_origin(&self) -> &OriginOfVariant {
        &self.primary_origin
    }

    pub fn origins(&self) -> &[OriginOfVariant] {
        &self.origins
    }

    pub fn metadata_of_game(&self) -> &MetadataOfGame {
        &self.metadata_of_game
    }

    pub fn is_active(&self) -> bool {
        self.is_active
    }
}

fn validate_options_in_effect(options_in_effect: &[String]) -> Result<(), ErrorOfVariant> {
    if options_in_effect
        .iter()
        .any(|option| option.trim().is_empty())
    {
        return Err(ErrorOfVariant::BlankOptionInEffect);
    }

    Ok(())
}

#[cfg(test)]
mod tests {
    use crate::shared::domain::ids::IdOfPrototype;

    use super::{
        AnnotationsOfVariant, AttributesOfVariant, MetadataOfGame, OriginOfVariant, Variant,
    };

    fn attributes() -> AttributesOfVariant {
        AttributesOfVariant {
            id_of_prototype: IdOfPrototype::new_v4(),
            name: Some("Standard Rules".to_owned()),
            notes: "Initial notes".to_owned(),
            options_in_effect: vec!["Start Rules/13 Geese".to_owned()],
            origins: vec![OriginOfVariant::DefaultGame],
            metadata_of_game: MetadataOfGame::default(),
            is_active: true,
        }
    }

    fn example_variant() -> Variant {
        Variant::build(attributes()).unwrap()
    }

    #[test]
    fn ruleset_origin_serializes_its_fields_in_camel_case() {
        let origin = OriginOfVariant::Ruleset {
            index_of_declaration: 2,
            index_of_configuration: 3,
            heading: "Tournament Rules".to_owned(),
        };

        let value = serde_json::to_value(origin).unwrap();

        assert_eq!(value["kind"], "ruleset");
        assert_eq!(value["indexOfDeclaration"], 2);
        assert_eq!(value["indexOfConfiguration"], 3);
        assert_eq!(value["heading"], "Tournament Rules");
        assert!(value.get("index_of_declaration").is_none());
        assert!(value.get("index_of_configuration").is_none());
        assert!(value.get("rulesetDeclarationIndex").is_none());
        assert!(value.get("configurationIndex").is_none());
    }

    #[test]
    fn ruleset_origin_reads_legacy_persisted_field_names() {
        let origin: OriginOfVariant = serde_json::from_value(serde_json::json!({
            "kind": "ruleset",
            "rulesetDeclarationIndex": 2,
            "configurationIndex": 3,
            "heading": "Tournament Rules"
        }))
        .unwrap();

        assert_eq!(
            origin,
            OriginOfVariant::Ruleset {
                index_of_declaration: 2,
                index_of_configuration: 3,
                heading: "Tournament Rules".to_owned(),
            }
        );
    }

    #[test]
    fn cartesian_origin_reads_legacy_persisted_field_name() {
        let origin: OriginOfVariant = serde_json::from_value(serde_json::json!({
            "kind": "cartesianCombination",
            "combinationIndex": 5
        }))
        .unwrap();

        assert_eq!(
            origin,
            OriginOfVariant::CartesianCombination {
                index_of_combination: 5,
            }
        );
    }

    #[test]
    fn cartesian_origin_serializes_its_index_in_camel_case() {
        let origin = OriginOfVariant::CartesianCombination {
            index_of_combination: 5,
        };

        let value = serde_json::to_value(origin).unwrap();

        assert_eq!(value["kind"], "cartesianCombination");
        assert_eq!(value["indexOfCombination"], 5);
        assert!(value.get("combinationIndex").is_none());
        assert!(value.get("index_of_combination").is_none());
    }

    #[test]
    fn designer_updates_change_only_name_and_notes() {
        let mut variant = example_variant();
        let original_id = *variant.id();
        let original_prototype_id = *variant.id_of_prototype();
        let original_fingerprint = variant.fingerprint().clone();
        let original_options = variant.options_in_effect().to_vec();
        let original_origins = variant.origins().to_vec();
        let original_metadata = variant.metadata_of_game().clone();

        variant
            .update_annotations(AnnotationsOfVariant {
                name: Some("Club Rules".to_owned()),
                notes: "Used in local tournaments".to_owned(),
            })
            .unwrap();

        assert_eq!(variant.id(), &original_id);
        assert_eq!(variant.id_of_prototype(), &original_prototype_id);
        assert_eq!(variant.fingerprint(), &original_fingerprint);
        assert_eq!(variant.options_in_effect(), original_options.as_slice());
        assert_eq!(variant.origins(), original_origins);
        assert_eq!(variant.metadata_of_game(), &original_metadata);
        assert_eq!(variant.name().map(|name| name.as_ref()), Some("Club Rules"));
        assert_eq!(variant.notes().as_ref(), "Used in local tournaments");
    }

    #[test]
    fn invalid_annotation_update_is_atomic() {
        let mut variant = example_variant();
        let original = variant.clone();
        let too_long = "x".repeat(
            crate::features::variants::rules::RULES_OF_VARIANT
                .name
                .max_graphemes
                + 1,
        );

        assert!(
            variant
                .update_annotations(AnnotationsOfVariant {
                    name: Some(too_long.clone()),
                    notes: "changed".to_owned(),
                })
                .is_err()
        );
        assert_eq!(variant, original);
    }

    #[test]
    fn generated_variant_can_start_without_a_name_and_later_be_named_or_cleared() {
        let variant_attributes = AttributesOfVariant {
            name: None,
            notes: String::new(),
            options_in_effect: vec!["Players/2".to_owned()],
            ..attributes()
        };
        let mut variant = Variant::build(variant_attributes).unwrap();

        assert_eq!(variant.name(), None);
        variant
            .update_annotations(AnnotationsOfVariant {
                name: Some("Designer Name".to_owned()),
                notes: String::new(),
            })
            .unwrap();
        assert_eq!(
            variant.name().map(|name| name.as_ref()),
            Some("Designer Name")
        );
        variant
            .update_annotations(AnnotationsOfVariant {
                name: None,
                notes: String::new(),
            })
            .unwrap();
        assert_eq!(variant.name(), None);
        variant
            .update_annotations(AnnotationsOfVariant {
                name: Some("  ".to_owned()),
                notes: String::new(),
            })
            .unwrap();
        assert_eq!(variant.name(), None);
    }

    #[test]
    fn default_origin_has_highest_primary_precedence() {
        let variant_attributes = AttributesOfVariant {
            notes: String::new(),
            options_in_effect: vec!["Start Rules/13 Geese".to_owned()],
            origins: vec![
                OriginOfVariant::CartesianCombination {
                    index_of_combination: 0,
                },
                OriginOfVariant::Ruleset {
                    index_of_declaration: 0,
                    index_of_configuration: 0,
                    heading: "Rules".to_owned(),
                },
                OriginOfVariant::DefaultGame,
            ],
            ..attributes()
        };
        let variant = Variant::build(variant_attributes).unwrap();

        assert_eq!(variant.primary_origin(), &OriginOfVariant::DefaultGame);
        assert_eq!(variant.origins().len(), 3);
    }

    #[test]
    fn reconstitution_preserves_identity_and_recomputes_fingerprint() {
        let generated = example_variant();
        let id = *generated.id();
        let fingerprint = generated.fingerprint().clone();

        let restored = Variant::reconstitute(
            id,
            AttributesOfVariant {
                id_of_prototype: *generated.id_of_prototype(),
                name: generated.name().map(|name| name.as_ref().to_owned()),
                notes: generated.notes().as_ref().to_owned(),
                options_in_effect: generated.options_in_effect().to_vec(),
                origins: generated.origins().to_vec(),
                metadata_of_game: generated.metadata_of_game().clone(),
                is_active: generated.is_active(),
            },
        )
        .unwrap();

        assert_eq!(restored.id(), &id);
        assert_eq!(restored.fingerprint(), &fingerprint);
        assert_eq!(restored, generated);
    }

    #[test]
    fn activation_changes_do_not_modify_compiled_configuration_or_provenance() {
        let mut variant = example_variant();
        let original_fingerprint = variant.fingerprint().clone();
        let original_options = variant.options_in_effect().to_vec();
        let original_origins = variant.origins().to_vec();
        let original_metadata = variant.metadata_of_game().clone();

        variant.set_active(false);

        assert!(!variant.is_active());
        assert_eq!(variant.fingerprint(), &original_fingerprint);
        assert_eq!(variant.options_in_effect(), original_options.as_slice());
        assert_eq!(variant.origins(), original_origins);
        assert_eq!(variant.metadata_of_game(), &original_metadata);
    }

    #[test]
    fn generated_variant_receives_a_new_typed_identifier() {
        let first = example_variant();
        let second = example_variant();
        assert_ne!(first.id(), second.id());
    }

    #[test]
    fn ruleset_primary_origin_uses_declaration_then_configuration_order() {
        let variant_attributes = AttributesOfVariant {
            name: Some("Combined Rules".to_owned()),
            notes: String::new(),
            options_in_effect: vec!["Players/2".to_owned()],
            origins: vec![
                OriginOfVariant::Ruleset {
                    index_of_declaration: 4,
                    index_of_configuration: 0,
                    heading: "Later Ruleset".to_owned(),
                },
                OriginOfVariant::CartesianCombination {
                    index_of_combination: 0,
                },
                OriginOfVariant::Ruleset {
                    index_of_declaration: 1,
                    index_of_configuration: 2,
                    heading: "Earlier Ruleset".to_owned(),
                },
                OriginOfVariant::Ruleset {
                    index_of_declaration: 1,
                    index_of_configuration: 0,
                    heading: "Earlier Ruleset".to_owned(),
                },
            ],
            ..attributes()
        };
        let variant = Variant::build(variant_attributes).unwrap();

        assert_eq!(
            variant.primary_origin(),
            &OriginOfVariant::Ruleset {
                index_of_declaration: 1,
                index_of_configuration: 0,
                heading: "Earlier Ruleset".to_owned(),
            }
        );
    }

    #[test]
    fn legacy_metadata_json_field_names_remain_readable_after_the_rename() {
        let metadata = serde_json::from_str::<MetadataOfGame>(
            r#"{"name":"Adugo","playerCount":2,"boardSiteCount":31}"#,
        )
        .unwrap();

        assert_eq!(metadata.count_of_players, Some(2));
        assert_eq!(metadata.count_of_board_sites, Some(31));

        let serialized = serde_json::to_value(metadata).unwrap();
        assert_eq!(serialized["countOfPlayers"], 2);
        assert_eq!(serialized["countOfBoardSites"], 31);
        assert!(serialized.get("playerCount").is_none());
        assert!(serialized.get("boardSiteCount").is_none());
    }
}
