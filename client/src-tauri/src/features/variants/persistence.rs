use thiserror::Error;

use crate::{features::variants::errors::ErrorOfVariant, shared::domain::ids::IdOfVariant};

mod inspection;
mod listing;
mod mapping;
mod materialization;
mod updates;
mod variants;

#[cfg(test)]
mod tests;

/// A requested activation change for one Variant.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct ChangeOfVariantActivation {
    pub id_of_variant: IdOfVariant,
    pub is_active: bool,
}

#[derive(Debug, Error)]
pub enum ErrorOfVariantPersistence {
    #[error("Variant persistence operation failed: {0}")]
    Storage(#[from] sqlx::Error),
    #[error("Variant JSON serialization failed: {0}")]
    Serialization(#[from] serde_json::Error),
    #[error("Stored variant data is invalid: {0}")]
    InvalidStoredData(String),
    #[error("The requested prototype was not found.")]
    PrototypeNotFound,
    #[error("The requested variant was not found.")]
    VariantNotFound,
    #[error("The selected Option–Item configuration is invalid: {0}")]
    InvalidOptionSelection(String),
    #[error("Ludii could not compile this variant configuration: {0}")]
    CompilationFailure(String),
    #[error("The variant belongs to a different prototype.")]
    InvalidRelationshipOfPrototype,
    #[error("A variant with this name already exists in the prototype.")]
    DuplicateNameOfVariant,
    #[error(
        "A variant with this configuration already exists with different Option–Item selections."
    )]
    FingerprintCollision,
    #[error("The same variant appears more than once in an activation update.")]
    DuplicateUpdateOfActivation,
    #[error("The variant has simulations that must be torn down before deletion.")]
    SimulationsRequireTeardown,
    #[error("Stored variant data uses unsupported fingerprint version {0}.")]
    UnsupportedVersionOfFingerprint(i64),
    #[error("Variant annotations are invalid: {0}")]
    InvalidAnnotations(#[from] ErrorOfVariant),
}

pub use inspection::get_inspection_of_prototype;
pub use listing::list_variants_of_prototype;
pub use materialization::insert_automatic_materialization;
pub use updates::{
    update_activation_of_variant, update_activations_of_variants, update_annotations_of_variant,
};
pub use variants::{delete_variant, get_prototype_source, insert_or_reuse_variant};
