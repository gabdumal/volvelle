use std::collections::HashSet;

use serde::{Deserialize, Serialize};
use specta::Type;

use crate::shared::domain::ids::{IdOfPrototype, IdOfVariant};

use super::{
    errors::ErrorOfVariant,
    fingerprint::FingerprintOfConfiguration,
    inspection::{OptionSelection, OriginOfVariant},
    validation::{NameOfVariant, NotesOfVariant},
};

/// Metadata read from the successfully compiled Ludii game.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct MetadataOfGame {
    pub name: Option<String>,
    pub count_of_players: Option<i32>,
    pub count_of_board_sites: Option<i32>,
}

/// Input data shared by generated variant construction and persistence reconstitution.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct AttributesOfVariant {
    pub id_of_prototype: IdOfPrototype,
    pub name: Option<String>,
    pub notes: String,
    pub options_in_effect: Vec<String>,
    pub option_selections: Vec<OptionSelection>,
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
    option_selections: Vec<OptionSelection>,
    origins: Vec<OriginOfVariant>,
    metadata_of_game: MetadataOfGame,
    is_active: bool,
}

impl Variant {
    pub fn build(attributes: AttributesOfVariant) -> Result<Self, ErrorOfVariant> {
        Self::reconstitute(IdOfVariant::new_v4(), attributes)
    }

    pub fn reconstitute(
        id: IdOfVariant,
        attributes: AttributesOfVariant,
    ) -> Result<Self, ErrorOfVariant> {
        validate_options_in_effect(&attributes.options_in_effect)?;
        validate_option_selections(&attributes.option_selections)?;

        validate_origin_attributions(&attributes.origins)?;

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
            option_selections: attributes.option_selections,
            origins: attributes.origins,
            metadata_of_game: attributes.metadata_of_game,
            is_active: attributes.is_active,
        })
    }

    /// Edits only designer-authored annotations. Compiled data and origin attributions do not change.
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

    pub fn option_selections(&self) -> &[OptionSelection] {
        &self.option_selections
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

fn validate_option_selections(selections: &[OptionSelection]) -> Result<(), ErrorOfVariant> {
    let mut categories = HashSet::new();
    if selections
        .iter()
        .any(|selection| !categories.insert(selection.id_of_option_category))
    {
        return Err(ErrorOfVariant::DuplicateOptionCategorySelection);
    }
    Ok(())
}

fn validate_origin_attributions(origins: &[OriginOfVariant]) -> Result<(), ErrorOfVariant> {
    let mut origin_definitions = HashSet::new();
    if origins
        .iter()
        .any(|origin| !origin_definitions.insert(origin.id_of_origin_definition))
    {
        return Err(ErrorOfVariant::DuplicateOriginDefinitionAttribution);
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use crate::shared::domain::ids::{
        IdOfOptionCategory, IdOfOptionItem, IdOfOriginDefinition, IdOfPrototype,
    };

    use super::{AnnotationsOfVariant, AttributesOfVariant, MetadataOfGame, Variant};
    use crate::features::variants::inspection::{
        KindOfOriginDefinition, OptionSelection, OriginOfVariant,
    };

    fn attributes() -> AttributesOfVariant {
        AttributesOfVariant {
            id_of_prototype: IdOfPrototype::new_v4(),
            name: Some("Standard Rules".to_owned()),
            notes: "Initial notes".to_owned(),
            options_in_effect: vec!["Start Rules/13 Geese".to_owned()],
            option_selections: vec![OptionSelection {
                id_of_option_category: IdOfOptionCategory::new_v4(),
                id_of_option_item: IdOfOptionItem::new_v4(),
            }],
            origins: vec![OriginOfVariant {
                id_of_origin_definition: IdOfOriginDefinition::new_v4(),
                kind: KindOfOriginDefinition::DefaultGame,
                display_name: "Default Game".to_owned(),
            }],
            metadata_of_game: MetadataOfGame::default(),
            is_active: true,
        }
    }

    fn example_variant() -> Variant {
        Variant::build(attributes()).unwrap()
    }

    #[test]
    fn a_variant_can_have_no_origin_attributions() {
        let mut attributes = attributes();
        attributes.origins.clear();
        let variant = Variant::build(attributes).unwrap();
        assert!(variant.origins().is_empty());
    }

    #[test]
    fn duplicate_origin_definition_attributions_are_rejected() {
        let mut attributes = attributes();
        attributes.origins.push(attributes.origins[0].clone());
        assert_eq!(
            Variant::build(attributes).unwrap_err(),
            super::ErrorOfVariant::DuplicateOriginDefinitionAttribution
        );
    }

    #[test]
    fn duplicate_option_category_selections_are_rejected() {
        let mut attributes = attributes();
        attributes
            .option_selections
            .push(attributes.option_selections[0].clone());
        assert!(Variant::build(attributes).is_err());
    }

    #[test]
    fn designer_updates_change_only_name_and_notes() {
        let mut variant = example_variant();
        let original_id = *variant.id();
        let original_prototype_id = *variant.id_of_prototype();
        let original_fingerprint = variant.fingerprint().clone();
        let original_options = variant.options_in_effect().to_vec();
        let original_selections = variant.option_selections().to_vec();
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
        assert_eq!(variant.option_selections(), original_selections.as_slice());
        assert_eq!(variant.origins(), original_origins.as_slice());
        assert_eq!(variant.metadata_of_game(), &original_metadata);
        assert_eq!(variant.name().unwrap().as_ref(), "Club Rules");
        assert_eq!(variant.notes().as_ref(), "Used in local tournaments");
    }
}
