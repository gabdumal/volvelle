use serde::{Deserialize, Serialize};
use specta::Type;

use super::{
    catalogue::DiagnosticOfAutomaticVariantMaterialization,
    inspection::{InspectionOfPrototype, OptionSelection, OriginOfVariant},
    model::{MetadataOfGame, Variant},
    persistence::CatalogueFromStorage,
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

/// Transitional response name for the existing Prototype workspace read.
/// Milestone 2 splits this composite into independent read operations.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct ResponseOfPrototypeVariantWorkspace {
    pub id_of_prototype: String,
    pub inspection: InspectionOfPrototype,
    pub variants: Vec<VariantInPrototypeList>,
    pub diagnostics: Vec<DiagnosticOfAutomaticVariantMaterialization>,
    pub count_of_automatic_base_configurations: u32,
    pub count_of_successful_automatic_base_configurations: u32,
    pub count_of_failed_automatic_base_configurations: u32,
}

impl From<CatalogueFromStorage> for ResponseOfPrototypeVariantWorkspace {
    fn from(catalogue: CatalogueFromStorage) -> Self {
        Self {
            id_of_prototype: catalogue.id_of_prototype.to_string(),
            inspection: catalogue.inspection,
            variants: catalogue
                .variants
                .iter()
                .map(VariantInPrototypeList::from)
                .collect(),
            diagnostics: catalogue.diagnostics,
            count_of_automatic_base_configurations: catalogue.count_of_candidates,
            count_of_successful_automatic_base_configurations: catalogue
                .count_of_successful_candidates,
            count_of_failed_automatic_base_configurations: catalogue.count_of_failed_candidates,
        }
    }
}

#[cfg(test)]
mod tests {
    use super::{ResponseOfVariantUpdate, VariantInPrototypeList};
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
}
