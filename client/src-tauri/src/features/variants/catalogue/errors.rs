use serde::{Deserialize, Serialize};
use specta::Type;
use thiserror::Error;

use super::dto::DtoOfDiagnosticOfGame;
use crate::features::variants::errors::ErrorOfVariant;

#[derive(Debug, Error)]
pub enum ErrorOfCatalogueOfVariants {
    #[error("Ludii game inspection failed: {0}")]
    FailureOfInspection(String),
    #[error("Ludii service request failed while compiling a candidate: {0}")]
    FailureOfCompilationRequest(String),
    #[error("Ludii could not materialize the source for candidate compilation: {0}")]
    FailureOfSourceMaterialization(String),
    #[error("Two different configuration in effects produced the same fingerprint: {fingerprint}")]
    CollisionOfFingerprints { fingerprint: String },
    #[error("Ludii returned invalid inspection metadata: {0}")]
    InvalidInspection(String),
    #[error(
        "The candidate catalogue exceeds the supported 32-bit counter or provenance-index range."
    )]
    OverflowOfCandidateSpaceSize,
    #[error("Ludii {field} index exceeds the supported 32-bit provenance range.")]
    IndexOfProvenanceOutOfRange { field: &'static str },
    #[error("Could not allocate memory for the candidate catalogue: {0}")]
    FailureOfAllocationOfCandidateSpace(String),
    #[error("Could not create a Variant from a successful compilation: {0}")]
    InvalidVariant(#[from] ErrorOfVariant),
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub enum SeverityOfDiagnosticOfVariantCatalogue {
    Warning,
    Error,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct DiagnosticOfVariantCatalogue {
    pub severity: SeverityOfDiagnosticOfVariantCatalogue,
    pub code: String,
    pub message: String,
    pub details: Option<String>,
    pub options_of_request: Vec<String>,
    pub origins: Vec<super::super::model::OriginOfVariant>,
}

impl DiagnosticOfVariantCatalogue {
    pub(crate) fn from_diagnostic_of_game(
        diagnostic: DtoOfDiagnosticOfGame,
        options_of_request: &[String],
        origins: &[super::super::model::OriginOfVariant],
    ) -> Self {
        Self {
            severity: SeverityOfDiagnosticOfVariantCatalogue::Error,
            code: diagnostic.code,
            message: diagnostic.message,
            details: diagnostic.details,
            options_of_request: options_of_request.to_vec(),
            origins: origins.to_vec(),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::{DiagnosticOfVariantCatalogue, SeverityOfDiagnosticOfVariantCatalogue};
    use crate::features::variants::model::OriginOfVariant;

    #[test]
    fn diagnostic_serializes_options_of_request_without_legacy_field_name() {
        let diagnostic = DiagnosticOfVariantCatalogue {
            severity: SeverityOfDiagnosticOfVariantCatalogue::Warning,
            code: "OPTIONS_NOT_IN_EFFECT".to_owned(),
            message: "Some requested selections were not in effect.".to_owned(),
            details: None,
            options_of_request: vec!["Players/2".to_owned()],
            origins: vec![OriginOfVariant::DefaultGame],
        };

        let value = serde_json::to_value(diagnostic).unwrap();

        assert_eq!(value["optionsOfRequest"], serde_json::json!(["Players/2"]));
        assert!(value.get("requestedOptions").is_none());
    }
}
