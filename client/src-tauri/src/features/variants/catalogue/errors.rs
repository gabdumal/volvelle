use serde::{Deserialize, Serialize};
use specta::Type;
use thiserror::Error;

use super::dto::GameDiagnosticDto;
use crate::features::variants::errors::ErrorOfVariant;

#[derive(Debug, Error)]
pub enum ErrorOfVariantCatalogue {
    #[error("Ludii game inspection failed: {0}")]
    InspectionFailed(String),
    #[error("Ludii service request failed while compiling a candidate: {0}")]
    CompilationRequestFailed(String),
    #[error("Ludii could not materialize the source for candidate compilation: {0}")]
    SourceMaterializationFailed(String),
    #[error("Two different effective configurations produced the same fingerprint: {fingerprint}")]
    FingerprintCollision { fingerprint: String },
    #[error("Ludii returned invalid inspection metadata: {0}")]
    InvalidInspection(String),
    #[error(
        "The candidate catalogue exceeds the supported 32-bit counter or provenance-index range."
    )]
    CandidateSpaceSizeOverflow,
    #[error("Ludii {field} index exceeds the supported 32-bit provenance range.")]
    ProvenanceIndexOutOfRange { field: &'static str },
    #[error("Could not allocate memory for the candidate catalogue: {0}")]
    CandidateSpaceAllocationFailed(String),
    #[error("Could not create a Variant from a successful compilation: {0}")]
    InvalidVariant(#[from] ErrorOfVariant),
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub enum VariantCatalogueDiagnosticSeverity {
    Warning,
    Error,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct VariantCatalogueDiagnostic {
    pub severity: VariantCatalogueDiagnosticSeverity,
    pub code: String,
    pub message: String,
    pub details: Option<String>,
    pub requested_options: Vec<String>,
    pub origins: Vec<super::super::model::VariantOrigin>,
}

impl VariantCatalogueDiagnostic {
    pub(crate) fn from_game_diagnostic(
        diagnostic: GameDiagnosticDto,
        requested_options: &[String],
        origins: &[super::super::model::VariantOrigin],
    ) -> Self {
        Self {
            severity: VariantCatalogueDiagnosticSeverity::Error,
            code: diagnostic.code,
            message: diagnostic.message,
            details: diagnostic.details,
            requested_options: requested_options.to_vec(),
            origins: origins.to_vec(),
        }
    }
}
