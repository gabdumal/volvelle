use serde::{Deserialize, Serialize};
use specta::Type;

use super::{
    inspection::{
        InspectionOfPrototype, OptionCategoryOfPrototype, OptionSelection,
        OriginDefinitionOfPrototype, OriginOfVariant,
    },
    model::Variant,
};

#[derive(Debug, Clone, Deserialize, Type)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct RequestToCreateVariant {
    pub id_of_prototype: String,
    pub name: Option<String>,
    pub notes: String,
    pub option_selections: Vec<OptionSelection>,
    pub is_active: bool,
}

#[derive(Debug, Clone, Deserialize, Type)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct RequestToUpdateVariantAnnotations {
    pub id_of_prototype: String,
    pub id_of_variant: String,
    pub name: Option<String>,
    pub notes: String,
}

#[derive(Debug, Clone, Deserialize, Type)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct VariantActivationUpdate {
    pub id_of_variant: String,
    pub is_active: bool,
}

#[derive(Debug, Clone, Deserialize, Type)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct RequestToUpdateVariantActivations {
    pub id_of_prototype: String,
    pub updates: Vec<VariantActivationUpdate>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct VariantInPrototypeList {
    pub id: String,
    pub id_of_prototype: String,
    pub name: Option<String>,
    pub notes: String,
    pub fingerprint: String,
    pub options_in_effect: Vec<String>,
    pub option_selections: Vec<OptionSelection>,
    pub origins: Vec<OriginOfVariant>,
    pub is_active: bool,
}

impl From<&Variant> for VariantInPrototypeList {
    fn from(variant: &Variant) -> Self {
        Self {
            id: variant.id().to_string(),
            id_of_prototype: variant.id_of_prototype().to_string(),
            name: variant.name().map(|name| name.as_ref().to_owned()),
            notes: variant.notes().as_ref().to_owned(),
            fingerprint: variant.fingerprint().to_string(),
            options_in_effect: variant.options_in_effect().to_vec(),
            option_selections: variant.option_selections().to_vec(),
            origins: variant.origins().to_vec(),
            is_active: variant.is_active(),
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct ResponseOfVariantUpdate {
    pub id: String,
    pub id_of_prototype: String,
    pub name: Option<String>,
    pub notes: String,
    pub fingerprint: String,
    pub options_in_effect: Vec<String>,
    pub option_selections: Vec<OptionSelection>,
    pub origins: Vec<OriginOfVariant>,
    pub is_active: bool,
}

impl From<VariantInPrototypeList> for ResponseOfVariantUpdate {
    fn from(variant: VariantInPrototypeList) -> Self {
        Self {
            id: variant.id,
            id_of_prototype: variant.id_of_prototype,
            name: variant.name,
            notes: variant.notes,
            fingerprint: variant.fingerprint,
            options_in_effect: variant.options_in_effect,
            option_selections: variant.option_selections,
            origins: variant.origins,
            is_active: variant.is_active,
        }
    }
}

impl From<&Variant> for ResponseOfVariantUpdate {
    fn from(variant: &Variant) -> Self {
        VariantInPrototypeList::from(variant).into()
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct ResponseOfVariantCreation {
    pub variant: VariantInPrototypeList,
    pub already_existed: bool,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct ResponseOfVariantCreationRequirements {
    pub id_of_prototype: String,
    pub default_origin_definition: OriginDefinitionOfPrototype,
    pub categories_of_options: Vec<OptionCategoryOfPrototype>,
}

impl ResponseOfVariantCreationRequirements {
    pub fn new(id_of_prototype: String, inspection: InspectionOfPrototype) -> Self {
        Self {
            id_of_prototype,
            default_origin_definition: inspection.default_origin_definition().clone(),
            categories_of_options: inspection.categories_of_options,
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct ResponseOfPrototypeConfiguration {
    pub id_of_prototype: String,
    pub categories_of_options: Vec<OptionCategoryOfPrototype>,
    pub origin_definitions: Vec<OriginDefinitionOfPrototype>,
}

impl ResponseOfPrototypeConfiguration {
    pub fn new(id_of_prototype: String, inspection: InspectionOfPrototype) -> Self {
        Self {
            id_of_prototype,
            categories_of_options: inspection.categories_of_options,
            origin_definitions: inspection.origin_definitions,
        }
    }
}

#[cfg(test)]
mod tests {
    use super::{
        ResponseOfVariantCreationRequirements, ResponseOfVariantUpdate, VariantInPrototypeList,
    };
    use crate::{
        features::variants::{
            inspection::{
                KindOfOriginDefinition, OptionSelection, OriginDefinitionOfPrototype,
                OriginOfVariant,
            },
            model::{AttributesOfVariant, Variant},
        },
        shared::domain::ids::{IdOfOptionCategory, IdOfOptionItem, IdOfPrototype},
    };

    #[test]
    fn variant_list_item_contains_option_selections_and_zero_or_more_origins() {
        let variant = Variant::build(AttributesOfVariant {
            id_of_prototype: IdOfPrototype::new_v4(),
            name: None,
            notes: "Test notes".to_owned(),
            options_in_effect: vec!["Players/2".to_owned()],
            option_selections: vec![OptionSelection {
                id_of_option_category: IdOfOptionCategory::new_v4(),
                id_of_option_item: IdOfOptionItem::new_v4(),
            }],
            origins: Vec::<OriginOfVariant>::new(),
            is_active: false,
        })
        .unwrap();

        let value = serde_json::to_value(VariantInPrototypeList::from(&variant)).unwrap();

        assert_eq!(value["optionsInEffect"], serde_json::json!(["Players/2"]));
        assert_eq!(value["optionSelections"].as_array().unwrap().len(), 1);
        assert_eq!(value["origins"], serde_json::json!([]));
        assert!(value.get("primaryOrigin").is_none());

        let updated = serde_json::to_value(ResponseOfVariantUpdate::from(&variant)).unwrap();
        assert_eq!(updated, value);
    }

    #[test]
    fn creation_requirements_response_contains_only_inspection_requirements() {
        let id_of_prototype = crate::shared::domain::ids::IdOfPrototype::new_v4();
        let inspection = crate::features::variants::inspection::InspectionOfPrototype {
            categories_of_options: vec![],
            origin_definitions: vec![OriginDefinitionOfPrototype {
                id: crate::shared::domain::ids::IdOfOriginDefinition::new_v4(),
                id_of_prototype,
                kind: KindOfOriginDefinition::DefaultGame,
                display_name: "Default game".to_owned(),
                declaration_order: 0,
                priority: 0,
                categories: vec![],
            }],
        };
        let response =
            ResponseOfVariantCreationRequirements::new(id_of_prototype.to_string(), inspection);

        let value = serde_json::to_value(response).unwrap();
        assert!(value.get("defaultOriginDefinition").is_some());
        assert!(value.get("categoriesOfOptions").is_some());
        assert!(value.get("originDefinitions").is_none());
        assert!(value.get("variants").is_none());
    }
}
