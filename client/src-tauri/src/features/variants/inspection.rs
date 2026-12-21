use std::collections::{HashMap, HashSet};

use serde::{Deserialize, Serialize};
use specta::Type;
use thiserror::Error;

use crate::shared::domain::ids::{IdOfOption, IdOfOptionItem, IdOfOriginDefinition, IdOfPrototype};

use super::materialization::{
    KindOfOriginDefinitionInLudiiInspection, OriginDefinitionInLudiiInspection,
    ResponseOfLudiiGameInspection, SelectionModeOfOriginDefinitionInLudiiInspection,
    SelectionOfOption as SelectionForLudii,
};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub enum KindOfOriginDefinition {
    DefaultGame,
    Ruleset,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub enum SelectionModeOfOriginDefinition {
    Fixed,
    Variation,
}

/// One selected item for one option. IDs are stable for the lifetime of a prototype.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct OptionSelection {
    #[specta(type = String)]
    pub id_of_option: IdOfOption,
    #[specta(type = String)]
    pub id_of_option_item: IdOfOptionItem,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct ItemOfOption {
    #[specta(type = String)]
    pub id: IdOfOptionItem,
    pub name: String,
    pub description: Option<String>,
    pub declaration_order: u32,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct OptionOfPrototype {
    #[specta(type = String)]
    pub id: IdOfOption,
    #[specta(type = String)]
    pub id_of_prototype: IdOfPrototype,
    pub name: String,
    pub declaration_order: u32,
    pub items: Vec<ItemOfOption>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct OptionDefinitionOfOrigin {
    #[specta(type = String)]
    pub id_of_option: IdOfOption,
    pub selection_mode: SelectionModeOfOriginDefinition,
    #[specta(type = String)]
    pub id_of_base_item: IdOfOptionItem,
    #[specta(type = Vec<String>)]
    pub ids_of_allowed_items: Vec<IdOfOptionItem>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct OriginDefinitionOfPrototype {
    #[specta(type = String)]
    pub id: IdOfOriginDefinition,
    #[specta(type = String)]
    pub id_of_prototype: IdOfPrototype,
    pub kind: KindOfOriginDefinition,
    pub display_name: String,
    pub declaration_order: u32,
    pub options: Vec<OptionDefinitionOfOrigin>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct OriginOfVariant {
    #[specta(type = String)]
    pub id_of_origin_definition: IdOfOriginDefinition,
    pub kind: KindOfOriginDefinition,
    pub display_name: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct InspectionOfPrototype {
    pub options: Vec<OptionOfPrototype>,
    pub origin_definitions: Vec<OriginDefinitionOfPrototype>,
}

#[derive(Debug, Error)]
pub enum ErrorOfPrototypeInspection {
    #[error("The Ludii inspection contains duplicate option name '{0}'.")]
    DuplicateOption(String),
    #[error("The Ludii inspection contains duplicate item name '{item}' in option '{option}'.")]
    DuplicateItem { option: String, item: String },
    #[error("Origin definition '{origin}' refers to unknown option '{option}'.")]
    UnknownOption { origin: String, option: String },
    #[error("Origin definition '{origin}' refers to unknown item '{item}'.")]
    UnknownItem { origin: String, item: String },
    #[error("Origin definition '{origin}' defines option '{option}' more than once.")]
    DuplicateOptionDefinition { origin: String, option: String },
    #[error("Origin definition '{origin}' does not define every option exactly once.")]
    IncompleteOriginDefinition { origin: String },
    #[error(
        "Origin definition '{origin}' has an invalid fixed/variation item set for option '{option}'."
    )]
    InvalidItemSet { origin: String, option: String },
    #[error("The submitted configuration must contain exactly one item for every option.")]
    IncompleteSelection,
    #[error("The submitted configuration selects an unknown option or item.")]
    UnknownSelection,
    #[error("The Ludii inspection index exceeds the supported 32-bit range.")]
    IndexOutOfRange,
    #[error("The Ludii inspection must contain exactly one Default game origin definition.")]
    InvalidDefaultOriginCount,
}

impl InspectionOfPrototype {
    pub fn from_ludii_inspection(
        id_of_prototype: IdOfPrototype,
        inspection: &ResponseOfLudiiGameInspection,
    ) -> Result<Self, ErrorOfPrototypeInspection> {
        let mut options = Vec::with_capacity(inspection.options.len());
        let mut option_ids_by_name = HashMap::with_capacity(inspection.options.len());

        for inspected_option in &inspection.options {
            if option_ids_by_name.contains_key(inspected_option.name.as_str()) {
                return Err(ErrorOfPrototypeInspection::DuplicateOption(
                    inspected_option.name.clone(),
                ));
            }

            let id_of_option = IdOfOption::new_v4();
            option_ids_by_name.insert(inspected_option.name.as_str(), id_of_option);

            let mut seen_items = HashSet::with_capacity(inspected_option.items.len());
            let mut items = Vec::with_capacity(inspected_option.items.len());
            for (declaration_order, inspected_item) in inspected_option.items.iter().enumerate() {
                if !seen_items.insert(inspected_item.name.as_str()) {
                    return Err(ErrorOfPrototypeInspection::DuplicateItem {
                        option: inspected_option.name.clone(),
                        item: inspected_item.name.clone(),
                    });
                }
                items.push(ItemOfOption {
                    id: IdOfOptionItem::new_v4(),
                    name: inspected_item.name.clone(),
                    description: inspected_item.description.clone(),
                    declaration_order: to_u32(declaration_order)?,
                });
            }
            options.push(OptionOfPrototype {
                id: id_of_option,
                id_of_prototype,
                name: inspected_option.name.clone(),
                declaration_order: to_u32(inspected_option.index_of_declaration)?,
                items,
            });
        }

        let options_by_name = options
            .iter()
            .map(|option| (option.name.as_str(), option))
            .collect::<HashMap<_, _>>();
        let mut origin_definitions = Vec::with_capacity(inspection.origin_definitions.len());
        for inspected_origin in &inspection.origin_definitions {
            origin_definitions.push(build_origin_definition(
                id_of_prototype,
                inspected_origin,
                &options_by_name,
            )?);
        }

        let count_of_default_origins = origin_definitions
            .iter()
            .filter(|origin| origin.kind == KindOfOriginDefinition::DefaultGame)
            .count();
        if count_of_default_origins != 1 {
            return Err(ErrorOfPrototypeInspection::InvalidDefaultOriginCount);
        }

        Ok(Self {
            options,
            origin_definitions,
        })
    }

    pub fn default_origin_definition(&self) -> &OriginDefinitionOfPrototype {
        self.origin_definitions
            .iter()
            .find(|origin| origin.kind == KindOfOriginDefinition::DefaultGame)
            .expect("prototype inspection must contain exactly one Default game origin")
    }

    pub fn base_configuration_of_origin(
        &self,
        origin: &OriginDefinitionOfPrototype,
    ) -> Vec<OptionSelection> {
        origin
            .options
            .iter()
            .map(|option| OptionSelection {
                id_of_option: option.id_of_option,
                id_of_option_item: option.id_of_base_item,
            })
            .collect()
    }

    /// Converts validated IDs into the structured names expected by the Kotlin adapter.
    pub fn selections_for_ludii(
        &self,
        selections: &[OptionSelection],
    ) -> Result<Vec<SelectionForLudii>, ErrorOfPrototypeInspection> {
        self.validate_selection(selections)?;
        self.options
            .iter()
            .map(|option| {
                let selected = selections
                    .iter()
                    .find(|selection| selection.id_of_option == option.id)
                    .expect("validated selections contain every option");
                let item = option
                    .items
                    .iter()
                    .find(|item| item.id == selected.id_of_option_item)
                    .expect("validated selections contain items owned by their option");
                Ok(SelectionForLudii {
                    name_of_option: option.name.clone(),
                    name_of_item: item.name.clone(),
                })
            })
            .collect()
    }

    pub fn validate_selection(
        &self,
        selections: &[OptionSelection],
    ) -> Result<(), ErrorOfPrototypeInspection> {
        if selections.len() != self.options.len() {
            return Err(ErrorOfPrototypeInspection::IncompleteSelection);
        }
        let mut seen_options = HashSet::with_capacity(selections.len());
        for selection in selections {
            if !seen_options.insert(selection.id_of_option) {
                return Err(ErrorOfPrototypeInspection::IncompleteSelection);
            }
            let option = self
                .options
                .iter()
                .find(|option| option.id == selection.id_of_option)
                .ok_or(ErrorOfPrototypeInspection::UnknownSelection)?;
            if !option
                .items
                .iter()
                .any(|item| item.id == selection.id_of_option_item)
            {
                return Err(ErrorOfPrototypeInspection::UnknownSelection);
            }
        }
        Ok(())
    }

    /// Returns every origin that permits the complete option–item configuration.
    pub fn all_matching_origins(&self, selections: &[OptionSelection]) -> Vec<OriginOfVariant> {
        if self.validate_selection(selections).is_err() {
            return Vec::new();
        }
        self.origin_definitions
            .iter()
            .filter(|origin| {
                origin.options.iter().all(|definition| {
                    selections.iter().any(|selection| {
                        selection.id_of_option == definition.id_of_option
                            && definition
                                .ids_of_allowed_items
                                .contains(&selection.id_of_option_item)
                    })
                })
            })
            .map(|origin| OriginOfVariant {
                id_of_origin_definition: origin.id,
                kind: origin.kind,
                display_name: origin.display_name.clone(),
            })
            .collect()
    }
}

fn build_origin_definition(
    id_of_prototype: IdOfPrototype,
    inspected: &OriginDefinitionInLudiiInspection,
    options_by_name: &HashMap<&str, &OptionOfPrototype>,
) -> Result<OriginDefinitionOfPrototype, ErrorOfPrototypeInspection> {
    let kind = match inspected.kind {
        KindOfOriginDefinitionInLudiiInspection::DefaultGame => KindOfOriginDefinition::DefaultGame,
        KindOfOriginDefinitionInLudiiInspection::Ruleset => KindOfOriginDefinition::Ruleset,
    };

    let mut definitions = Vec::with_capacity(inspected.options.len());
    let mut seen_options = HashSet::with_capacity(inspected.options.len());
    for inspected_option in &inspected.options {
        if !seen_options.insert(inspected_option.name_of_option.as_str()) {
            return Err(ErrorOfPrototypeInspection::DuplicateOptionDefinition {
                origin: inspected.display_name.clone(),
                option: inspected_option.name_of_option.clone(),
            });
        }
        let option = options_by_name
            .get(inspected_option.name_of_option.as_str())
            .copied()
            .ok_or_else(|| ErrorOfPrototypeInspection::UnknownOption {
                origin: inspected.display_name.clone(),
                option: inspected_option.name_of_option.clone(),
            })?;

        let id_of_base_item = option
            .items
            .iter()
            .find(|item| item.name == inspected_option.name_of_base_item)
            .map(|item| item.id)
            .ok_or_else(|| ErrorOfPrototypeInspection::UnknownItem {
                origin: inspected.display_name.clone(),
                item: inspected_option.name_of_base_item.clone(),
            })?;

        let mut ids_of_allowed_items =
            Vec::with_capacity(inspected_option.names_of_allowed_items.len());
        for name_of_item in &inspected_option.names_of_allowed_items {
            let id_of_item = option
                .items
                .iter()
                .find(|item| item.name == *name_of_item)
                .map(|item| item.id)
                .ok_or_else(|| ErrorOfPrototypeInspection::UnknownItem {
                    origin: inspected.display_name.clone(),
                    item: name_of_item.clone(),
                })?;
            if !ids_of_allowed_items.contains(&id_of_item) {
                ids_of_allowed_items.push(id_of_item);
            }
        }

        let selection_mode = match inspected_option.selection_mode {
            SelectionModeOfOriginDefinitionInLudiiInspection::Fixed => {
                SelectionModeOfOriginDefinition::Fixed
            }
            SelectionModeOfOriginDefinitionInLudiiInspection::Variation => {
                SelectionModeOfOriginDefinition::Variation
            }
        };
        let valid_item_set = !(kind == KindOfOriginDefinition::DefaultGame
            && selection_mode != SelectionModeOfOriginDefinition::Fixed)
            && match selection_mode {
                SelectionModeOfOriginDefinition::Fixed => {
                    ids_of_allowed_items.as_slice() == [id_of_base_item]
                }
                SelectionModeOfOriginDefinition::Variation => {
                    !ids_of_allowed_items.is_empty()
                        && ids_of_allowed_items.contains(&id_of_base_item)
                }
            };
        if !valid_item_set {
            return Err(ErrorOfPrototypeInspection::InvalidItemSet {
                origin: inspected.display_name.clone(),
                option: option.name.clone(),
            });
        }

        definitions.push(OptionDefinitionOfOrigin {
            id_of_option: option.id,
            selection_mode,
            id_of_base_item,
            ids_of_allowed_items,
        });
    }

    if definitions.len() != options_by_name.len() {
        return Err(ErrorOfPrototypeInspection::IncompleteOriginDefinition {
            origin: inspected.display_name.clone(),
        });
    }

    Ok(OriginDefinitionOfPrototype {
        id: IdOfOriginDefinition::new_v4(),
        id_of_prototype,
        kind,
        display_name: inspected.display_name.clone(),
        declaration_order: to_u32(inspected.index_of_declaration)?,
        options: definitions,
    })
}

fn to_u32(value: usize) -> Result<u32, ErrorOfPrototypeInspection> {
    u32::try_from(value).map_err(|_| ErrorOfPrototypeInspection::IndexOutOfRange)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::features::variants::materialization::{
        ItemOfLudiiOption, OptionDefinitionOfOriginInLudiiInspection, OptionOfLudiiGameInspection,
        OriginDefinitionInLudiiInspection, SelectionModeOfOriginDefinitionInLudiiInspection,
    };

    fn inspection() -> ResponseOfLudiiGameInspection {
        ResponseOfLudiiGameInspection {
            options: vec![OptionOfLudiiGameInspection {
                index_of_declaration: 0,
                name: "Board Size".to_owned(),
                items: vec![
                    ItemOfLudiiOption {
                        name: "7x7".to_owned(),
                        description: Some("Seven by seven".to_owned()),
                    },
                    ItemOfLudiiOption {
                        name: "8x8".to_owned(),
                        description: None,
                    },
                    ItemOfLudiiOption {
                        name: "9x9".to_owned(),
                        description: None,
                    },
                ],
            }],
            origin_definitions: vec![
                OriginDefinitionInLudiiInspection {
                    kind: KindOfOriginDefinitionInLudiiInspection::DefaultGame,
                    display_name: "Default game".to_owned(),
                    index_of_declaration: 0,
                    options: vec![OptionDefinitionOfOriginInLudiiInspection {
                        name_of_option: "Board Size".to_owned(),
                        selection_mode: SelectionModeOfOriginDefinitionInLudiiInspection::Fixed,
                        name_of_base_item: "7x7".to_owned(),
                        names_of_allowed_items: vec!["7x7".to_owned()],
                    }],
                },
                OriginDefinitionInLudiiInspection {
                    kind: KindOfOriginDefinitionInLudiiInspection::Ruleset,
                    display_name: "Small".to_owned(),
                    index_of_declaration: 1,
                    options: vec![OptionDefinitionOfOriginInLudiiInspection {
                        name_of_option: "Board Size".to_owned(),
                        selection_mode: SelectionModeOfOriginDefinitionInLudiiInspection::Variation,
                        name_of_base_item: "7x7".to_owned(),
                        names_of_allowed_items: vec!["7x7".to_owned(), "8x8".to_owned()],
                    }],
                },
            ],
        }
    }

    #[test]
    fn maps_options_items_and_all_origin_definitions_without_argument_metadata() {
        let inspection =
            InspectionOfPrototype::from_ludii_inspection(IdOfPrototype::new_v4(), &inspection())
                .unwrap();
        assert_eq!(inspection.options.len(), 1);
        assert_eq!(inspection.options[0].items.len(), 3);
        assert_eq!(
            inspection.options[0].items[0].description.as_deref(),
            Some("Seven by seven")
        );
        assert_eq!(inspection.origin_definitions.len(), 2);
        assert_eq!(inspection.origin_definitions[1].display_name, "Small");
        assert_eq!(
            inspection.origin_definitions[1].options[0]
                .ids_of_allowed_items
                .len(),
            2
        );
    }

    #[test]
    fn permits_a_valid_configuration_with_no_matching_origin() {
        let inspected =
            InspectionOfPrototype::from_ludii_inspection(IdOfPrototype::new_v4(), &inspection())
                .unwrap();
        let selection = OptionSelection {
            id_of_option: inspected.options[0].id,
            id_of_option_item: inspected.options[0].items[2].id,
        };
        assert!(
            inspected
                .all_matching_origins(std::slice::from_ref(&selection))
                .is_empty()
        );
        assert_eq!(
            inspected.selections_for_ludii(&[selection]).unwrap()[0].name_of_item,
            "9x9"
        );
    }

    #[test]
    fn finds_every_origin_matching_a_complete_configuration() {
        let inspected =
            InspectionOfPrototype::from_ludii_inspection(IdOfPrototype::new_v4(), &inspection())
                .unwrap();
        let selection = inspected.base_configuration_of_origin(&inspected.origin_definitions[0]);
        let origins = inspected.all_matching_origins(&selection);
        assert_eq!(origins.len(), 2);
        assert_eq!(origins[0].display_name, "Default game");
        assert_eq!(origins[1].display_name, "Small");
    }

    #[test]
    fn rejects_duplicate_option_names() {
        let mut response = inspection();
        response.options.push(response.options[0].clone());
        assert!(matches!(
            InspectionOfPrototype::from_ludii_inspection(IdOfPrototype::new_v4(), &response),
            Err(ErrorOfPrototypeInspection::DuplicateOption(_))
        ));
    }

    #[test]
    fn rejects_duplicate_item_names_within_an_option() {
        let mut response = inspection();
        let duplicate_item = response.options[0].items[0].clone();
        response.options[0].items.push(duplicate_item);
        assert!(matches!(
            InspectionOfPrototype::from_ludii_inspection(IdOfPrototype::new_v4(), &response),
            Err(ErrorOfPrototypeInspection::DuplicateItem { .. })
        ));
    }

    #[test]
    fn rejects_an_origin_that_does_not_define_every_option() {
        let mut response = inspection();
        response.origin_definitions[1].options.clear();
        assert!(matches!(
            InspectionOfPrototype::from_ludii_inspection(IdOfPrototype::new_v4(), &response),
            Err(ErrorOfPrototypeInspection::IncompleteOriginDefinition { .. })
        ));
    }

    #[test]
    fn rejects_variation_on_the_default_game_origin() {
        let mut response = inspection();
        response.origin_definitions[0].options[0].selection_mode =
            SelectionModeOfOriginDefinitionInLudiiInspection::Variation;
        response.origin_definitions[0].options[0].names_of_allowed_items =
            vec!["7x7".to_owned(), "8x8".to_owned()];
        assert!(matches!(
            InspectionOfPrototype::from_ludii_inspection(IdOfPrototype::new_v4(), &response),
            Err(ErrorOfPrototypeInspection::InvalidItemSet { .. })
        ));
    }

    #[test]
    fn rejects_a_fixed_origin_that_allows_a_non_base_item() {
        let mut response = inspection();
        response.origin_definitions[0].options[0].names_of_allowed_items =
            vec!["7x7".to_owned(), "8x8".to_owned()];
        assert!(matches!(
            InspectionOfPrototype::from_ludii_inspection(IdOfPrototype::new_v4(), &response),
            Err(ErrorOfPrototypeInspection::InvalidItemSet { .. })
        ));
    }
}
