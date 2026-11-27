use serde::{Deserialize, Serialize};
use specta::Type;

use crate::shared::domain::ids::{IdOfPrototype, IdOfVariant};

use super::{
    errors::ErrorOfVariant,
    fingerprint::ConfigurationFingerprint,
    validation::{NameOfVariant, NotesOfVariant},
};

/// Immutable provenance for a compiled Variant.
///
/// Provenance indexes use `u32` so Specta can export them as precise JavaScript
/// `number` values. Conversion from Ludii's `usize` indexes is checked when
/// candidate origins are created.
#[derive(Debug, Clone, PartialEq, Eq, Hash, Serialize, Deserialize, Type)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum VariantOrigin {
    DefaultGame,
    Ruleset {
        #[serde(rename = "rulesetDeclarationIndex")]
        ruleset_declaration_index: u32,
        #[serde(rename = "configurationIndex")]
        configuration_index: u32,
        heading: String,
    },
    CartesianCombination {
        #[serde(rename = "combinationIndex")]
        combination_index: u32,
    },
}

impl VariantOrigin {
    /// A stable ordering implementing Default > Ruleset > Cartesian provenance.
    pub fn precedence_key(&self) -> (u8, u32, u32) {
        match self {
            Self::DefaultGame => (0, 0, 0),
            Self::Ruleset {
                ruleset_declaration_index,
                configuration_index,
                ..
            } => (1, *ruleset_declaration_index, *configuration_index),
            Self::CartesianCombination { combination_index } => (2, *combination_index, 0),
        }
    }

    /// Whether this origin makes its generated Variant initially active.
    pub fn qualifies_for_initial_activation(&self) -> bool {
        matches!(self, Self::DefaultGame | Self::Ruleset { .. })
    }
}

/// Metadata read from the successfully compiled Ludii Game.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct GameMetadata {
    pub name: Option<String>,
    pub player_count: Option<i32>,
    pub board_site_count: Option<i32>,
}

/// Input data shared by generated Variant construction and persistence reconstitution.
///
/// Keeping these related fields together makes the constructor APIs explicit and
/// prevents long positional argument lists from becoming fragile as the domain grows.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct VariantAttributes {
    pub id_of_prototype: IdOfPrototype,
    pub name: Option<String>,
    pub notes: String,
    pub effective_options: Vec<String>,
    pub origins: Vec<VariantOrigin>,
    pub game_metadata: GameMetadata,
    pub is_active: bool,
}

/// Designer-editable Variant annotations. Compiled data and provenance are excluded.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct VariantAnnotations {
    pub name: Option<String>,
    pub notes: String,
}

impl VariantAnnotations {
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
    fingerprint: ConfigurationFingerprint,
    effective_options: Vec<String>,
    primary_origin: VariantOrigin,
    origins: Vec<VariantOrigin>,
    game_metadata: GameMetadata,
    is_active: bool,
}

impl Variant {
    /// Builds a new generated Variant and assigns it a fresh identifier.
    pub fn build(attributes: VariantAttributes) -> Result<Self, ErrorOfVariant> {
        Self::reconstitute(IdOfVariant::new_v4(), attributes)
    }

    /// Rebuilds a Variant while preserving its persisted identifier.
    pub fn reconstitute(
        id: IdOfVariant,
        mut attributes: VariantAttributes,
    ) -> Result<Self, ErrorOfVariant> {
        validate_effective_options(&attributes.effective_options)?;

        if attributes.origins.is_empty() {
            return Err(ErrorOfVariant::OriginIsRequired);
        }

        attributes
            .origins
            .sort_by_key(VariantOrigin::precedence_key);
        attributes.origins.dedup();
        let primary_origin = attributes
            .origins
            .first()
            .cloned()
            .ok_or(ErrorOfVariant::OriginIsRequired)?;

        let name = attributes.name.map(NameOfVariant::try_new).transpose()?;
        let notes = NotesOfVariant::try_new(attributes.notes)?;
        let fingerprint =
            ConfigurationFingerprint::from_effective_options(&attributes.effective_options);

        Ok(Self {
            id,
            id_of_prototype: attributes.id_of_prototype,
            name,
            notes,
            fingerprint,
            effective_options: attributes.effective_options,
            primary_origin,
            origins: attributes.origins,
            game_metadata: attributes.game_metadata,
            is_active: attributes.is_active,
        })
    }

    /// Edits only designer-authored annotations. Compiled data and provenance do not change.
    pub fn update_annotations(
        &mut self,
        annotations: VariantAnnotations,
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

    pub fn fingerprint(&self) -> &ConfigurationFingerprint {
        &self.fingerprint
    }

    pub fn effective_options(&self) -> &[String] {
        &self.effective_options
    }

    pub fn primary_origin(&self) -> &VariantOrigin {
        &self.primary_origin
    }

    pub fn origins(&self) -> &[VariantOrigin] {
        &self.origins
    }

    pub fn game_metadata(&self) -> &GameMetadata {
        &self.game_metadata
    }

    pub fn is_active(&self) -> bool {
        self.is_active
    }
}

fn validate_effective_options(effective_options: &[String]) -> Result<(), ErrorOfVariant> {
    if effective_options
        .iter()
        .any(|option| option.trim().is_empty())
    {
        return Err(ErrorOfVariant::EffectiveOptionIsBlank);
    }

    Ok(())
}

#[cfg(test)]
mod tests {
    use crate::shared::domain::ids::IdOfPrototype;

    use super::{GameMetadata, Variant, VariantAnnotations, VariantAttributes, VariantOrigin};

    fn attributes() -> VariantAttributes {
        VariantAttributes {
            id_of_prototype: IdOfPrototype::new_v4(),
            name: Some("Standard Rules".to_owned()),
            notes: "Initial notes".to_owned(),
            effective_options: vec!["Start Rules/13 Geese".to_owned()],
            origins: vec![VariantOrigin::DefaultGame],
            game_metadata: GameMetadata::default(),
            is_active: true,
        }
    }

    fn example_variant() -> Variant {
        Variant::build(attributes()).unwrap()
    }

    #[test]
    fn ruleset_origin_serializes_its_fields_in_camel_case() {
        let origin = VariantOrigin::Ruleset {
            ruleset_declaration_index: 2,
            configuration_index: 3,
            heading: "Tournament Rules".to_owned(),
        };

        let value = serde_json::to_value(origin).unwrap();

        assert_eq!(value["kind"], "ruleset");
        assert_eq!(value["rulesetDeclarationIndex"], 2);
        assert_eq!(value["configurationIndex"], 3);
        assert_eq!(value["heading"], "Tournament Rules");
        assert!(value.get("ruleset_declaration_index").is_none());
        assert!(value.get("configuration_index").is_none());
    }

    #[test]
    fn cartesian_origin_serializes_its_index_in_camel_case() {
        let origin = VariantOrigin::CartesianCombination {
            combination_index: 5,
        };

        let value = serde_json::to_value(origin).unwrap();

        assert_eq!(value["kind"], "cartesianCombination");
        assert_eq!(value["combinationIndex"], 5);
        assert!(value.get("combination_index").is_none());
    }

    #[test]
    fn designer_updates_change_only_name_and_notes() {
        let mut variant = example_variant();
        let original_id = *variant.id();
        let original_prototype_id = *variant.id_of_prototype();
        let original_fingerprint = variant.fingerprint().clone();
        let original_options = variant.effective_options().to_vec();
        let original_origins = variant.origins().to_vec();
        let original_metadata = variant.game_metadata().clone();

        variant
            .update_annotations(VariantAnnotations {
                name: Some("Club Rules".to_owned()),
                notes: "Used in local tournaments".to_owned(),
            })
            .unwrap();

        assert_eq!(variant.id(), &original_id);
        assert_eq!(variant.id_of_prototype(), &original_prototype_id);
        assert_eq!(variant.fingerprint(), &original_fingerprint);
        assert_eq!(variant.effective_options(), original_options.as_slice());
        assert_eq!(variant.origins(), original_origins);
        assert_eq!(variant.game_metadata(), &original_metadata);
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
                .update_annotations(VariantAnnotations {
                    name: Some(too_long.clone()),
                    notes: "changed".to_owned(),
                })
                .is_err()
        );
        assert_eq!(variant, original);
    }

    #[test]
    fn generated_variant_can_start_without_a_name_and_later_be_named_or_cleared() {
        let variant_attributes = VariantAttributes {
            name: None,
            notes: String::new(),
            effective_options: vec!["Players/2".to_owned()],
            ..attributes()
        };
        let mut variant = Variant::build(variant_attributes).unwrap();

        assert_eq!(variant.name(), None);
        variant
            .update_annotations(VariantAnnotations {
                name: Some("Designer Name".to_owned()),
                notes: String::new(),
            })
            .unwrap();
        assert_eq!(
            variant.name().map(|name| name.as_ref()),
            Some("Designer Name")
        );
        variant
            .update_annotations(VariantAnnotations {
                name: None,
                notes: String::new(),
            })
            .unwrap();
        assert_eq!(variant.name(), None);
        variant
            .update_annotations(VariantAnnotations {
                name: Some("  ".to_owned()),
                notes: String::new(),
            })
            .unwrap();
        assert_eq!(variant.name(), None);
    }

    #[test]
    fn default_origin_has_highest_primary_precedence() {
        let variant_attributes = VariantAttributes {
            notes: String::new(),
            effective_options: vec!["Start Rules/13 Geese".to_owned()],
            origins: vec![
                VariantOrigin::CartesianCombination {
                    combination_index: 0,
                },
                VariantOrigin::Ruleset {
                    ruleset_declaration_index: 0,
                    configuration_index: 0,
                    heading: "Rules".to_owned(),
                },
                VariantOrigin::DefaultGame,
            ],
            ..attributes()
        };
        let variant = Variant::build(variant_attributes).unwrap();

        assert_eq!(variant.primary_origin(), &VariantOrigin::DefaultGame);
        assert_eq!(variant.origins().len(), 3);
    }

    #[test]
    fn reconstitution_preserves_identity_and_recomputes_fingerprint() {
        let generated = example_variant();
        let id = *generated.id();
        let fingerprint = generated.fingerprint().clone();

        let restored = Variant::reconstitute(
            id,
            VariantAttributes {
                id_of_prototype: *generated.id_of_prototype(),
                name: generated.name().map(|name| name.as_ref().to_owned()),
                notes: generated.notes().as_ref().to_owned(),
                effective_options: generated.effective_options().to_vec(),
                origins: generated.origins().to_vec(),
                game_metadata: generated.game_metadata().clone(),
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
        let original_options = variant.effective_options().to_vec();
        let original_origins = variant.origins().to_vec();
        let original_metadata = variant.game_metadata().clone();

        variant.set_active(false);

        assert!(!variant.is_active());
        assert_eq!(variant.fingerprint(), &original_fingerprint);
        assert_eq!(variant.effective_options(), original_options.as_slice());
        assert_eq!(variant.origins(), original_origins);
        assert_eq!(variant.game_metadata(), &original_metadata);
    }

    #[test]
    fn generated_variant_receives_a_new_typed_identifier() {
        let first = example_variant();
        let second = example_variant();
        assert_ne!(first.id(), second.id());
    }

    #[test]
    fn ruleset_primary_origin_uses_declaration_then_configuration_order() {
        let variant_attributes = VariantAttributes {
            name: Some("Combined Rules".to_owned()),
            notes: String::new(),
            effective_options: vec!["Players/2".to_owned()],
            origins: vec![
                VariantOrigin::Ruleset {
                    ruleset_declaration_index: 4,
                    configuration_index: 0,
                    heading: "Later Ruleset".to_owned(),
                },
                VariantOrigin::CartesianCombination {
                    combination_index: 0,
                },
                VariantOrigin::Ruleset {
                    ruleset_declaration_index: 1,
                    configuration_index: 2,
                    heading: "Earlier Ruleset".to_owned(),
                },
                VariantOrigin::Ruleset {
                    ruleset_declaration_index: 1,
                    configuration_index: 0,
                    heading: "Earlier Ruleset".to_owned(),
                },
            ],
            ..attributes()
        };
        let variant = Variant::build(variant_attributes).unwrap();

        assert_eq!(
            variant.primary_origin(),
            &VariantOrigin::Ruleset {
                ruleset_declaration_index: 1,
                configuration_index: 0,
                heading: "Earlier Ruleset".to_owned(),
            }
        );
    }
}
