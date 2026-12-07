use serde::{Deserialize, Serialize};
use specta::Type;
use thiserror::Error;

use super::dto::DtoOfGameDiagnostic;
use crate::features::variants::errors::ErrorOfVariant;

#[derive(Debug, Error)]
pub enum ErrorOfAutomaticVariantMaterialization {
    #[error("Ludii game inspection failed: {0}")]
    FailureOfInspection(String),
    #[error("Two different configuration in effects produced the same fingerprint: {fingerprint}")]
    CollisionOfFingerprints { fingerprint: String },
    #[error("Ludii returned invalid inspection metadata: {0}")]
    InvalidInspection(String),
    #[error(
        "The base-configuration count or declaration index exceeds the supported 32-bit range."
    )]
    OverflowOfCandidateSpaceSize,
    #[error("Could not create a variant from a successful compilation: {0}")]
    InvalidVariant(#[from] ErrorOfVariant),
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub enum SeverityOfAutomaticVariantMaterializationDiagnostic {
    Warning,
    Error,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct DiagnosticOfAutomaticVariantMaterialization {
    pub severity: SeverityOfAutomaticVariantMaterializationDiagnostic,
    pub code: String,
    pub message: String,
    pub details: Option<String>,
    pub options_of_request: Vec<String>,
    pub origins: Vec<super::super::inspection::OriginOfVariant>,
}

impl DiagnosticOfAutomaticVariantMaterialization {
    pub(crate) fn from_diagnostic_of_game(
        diagnostic: DtoOfGameDiagnostic,
        options_of_request: &[String],
        origins: &[super::super::inspection::OriginOfVariant],
    ) -> Self {
        Self {
            severity: SeverityOfAutomaticVariantMaterializationDiagnostic::Error,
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
    use super::{
        DiagnosticOfAutomaticVariantMaterialization,
        SeverityOfAutomaticVariantMaterializationDiagnostic,
    };
    use crate::features::variants::inspection::OriginOfVariant;

    #[test]
    fn diagnostic_serializes_options_of_request_without_legacy_field_name() {
        let diagnostic = DiagnosticOfAutomaticVariantMaterialization {
            severity: SeverityOfAutomaticVariantMaterializationDiagnostic::Warning,
            code: "OPTIONS_NOT_IN_EFFECT".to_owned(),
            message: "Some requested selections were not in effect.".to_owned(),
            details: None,
            options_of_request: vec!["Players/2".to_owned()],
            origins: vec![OriginOfVariant {
                id_of_origin_definition: crate::shared::domain::ids::IdOfOriginDefinition::new_v4(),
                kind: crate::features::variants::inspection::KindOfOriginDefinition::DefaultGame,
                display_name: "Default Game".to_owned(),
            }],
        };

        let value = serde_json::to_value(diagnostic).unwrap();

        assert_eq!(value["optionsOfRequest"], serde_json::json!(["Players/2"]));
        assert!(value.get("requestedOptions").is_none());
    }
}
