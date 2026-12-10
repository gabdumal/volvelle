use thiserror::Error;

use crate::features::variants::errors::ErrorOfVariant;

#[derive(Debug, Error)]
pub enum ErrorOfAutomaticVariantMaterialization {
    #[error("Ludii game inspection failed: {0}")]
    FailureOfInspection(String),
    #[error("Two different configuration in effects produced the same fingerprint: {fingerprint}")]
    CollisionOfFingerprints { fingerprint: String },
    #[error("Ludii returned invalid option and origin definitions: {0}")]
    InvalidInspection(String),
    #[error("Could not create a variant from a successful compilation: {0}")]
    InvalidVariant(#[from] ErrorOfVariant),
}
