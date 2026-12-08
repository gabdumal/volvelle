use serde::{Deserialize, Serialize};
use specta::Type;

use super::{
    inspection::{
        InspectionOfPrototype, OptionCategoryOfPrototype, OptionSelection,
        OriginDefinitionOfPrototype, OriginOfVariant,
    },
    materialization::DiagnosticOfAutomaticVariantMaterialization,
    model::{MetadataOfGame, Variant},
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
    pub metadata_of_game: MetadataOfGame,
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
            metadata_of_game: variant.metadata_of_game().clone(),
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
    pub metadata_of_game: MetadataOfGame,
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
            metadata_of_game: variant.metadata_of_game,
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
    pub metadata_of_game: MetadataOfGame,
    pub default_options_in_effect: Vec<String>,
    pub categories_of_options: Vec<super::inspection::OptionCategoryOfPrototype>,
}

impl ResponseOfVariantCreationRequirements {
    pub fn new(id_of_prototype: String, inspection: InspectionOfPrototype) -> Self {
        Self {
            id_of_prototype,
            metadata_of_game: inspection.metadata_of_game,
            default_options_in_effect: inspection.default_options_in_effect,
            categories_of_options: inspection.categories_of_options,
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct ResponseOfAutomaticVariantMaterialization {
    pub id_of_prototype: String,
    pub diagnostics: Vec<DiagnosticOfAutomaticVariantMaterialization>,
    pub count_of_automatic_base_configurations: u32,
    pub count_of_successful_automatic_base_configurations: u32,
    pub count_of_failed_automatic_base_configurations: u32,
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

impl ResponseOfAutomaticVariantMaterialization {
    pub fn from_storage(
        id_of_prototype: String,
        materialization: super::persistence::SummaryOfAutomaticVariantMaterializationFromDatabase,
    ) -> Self {
        Self {
            id_of_prototype,
            diagnostics: materialization.diagnostics,
            count_of_automatic_base_configurations: materialization.count_of_candidates,
            count_of_successful_automatic_base_configurations: materialization
                .count_of_successful_candidates,
            count_of_failed_automatic_base_configurations: materialization
                .count_of_failed_candidates,
        }
    }
}

#[cfg(test)]
mod tests {
    use super::{
        ResponseOfAutomaticVariantMaterialization, ResponseOfVariantCreationRequirements,
        ResponseOfVariantUpdate, VariantInPrototypeList,
    };
    use crate::{
        features::variants::{
            inspection::{OptionSelection, OriginOfVariant},
            model::{AttributesOfVariant, MetadataOfGame, Variant},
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
            metadata_of_game: MetadataOfGame::default(),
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
            metadata_of_game: MetadataOfGame::default(),
            default_options_in_effect: vec!["Players/2".to_owned()],
            categories_of_options: vec![],
            origin_definitions: vec![],
        };
        let response =
            ResponseOfVariantCreationRequirements::new(id_of_prototype.to_string(), inspection);

        let value = serde_json::to_value(response).unwrap();
        assert!(value.get("metadataOfGame").is_some());
        assert!(value.get("defaultOptionsInEffect").is_some());
        assert!(value.get("categoriesOfOptions").is_some());
        assert!(value.get("originDefinitions").is_none());
        assert!(value.get("variants").is_none());
        assert!(value.get("diagnostics").is_none());
        assert!(value.get("countOfAutomaticBaseConfigurations").is_none());
    }

    #[test]
    fn automatic_materialization_response_contains_only_counts_and_diagnostics() {
        let response = ResponseOfAutomaticVariantMaterialization::from_storage(
            crate::shared::domain::ids::IdOfPrototype::new_v4().to_string(),
            super::super::persistence::SummaryOfAutomaticVariantMaterializationFromDatabase {
                count_of_candidates: 3,
                count_of_successful_candidates: 2,
                count_of_failed_candidates: 1,
                diagnostics: vec![],
            },
        );

        let value = serde_json::to_value(response).unwrap();
        assert_eq!(value["countOfAutomaticBaseConfigurations"], 3);
        assert_eq!(value["countOfSuccessfulAutomaticBaseConfigurations"], 2);
        assert_eq!(value["countOfFailedAutomaticBaseConfigurations"], 1);
        assert!(value["diagnostics"].as_array().unwrap().is_empty());
        assert!(value.get("inspection").is_none());
        assert!(value.get("variants").is_none());
    }
}
