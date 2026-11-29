use serde::{Deserialize, Serialize};
use specta::Type;

use super::{
    catalogue::VariantCatalogueDiagnostic,
    model::{GameMetadata, Variant, VariantOrigin},
    persistence::StoredVariantCatalogue,
};

#[derive(Debug, Clone, Deserialize, Type)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct UpdateRequestOfVariantAnnotations {
    pub id_of_prototype: String,
    pub id_of_variant: String,
    pub name: Option<String>,
    pub notes: String,
}

#[derive(Debug, Clone, Deserialize, Type)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct UpdateOfVariantActivation {
    pub id_of_variant: String,
    pub is_active: bool,
}

#[derive(Debug, Clone, Deserialize, Type)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct UpdateRequestOfVariantActivation {
    pub id_of_prototype: String,
    pub updates: Vec<UpdateOfVariantActivation>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct DtoOfVariant {
    pub id: String,
    pub id_of_prototype: String,
    pub name: Option<String>,
    pub notes: String,
    pub fingerprint: String,
    pub effective_options: Vec<String>,
    pub primary_origin: VariantOrigin,
    pub origins: Vec<VariantOrigin>,
    pub game_metadata: GameMetadata,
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
            effective_options: variant.effective_options().to_vec(),
            primary_origin: variant.primary_origin().clone(),
            origins: variant.origins().to_vec(),
            game_metadata: variant.game_metadata().clone(),
            is_active: variant.is_active(),
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct DtoOfVariantCatalogue {
    pub id_of_prototype: String,
    pub variants: Vec<DtoOfVariant>,
    pub diagnostics: Vec<VariantCatalogueDiagnostic>,
    pub candidate_count: u32,
    pub successful_candidate_count: u32,
    pub failed_candidate_count: u32,
}

impl From<StoredVariantCatalogue> for DtoOfVariantCatalogue {
    fn from(catalogue: StoredVariantCatalogue) -> Self {
        Self {
            id_of_prototype: catalogue.id_of_prototype.to_string(),
            variants: catalogue.variants.iter().map(DtoOfVariant::from).collect(),
            diagnostics: catalogue.diagnostics,
            candidate_count: catalogue.candidate_count,
            successful_candidate_count: catalogue.successful_candidate_count,
            failed_candidate_count: catalogue.failed_candidate_count,
        }
    }
}
