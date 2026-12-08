use std::collections::{HashMap, HashSet};

use serde::{Deserialize, Serialize};
use specta::Type;
use thiserror::Error;

use crate::{
    features::variants::model::MetadataOfGame,
    shared::domain::ids::{
        IdOfOptionCategory, IdOfOptionItem, IdOfOriginDefinition, IdOfPrototype,
    },
};

use super::materialization::{
    KindOfOriginDefinitionInLudiiInspection, OriginDefinitionInLudiiInspection,
    ResponseOfLudiiGameInspection, SelectionModeOfOriginDefinitionInLudiiInspection,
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

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct OptionSelection {
    #[specta(type = String)]
    pub id_of_option_category: IdOfOptionCategory,
    #[specta(type = String)]
    pub id_of_option_item: IdOfOptionItem,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct ArgumentOfOptionItem {
    pub name: String,
    pub expression: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct OptionItemOfCategory {
    #[specta(type = String)]
    pub id: IdOfOptionItem,
    pub headings_of_menu: Vec<String>,
    pub selection: String,
    pub description: Option<String>,
    pub priority: i32,
    pub declaration_order: u32,
    pub arguments: Vec<ArgumentOfOptionItem>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct OptionCategoryOfPrototype {
    #[specta(type = String)]
    pub id: IdOfOptionCategory,
    #[specta(type = String)]
    pub id_of_prototype: IdOfPrototype,
    pub tag: String,
    pub heading: String,
    pub tags_of_arguments: Vec<String>,
    pub declaration_order: u32,
    pub items: Vec<OptionItemOfCategory>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct CategoryOfOriginDefinition {
    #[specta(type = String)]
    pub id_of_option_category: IdOfOptionCategory,
    pub selection_mode: SelectionModeOfOriginDefinition,
    #[specta(type = String)]
    pub id_of_base_option_item: IdOfOptionItem,
    #[specta(type = Vec<String>)]
    pub ids_of_allowed_option_items: Vec<IdOfOptionItem>,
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
    pub priority: i32,
    pub categories: Vec<CategoryOfOriginDefinition>,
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
    pub metadata_of_game: MetadataOfGame,
    pub default_options_in_effect: Vec<String>,
    pub categories_of_options: Vec<OptionCategoryOfPrototype>,
    pub origin_definitions: Vec<OriginDefinitionOfPrototype>,
}

#[derive(Debug, Error)]
pub enum ErrorOfPrototypeInspection {
    #[error("The Ludii inspection contains duplicate option category heading '{0}'.")]
    DuplicateOptionCategory(String),
    #[error(
        "The Ludii inspection contains duplicate selection '{selection}' in category '{category}'."
    )]
    DuplicateOptionSelection { category: String, selection: String },
    #[error("Origin Definition '{origin}' refers to unknown option category '{category}'.")]
    UnknownOptionCategory { origin: String, category: String },
    #[error("Origin Definition '{origin}' refers to unknown option selection '{selection}'.")]
    UnknownOptionSelection { origin: String, selection: String },
    #[error("The Ludii inspection index exceeds the supported 32-bit range.")]
    IndexOutOfRange,
    #[error(
        "Origin Definition '{origin}' must define exactly one base selection per option category."
    )]
    InvalidBaseSelection { origin: String },
    #[error(
        "Origin Definition '{origin}' has an invalid fixed/variation selection set for '{category}'."
    )]
    InvalidSelectionSet { origin: String, category: String },
    #[error("The Ludii inspection must contain exactly one Default Game Origin Definition.")]
    InvalidDefaultOriginCount,
}

impl InspectionOfPrototype {
    pub fn from_ludii_inspection(
        id_of_prototype: IdOfPrototype,
        inspection: &ResponseOfLudiiGameInspection,
    ) -> Result<Self, ErrorOfPrototypeInspection> {
        let mut categories_of_options = Vec::with_capacity(inspection.categories_of_options.len());
        let mut ids_by_category_heading = HashMap::new();

        for category in &inspection.categories_of_options {
            if ids_by_category_heading.contains_key(&category.heading) {
                return Err(ErrorOfPrototypeInspection::DuplicateOptionCategory(
                    category.heading.clone(),
                ));
            }

            let id_of_option_category = IdOfOptionCategory::new_v4();
            ids_by_category_heading.insert(category.heading.clone(), id_of_option_category);
            let mut seen_selections = HashSet::new();
            let mut items = Vec::with_capacity(category.choices.len());

            for (declaration_order, choice) in category.choices.iter().enumerate() {
                if !seen_selections.insert(choice.selection.clone()) {
                    return Err(ErrorOfPrototypeInspection::DuplicateOptionSelection {
                        category: category.heading.clone(),
                        selection: choice.selection.clone(),
                    });
                }

                items.push(OptionItemOfCategory {
                    id: IdOfOptionItem::new_v4(),
                    headings_of_menu: choice.headings_of_menu.clone(),
                    selection: choice.selection.clone(),
                    description: choice.description.clone(),
                    priority: choice.priority,
                    declaration_order: to_u32(declaration_order)?,
                    arguments: choice
                        .arguments
                        .iter()
                        .map(|argument| ArgumentOfOptionItem {
                            name: argument.name.clone(),
                            expression: argument.expression.clone(),
                        })
                        .collect(),
                });
            }

            categories_of_options.push(OptionCategoryOfPrototype {
                id: id_of_option_category,
                id_of_prototype,
                tag: category.tag.clone(),
                heading: category.heading.clone(),
                tags_of_arguments: category.tags_of_arguments.clone(),
                declaration_order: to_u32(category.index_of_declaration)?,
                items,
            });
        }

        let categories_by_heading = categories_of_options
            .iter()
            .map(|category| (category.heading.as_str(), category))
            .collect::<HashMap<_, _>>();
        let mut origin_definitions = Vec::with_capacity(inspection.origin_definitions.len());

        for inspected_origin in &inspection.origin_definitions {
            origin_definitions.push(build_origin_definition(
                id_of_prototype,
                inspected_origin,
                &categories_by_heading,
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
            metadata_of_game: MetadataOfGame {
                name: inspection.metadata_of_game.name.clone(),
                count_of_players: inspection.metadata_of_game.count_of_players,
                count_of_board_sites: inspection.metadata_of_game.count_of_board_sites,
            },
            default_options_in_effect: inspection.default_options_in_effect.clone(),
            categories_of_options,
            origin_definitions,
        })
    }

    pub fn base_configuration_of_origin(
        &self,
        origin: &OriginDefinitionOfPrototype,
    ) -> Vec<OptionSelection> {
        origin
            .categories
            .iter()
            .map(|category| OptionSelection {
                id_of_option_category: category.id_of_option_category,
                id_of_option_item: category.id_of_base_option_item,
            })
            .collect()
    }

    /// Resolves a complete, valid selection into Ludii settings in declaration order.
    pub fn settings_of_selection(
        &self,
        selections: &[OptionSelection],
    ) -> Result<Vec<String>, ErrorOfPrototypeInspection> {
        if selections.len() != self.categories_of_options.len() {
            return Err(ErrorOfPrototypeInspection::InvalidSelectionSet {
                origin: "Submitted configuration".to_owned(),
                category: "all option categories".to_owned(),
            });
        }

        let mut selections_by_category = HashMap::with_capacity(selections.len());
        for selection in selections {
            if selections_by_category
                .insert(selection.id_of_option_category, selection.id_of_option_item)
                .is_some()
            {
                return Err(ErrorOfPrototypeInspection::InvalidSelectionSet {
                    origin: "Submitted configuration".to_owned(),
                    category: "duplicate option category".to_owned(),
                });
            }
        }

        self.categories_of_options
            .iter()
            .map(|category| {
                let id_of_item = selections_by_category.get(&category.id).ok_or_else(|| {
                    ErrorOfPrototypeInspection::InvalidSelectionSet {
                        origin: "Submitted configuration".to_owned(),
                        category: category.heading.clone(),
                    }
                })?;
                category
                    .items
                    .iter()
                    .find(|item| item.id == *id_of_item)
                    .map(|item| item.selection.clone())
                    .ok_or_else(|| ErrorOfPrototypeInspection::UnknownOptionSelection {
                        origin: "Submitted configuration".to_owned(),
                        selection: id_of_item.to_string(),
                    })
            })
            .collect()
    }

    pub fn selections_for_settings(
        &self,
        settings: &[String],
    ) -> Result<Vec<OptionSelection>, ErrorOfPrototypeInspection> {
        if settings.len() != self.categories_of_options.len() {
            return Err(ErrorOfPrototypeInspection::InvalidSelectionSet {
                origin: "Submitted configuration".to_owned(),
                category: "all option categories".to_owned(),
            });
        }
        let mut unique_settings = HashSet::with_capacity(settings.len());
        if settings
            .iter()
            .any(|setting| !unique_settings.insert(setting.as_str()))
        {
            return Err(ErrorOfPrototypeInspection::InvalidSelectionSet {
                origin: "Submitted configuration".to_owned(),
                category: "duplicate option selection".to_owned(),
            });
        }

        let mut selections = Vec::with_capacity(self.categories_of_options.len());
        for category in &self.categories_of_options {
            let matching_items = category
                .items
                .iter()
                .filter(|item| settings.iter().any(|setting| setting == &item.selection))
                .collect::<Vec<_>>();
            if matching_items.len() != 1 {
                return Err(ErrorOfPrototypeInspection::InvalidSelectionSet {
                    origin: "Submitted configuration".to_owned(),
                    category: category.heading.clone(),
                });
            }
            selections.push(OptionSelection {
                id_of_option_category: category.id,
                id_of_option_item: matching_items[0].id,
            });
        }

        let matched_settings = selections
            .iter()
            .filter_map(|selection| {
                self.categories_of_options
                    .iter()
                    .find(|category| category.id == selection.id_of_option_category)
                    .and_then(|category| {
                        category
                            .items
                            .iter()
                            .find(|item| item.id == selection.id_of_option_item)
                    })
                    .map(|item| item.selection.as_str())
            })
            .collect::<HashSet<_>>();
        if matched_settings.len() != settings.len()
            || settings
                .iter()
                .any(|setting| !matched_settings.contains(setting.as_str()))
        {
            return Err(ErrorOfPrototypeInspection::InvalidSelectionSet {
                origin: "Submitted configuration".to_owned(),
                category: "all option categories".to_owned(),
            });
        }
        Ok(selections)
    }

    pub fn all_matching_origins(&self, selections: &[OptionSelection]) -> Vec<OriginOfVariant> {
        if selections.len() != self.categories_of_options.len() {
            return Vec::new();
        }
        let selections_by_category = selections
            .iter()
            .map(|selection| (selection.id_of_option_category, selection.id_of_option_item))
            .collect::<HashMap<_, _>>();
        if selections_by_category.len() != selections.len()
            || self.categories_of_options.iter().any(|category| {
                selections_by_category
                    .get(&category.id)
                    .is_none_or(|id| !category.items.iter().any(|item| item.id == *id))
            })
        {
            return Vec::new();
        }

        self.origin_definitions
            .iter()
            .filter(|origin| {
                origin.categories.iter().all(|category| {
                    selections_by_category
                        .get(&category.id_of_option_category)
                        .is_some_and(|id_of_item| {
                            category.ids_of_allowed_option_items.contains(id_of_item)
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
    categories_by_heading: &HashMap<&str, &OptionCategoryOfPrototype>,
) -> Result<OriginDefinitionOfPrototype, ErrorOfPrototypeInspection> {
    let kind = match inspected.kind {
        KindOfOriginDefinitionInLudiiInspection::DefaultGame => KindOfOriginDefinition::DefaultGame,
        KindOfOriginDefinitionInLudiiInspection::Ruleset => KindOfOriginDefinition::Ruleset,
    };

    let mut categories = Vec::with_capacity(inspected.categories.len());
    let mut seen_categories = HashSet::new();

    for inspected_category in &inspected.categories {
        if !seen_categories.insert(inspected_category.heading_of_option_category.clone()) {
            return Err(ErrorOfPrototypeInspection::InvalidSelectionSet {
                origin: inspected.display_name.clone(),
                category: inspected_category.heading_of_option_category.clone(),
            });
        }
        let category = categories_by_heading
            .get(inspected_category.heading_of_option_category.as_str())
            .copied()
            .ok_or_else(|| ErrorOfPrototypeInspection::UnknownOptionCategory {
                origin: inspected.display_name.clone(),
                category: inspected_category.heading_of_option_category.clone(),
            })?;

        let mode = match inspected_category.selection_mode {
            SelectionModeOfOriginDefinitionInLudiiInspection::Fixed => {
                SelectionModeOfOriginDefinition::Fixed
            }
            SelectionModeOfOriginDefinitionInLudiiInspection::Variation => {
                SelectionModeOfOriginDefinition::Variation
            }
        };
        let id_of_base_option_item = category
            .items
            .iter()
            .find(|item| item.selection == inspected_category.selection_of_base)
            .map(|item| item.id)
            .ok_or_else(|| ErrorOfPrototypeInspection::UnknownOptionSelection {
                origin: inspected.display_name.clone(),
                selection: inspected_category.selection_of_base.clone(),
            })?;

        let mut ids_of_allowed_option_items =
            Vec::with_capacity(inspected_category.selections.len());
        for selection in &inspected_category.selections {
            let id_of_item = category
                .items
                .iter()
                .find(|item| item.selection == *selection)
                .map(|item| item.id)
                .ok_or_else(|| ErrorOfPrototypeInspection::UnknownOptionSelection {
                    origin: inspected.display_name.clone(),
                    selection: selection.clone(),
                })?;
            if !ids_of_allowed_option_items.contains(&id_of_item) {
                ids_of_allowed_option_items.push(id_of_item);
            }
        }

        let is_valid_set = match mode {
            SelectionModeOfOriginDefinition::Fixed => {
                ids_of_allowed_option_items.len() == 1
                    && ids_of_allowed_option_items[0] == id_of_base_option_item
            }
            SelectionModeOfOriginDefinition::Variation => {
                !ids_of_allowed_option_items.is_empty()
                    && ids_of_allowed_option_items.contains(&id_of_base_option_item)
            }
        };
        if !is_valid_set {
            return Err(ErrorOfPrototypeInspection::InvalidSelectionSet {
                origin: inspected.display_name.clone(),
                category: category.heading.clone(),
            });
        }

        categories.push(CategoryOfOriginDefinition {
            id_of_option_category: category.id,
            selection_mode: mode,
            id_of_base_option_item,
            ids_of_allowed_option_items,
        });
    }

    if categories.len() != categories_by_heading.len() {
        return Err(ErrorOfPrototypeInspection::InvalidSelectionSet {
            origin: inspected.display_name.clone(),
            category: "all option categories".to_owned(),
        });
    }

    Ok(OriginDefinitionOfPrototype {
        id: IdOfOriginDefinition::new_v4(),
        id_of_prototype,
        kind,
        display_name: inspected.display_name.clone(),
        declaration_order: to_u32(inspected.index_of_declaration)?,
        priority: inspected.priority,
        categories,
    })
}

fn to_u32(value: usize) -> Result<u32, ErrorOfPrototypeInspection> {
    u32::try_from(value).map_err(|_| ErrorOfPrototypeInspection::IndexOutOfRange)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::features::variants::materialization::{
        CategoryOfOriginDefinitionInLudiiInspection, GameMetadata,
        KindOfOriginDefinitionInLudiiInspection, OptionArgument, OptionCategory, OptionChoice,
        OriginDefinitionInLudiiInspection, ResponseOfLudiiGameInspection,
        SelectionModeOfOriginDefinitionInLudiiInspection,
    };

    fn inspection() -> ResponseOfLudiiGameInspection {
        ResponseOfLudiiGameInspection {
            metadata_of_game: GameMetadata::default(),
            default_options_in_effect: vec!["Board Size/7".to_owned()],
            categories_of_options: vec![OptionCategory {
                index_of_declaration: 0,
                heading: "Board Size".to_owned(),
                tag: "Board".to_owned(),
                tags_of_arguments: vec!["size".to_owned()],
                choices: vec![
                    OptionChoice {
                        headings_of_menu: vec!["Board Size".to_owned(), "7".to_owned()],
                        selection: "Board Size/7".to_owned(),
                        description: None,
                        priority: 1,
                        arguments: vec![OptionArgument {
                            name: "boardSize".to_owned(),
                            expression: "7".to_owned(),
                        }],
                    },
                    OptionChoice {
                        headings_of_menu: vec!["Board Size".to_owned(), "8".to_owned()],
                        selection: "Board Size/8".to_owned(),
                        description: None,
                        priority: 0,
                        arguments: Vec::new(),
                    },
                    OptionChoice {
                        headings_of_menu: vec!["Board Size".to_owned(), "9".to_owned()],
                        selection: "Board Size/9".to_owned(),
                        description: None,
                        priority: 0,
                        arguments: Vec::new(),
                    },
                ],
            }],
            origin_definitions: vec![
                OriginDefinitionInLudiiInspection {
                    kind: KindOfOriginDefinitionInLudiiInspection::DefaultGame,
                    display_name: "Default Game".to_owned(),
                    index_of_declaration: 0,
                    priority: 0,
                    categories: vec![CategoryOfOriginDefinitionInLudiiInspection {
                        heading_of_option_category: "Board Size".to_owned(),
                        selection_mode: SelectionModeOfOriginDefinitionInLudiiInspection::Fixed,
                        selection_of_base: "Board Size/7".to_owned(),
                        selections: vec!["Board Size/7".to_owned()],
                    }],
                },
                OriginDefinitionInLudiiInspection {
                    kind: KindOfOriginDefinitionInLudiiInspection::Ruleset,
                    display_name: "Small".to_owned(),
                    index_of_declaration: 1,
                    priority: 0,
                    categories: vec![CategoryOfOriginDefinitionInLudiiInspection {
                        heading_of_option_category: "Board Size".to_owned(),
                        selection_mode: SelectionModeOfOriginDefinitionInLudiiInspection::Variation,
                        selection_of_base: "Board Size/7".to_owned(),
                        selections: vec!["Board Size/7".to_owned(), "Board Size/8".to_owned()],
                    }],
                },
            ],
        }
    }

    #[test]
    fn creates_durable_option_and_origin_definitions_without_generating_variation_products() {
        let inspected =
            InspectionOfPrototype::from_ludii_inspection(IdOfPrototype::new_v4(), &inspection())
                .unwrap();
        assert_eq!(inspected.categories_of_options.len(), 1);
        assert_eq!(inspected.categories_of_options[0].items.len(), 3);
        assert_eq!(
            inspected.categories_of_options[0].items[0].arguments,
            vec![ArgumentOfOptionItem {
                name: "boardSize".to_owned(),
                expression: "7".to_owned(),
            }]
        );
        assert_eq!(inspected.origin_definitions.len(), 2);
        assert_eq!(inspected.origin_definitions[1].display_name, "Small");
        assert_eq!(
            inspected.origin_definitions[1].categories[0]
                .ids_of_allowed_option_items
                .len(),
            2
        );
    }

    #[test]
    fn permits_a_valid_configuration_with_no_matching_origin_definition() {
        let inspected =
            InspectionOfPrototype::from_ludii_inspection(IdOfPrototype::new_v4(), &inspection())
                .unwrap();
        let selection = inspected
            .selections_for_settings(&["Board Size/9".to_owned()])
            .unwrap();
        assert!(inspected.all_matching_origins(&selection).is_empty());
        assert_eq!(
            inspected.settings_of_selection(&selection).unwrap(),
            vec!["Board Size/9".to_owned()]
        );
    }

    #[test]
    fn discovers_every_origin_matching_a_configuration() {
        let inspected =
            InspectionOfPrototype::from_ludii_inspection(IdOfPrototype::new_v4(), &inspection())
                .unwrap();
        let selection = inspected.base_configuration_of_origin(&inspected.origin_definitions[0]);
        let origins = inspected.all_matching_origins(&selection);
        assert_eq!(origins.len(), 2);
        assert_eq!(origins[0].display_name, "Default Game");
        assert_eq!(origins[1].display_name, "Small");
    }
}
