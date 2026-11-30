use serde::{Deserialize, Serialize};
use specta::Type;

use super::{
    catalogue::DiagnosticOfVariantCatalogue,
    model::{MetadataOfGame, OriginOfVariant, Variant},
    persistence::CatalogueFromStorage,
};

#[derive(Debug, Clone, Deserialize, Type)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct RequestToUpdateAnnotationsOfVariant {
    pub id_of_prototype: String,
    pub id_of_variant: String,
    pub name: Option<String>,
    pub notes: String,
}

#[derive(Debug, Clone, Deserialize, Type)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct UpdateOfActivationOfVariant {
    pub id_of_variant: String,
    pub is_active: bool,
}

#[derive(Debug, Clone, Deserialize, Type)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct RequestToUpdateActivationOfVariants {
    pub id_of_prototype: String,
    pub updates: Vec<UpdateOfActivationOfVariant>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct DtoOfVariant {
    pub id: String,
    pub id_of_prototype: String,
    pub name: Option<String>,
    pub notes: String,
    pub fingerprint: String,
    pub options_in_effect: Vec<String>,
    pub primary_origin: OriginOfVariant,
    pub origins: Vec<OriginOfVariant>,
    pub metadata_of_game: MetadataOfGame,
    pub is_active: bool,
}

impl From<&Variant> for DtoOfVariant {
    fn from(variant: &Variant) -> Self {
        Self {
            id: variant.id().to_string(),
            id_of_prototype: variant.id_of_prototype().to_string(),
            name: variant.name().map(|name| name.as_ref().to_owned()),
            notes: variant.notes().as_ref().to_owned(),
            fingerprint: variant.fingerprint().to_string(),
            options_in_effect: variant.options_in_effect().to_vec(),
            primary_origin: variant.primary_origin().clone(),
            origins: variant.origins().to_vec(),
            metadata_of_game: variant.metadata_of_game().clone(),
            is_active: variant.is_active(),
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct DtoOfCatalogueOfVariants {
    pub id_of_prototype: String,
    pub variants: Vec<DtoOfVariant>,
    pub diagnostics: Vec<DiagnosticOfVariantCatalogue>,
    pub count_of_candidates: u32,
    pub count_of_successful_candidates: u32,
    pub count_of_failed_candidates: u32,
}

impl From<CatalogueFromStorage> for DtoOfCatalogueOfVariants {
    fn from(catalogue: CatalogueFromStorage) -> Self {
        Self {
            id_of_prototype: catalogue.id_of_prototype.to_string(),
            variants: catalogue.variants.iter().map(DtoOfVariant::from).collect(),
            diagnostics: catalogue.diagnostics,
            count_of_candidates: catalogue.count_of_candidates,
            count_of_successful_candidates: catalogue.count_of_successful_candidates,
            count_of_failed_candidates: catalogue.count_of_failed_candidates,
        }
    }
}

#[cfg(test)]
mod tests {
    use super::DtoOfVariant;
    use crate::{
        features::variants::model::{
            AttributesOfVariant, MetadataOfGame, OriginOfVariant, Variant,
        },
        shared::domain::ids::IdOfPrototype,
    };

    #[test]
    fn variant_dto_serializes_options_in_effect_without_legacy_field_name() {
        let variant = Variant::build(AttributesOfVariant {
            id_of_prototype: IdOfPrototype::new_v4(),
            name: None,
            notes: "Test notes".to_owned(),
            options_in_effect: vec!["Players/2".to_owned()],
            origins: vec![OriginOfVariant::DefaultGame],
            metadata_of_game: MetadataOfGame::default(),
            is_active: true,
        })
        .unwrap();

        let value = serde_json::to_value(DtoOfVariant::from(&variant)).unwrap();

        assert_eq!(value["optionsInEffect"], serde_json::json!(["Players/2"]));
        assert!(value.get("effectiveOptions").is_none());
    }
}
