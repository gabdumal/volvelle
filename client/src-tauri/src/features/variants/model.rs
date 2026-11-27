use serde::{Deserialize, Serialize};
use specta::Type;

use crate::shared::domain::ids::{IdOfPrototype, IdOfVariant};

use super::{
    errors::ErrorOfVariant,
    fingerprint::ConfigurationFingerprint,
    validation::{NameOfVariant, NotesOfVariant},
};

/// Immutable provenance for a compiled Variant.
#[derive(Debug, Clone, PartialEq, Eq, Hash, Serialize, Deserialize, Type)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum VariantOrigin {
    DefaultGame,
    Ruleset {
        ruleset_declaration_index: usize,
        configuration_index: usize,
        heading: String,
    },
    CartesianCombination {
        combination_index: usize,
    },
}

impl VariantOrigin {
    /// A stable ordering implementing Default > Ruleset > Cartesian provenance.
    pub fn precedence_key(&self) -> (u8, usize, usize) {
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

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Variant {
    id: IdOfVariant,
    id_of_prototype: IdOfPrototype,
    name: NameOfVariant,
    notes: NotesOfVariant,
    fingerprint: ConfigurationFingerprint,
    effective_options: Vec<String>,
    primary_origin: VariantOrigin,
    origins: Vec<VariantOrigin>,
    game_metadata: GameMetadata,
    is_active: bool,
}

impl Variant {
    pub fn create_generated(
        id_of_prototype: IdOfPrototype,
        name: impl AsRef<str>,
        notes: impl AsRef<str>,
        effective_options: Vec<String>,
        origins: Vec<VariantOrigin>,
        game_metadata: GameMetadata,
        is_active: bool,
    ) -> Result<Self, ErrorOfVariant> {
        Self::reconstitute(
            IdOfVariant::new_v4(),
            id_of_prototype,
            name,
            notes,
            effective_options,
            origins,
            game_metadata,
            is_active,
        )
    }

    /// Rebuilds a Variant while preserving its persisted identifier.
    pub fn reconstitute(
        id: IdOfVariant,
        id_of_prototype: IdOfPrototype,
        name: impl AsRef<str>,
        notes: impl AsRef<str>,
        effective_options: Vec<String>,
        mut origins: Vec<VariantOrigin>,
        game_metadata: GameMetadata,
        is_active: bool,
    ) -> Result<Self, ErrorOfVariant> {
        validate_effective_options(&effective_options)?;

        if origins.is_empty() {
            return Err(ErrorOfVariant::OriginIsRequired);
        }

        origins.sort_by_key(VariantOrigin::precedence_key);
        origins.dedup();
        let primary_origin = origins
            .first()
            .cloned()
            .ok_or(ErrorOfVariant::OriginIsRequired)?;

        Ok(Self {
            id,
            id_of_prototype,
            name: NameOfVariant::try_new(name.as_ref().to_owned())?,
            notes: NotesOfVariant::try_new(notes.as_ref().to_owned())?,
            fingerprint: ConfigurationFingerprint::from_effective_options(&effective_options),
            effective_options,
            primary_origin,
            origins,
            game_metadata,
            is_active,
        })
    }

    /// Edits only designer-authored annotations. Compiled data and provenance do not change.
    pub fn update_annotations(
        &mut self,
        name: impl AsRef<str>,
        notes: impl AsRef<str>,
    ) -> Result<(), ErrorOfVariant> {
        let name = NameOfVariant::try_new(name.as_ref().to_owned())?;
        let notes = NotesOfVariant::try_new(notes.as_ref().to_owned())?;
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

    pub fn name(&self) -> &NameOfVariant {
        &self.name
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

    use super::{GameMetadata, Variant, VariantOrigin};

    fn example_variant() -> Variant {
        Variant::create_generated(
            IdOfPrototype::new_v4(),
            "Standard Rules",
            "Initial notes",
            vec!["Start Rules/13 Geese".to_owned()],
            vec![VariantOrigin::DefaultGame],
            GameMetadata::default(),
            true,
        )
        .unwrap()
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
            .update_annotations("Club Rules", "Used in local tournaments")
            .unwrap();

        assert_eq!(variant.id(), &original_id);
        assert_eq!(variant.id_of_prototype(), &original_prototype_id);
        assert_eq!(variant.fingerprint(), &original_fingerprint);
        assert_eq!(variant.effective_options(), original_options.as_slice());
        assert_eq!(variant.origins(), original_origins);
        assert_eq!(variant.game_metadata(), &original_metadata);
        assert_eq!(variant.name().as_ref(), "Club Rules");
        assert_eq!(variant.notes().as_ref(), "Used in local tournaments");
    }

    #[test]
    fn failed_annotation_update_is_atomic() {
        let mut variant = example_variant();
        let original = variant.clone();

        assert!(variant.update_annotations(" ", "changed").is_err());
        assert_eq!(variant, original);
    }

    #[test]
    fn default_origin_has_highest_primary_precedence() {
        let variant = Variant::create_generated(
            IdOfPrototype::new_v4(),
            "Rules",
            "",
            vec!["Start Rules/13 Geese".to_owned()],
            vec![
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
            GameMetadata::default(),
            true,
        )
        .unwrap();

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
            *generated.id_of_prototype(),
            generated.name().as_ref(),
            generated.notes().as_ref(),
            generated.effective_options().to_vec(),
            generated.origins().to_vec(),
            generated.game_metadata().clone(),
            generated.is_active(),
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
        let variant = Variant::create_generated(
            IdOfPrototype::new_v4(),
            "Combined Rules",
            "",
            vec!["Players/2".to_owned()],
            vec![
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
            GameMetadata::default(),
            true,
        )
        .unwrap();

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
