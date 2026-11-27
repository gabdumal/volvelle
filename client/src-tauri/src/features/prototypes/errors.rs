use serde::Serialize;
use specta::Type;
use thiserror::Error;

use crate::shared::{
    domain::text::{ErrorOfName, ErrorOfNotes},
    messages::{
        message_of_content_is_required, message_of_entity_was_not_found,
        message_of_entity_was_not_found_in_scope, message_of_invalid_identifier,
        message_of_name_is_duplicate, message_of_name_is_required, message_of_name_is_too_long,
        message_of_notes_are_too_long, message_of_storage_error,
    },
};

use super::{dto::FieldOfPrototype, names::NAMES_OF_PROTOTYPE};
use crate::features::projects::names::NAMES_OF_PROJECT;

#[derive(Debug, Error)]
pub enum ErrorOfPrototype {
    #[error("Name is required.")]
    NameIsRequired,
    #[error("Name cannot exceed {maximum_graphemes} graphemes.")]
    NameIsTooLong { maximum_graphemes: usize },
    #[error("Notes cannot exceed {maximum_graphemes} graphemes.")]
    NotesAreTooLong { maximum_graphemes: usize },
    #[error("Prototype content is required.")]
    ContentIsRequired,
    #[error("The Ludii source filename is required.")]
    SourceFileNameIsRequired,
    #[error("The Ludii source filename cannot exceed {maximum_graphemes} graphemes.")]
    SourceFileNameIsTooLong { maximum_graphemes: usize },
    #[error("A Prototype with this name already exists in this Project.")]
    NameIsDuplicate,
    #[error("Project was not found.")]
    ProjectWasNotFound,
    #[error("Prototype was not found in the requested Project.")]
    PrototypeWasNotFound,
    #[error("Stored Prototype data is invalid: {0}")]
    StoredDataIsInvalid(String),
    #[error("Ludii Variant catalogue generation failed: {0}")]
    VariantCatalogueGenerationFailed(String),
    #[error("Ludii did not successfully compile any Variant configuration: {0}")]
    NoVariantsWereCompiled(String),
    #[error("Variant catalogue persistence failed: {0}")]
    VariantCataloguePersistenceFailed(String),
    #[error("Prototype storage operation failed: {0}")]
    StorageError(#[source] sqlx::Error),
}

impl From<ErrorOfName> for ErrorOfPrototype {
    fn from(error: ErrorOfName) -> Self {
        match error {
            ErrorOfName::NameIsRequired => Self::NameIsRequired,
            ErrorOfName::NameIsTooLong { maximum_graphemes } => {
                Self::NameIsTooLong { maximum_graphemes }
            }
        }
    }
}

impl From<ErrorOfNotes> for ErrorOfPrototype {
    fn from(error: ErrorOfNotes) -> Self {
        match error {
            ErrorOfNotes::NotesAreTooLong { maximum_graphemes } => {
                Self::NotesAreTooLong { maximum_graphemes }
            }
        }
    }
}

/// Stable string values exposed to TypeScript as a readonly constant object.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct ErrorCodesOfPrototype {
    pub project_id_is_invalid: &'static str,
    pub prototype_id_is_invalid: &'static str,
    pub project_was_not_found: &'static str,
    pub prototype_was_not_found: &'static str,
    pub name_is_required: &'static str,
    pub name_is_too_long: &'static str,
    pub name_is_duplicate: &'static str,
    pub notes_are_too_long: &'static str,
    pub content_is_required: &'static str,
    pub source_file_name_is_required: &'static str,
    pub source_file_name_is_too_long: &'static str,
    pub variant_catalogue_generation_failed: &'static str,
    pub no_variants_were_compiled: &'static str,
    pub storage_error: &'static str,
}

pub const ERROR_CODES_OF_PROTOTYPE: ErrorCodesOfPrototype = ErrorCodesOfPrototype {
    project_id_is_invalid: "PROJECT_ID_IS_INVALID",
    prototype_id_is_invalid: "PROTOTYPE_ID_IS_INVALID",
    project_was_not_found: "PROJECT_WAS_NOT_FOUND",
    prototype_was_not_found: "PROTOTYPE_WAS_NOT_FOUND",
    name_is_required: "NAME_IS_REQUIRED",
    name_is_too_long: "NAME_IS_TOO_LONG",
    name_is_duplicate: "NAME_IS_DUPLICATE",
    notes_are_too_long: "NOTES_ARE_TOO_LONG",
    content_is_required: "CONTENT_IS_REQUIRED",
    source_file_name_is_required: "SOURCE_FILE_NAME_IS_REQUIRED",
    source_file_name_is_too_long: "SOURCE_FILE_NAME_IS_TOO_LONG",
    variant_catalogue_generation_failed: "VARIANT_CATALOGUE_GENERATION_FAILED",
    no_variants_were_compiled: "NO_VARIANTS_WERE_COMPILED",
    storage_error: "STORAGE_ERROR",
};

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct CommandErrorOfPrototype {
    pub code: String,
    pub message: String,
    pub field: Option<FieldOfPrototype>,
}

impl CommandErrorOfPrototype {
    pub fn project_id_is_invalid() -> Self {
        Self {
            code: ERROR_CODES_OF_PROTOTYPE.project_id_is_invalid.to_owned(),
            message: message_of_invalid_identifier(NAMES_OF_PROJECT),
            field: None,
        }
    }

    pub fn prototype_id_is_invalid() -> Self {
        Self {
            code: ERROR_CODES_OF_PROTOTYPE.prototype_id_is_invalid.to_owned(),
            message: message_of_invalid_identifier(NAMES_OF_PROTOTYPE),
            field: None,
        }
    }
}

impl From<ErrorOfPrototype> for CommandErrorOfPrototype {
    fn from(error: ErrorOfPrototype) -> Self {
        let (code, message, field) = match error {
            ErrorOfPrototype::NameIsRequired => (
                ERROR_CODES_OF_PROTOTYPE.name_is_required,
                message_of_name_is_required(NAMES_OF_PROTOTYPE),
                Some(FieldOfPrototype::Name),
            ),
            ErrorOfPrototype::NameIsTooLong { maximum_graphemes } => (
                ERROR_CODES_OF_PROTOTYPE.name_is_too_long,
                message_of_name_is_too_long(NAMES_OF_PROTOTYPE, maximum_graphemes),
                Some(FieldOfPrototype::Name),
            ),
            ErrorOfPrototype::NotesAreTooLong { maximum_graphemes } => (
                ERROR_CODES_OF_PROTOTYPE.notes_are_too_long,
                message_of_notes_are_too_long(NAMES_OF_PROTOTYPE, maximum_graphemes),
                Some(FieldOfPrototype::Notes),
            ),
            ErrorOfPrototype::ContentIsRequired => (
                ERROR_CODES_OF_PROTOTYPE.content_is_required,
                message_of_content_is_required(NAMES_OF_PROTOTYPE),
                Some(FieldOfPrototype::Content),
            ),
            ErrorOfPrototype::SourceFileNameIsRequired => (
                ERROR_CODES_OF_PROTOTYPE.source_file_name_is_required,
                "A Ludii source filename is required.".to_owned(),
                Some(FieldOfPrototype::SourceFileName),
            ),
            ErrorOfPrototype::SourceFileNameIsTooLong { maximum_graphemes } => (
                ERROR_CODES_OF_PROTOTYPE.source_file_name_is_too_long,
                format!("The Ludii source filename cannot exceed {maximum_graphemes} graphemes."),
                Some(FieldOfPrototype::SourceFileName),
            ),
            ErrorOfPrototype::NameIsDuplicate => (
                ERROR_CODES_OF_PROTOTYPE.name_is_duplicate,
                message_of_name_is_duplicate(NAMES_OF_PROTOTYPE, Some(NAMES_OF_PROJECT)),
                Some(FieldOfPrototype::Name),
            ),
            ErrorOfPrototype::ProjectWasNotFound => (
                ERROR_CODES_OF_PROTOTYPE.project_was_not_found,
                message_of_entity_was_not_found(NAMES_OF_PROJECT),
                None,
            ),
            ErrorOfPrototype::PrototypeWasNotFound => (
                ERROR_CODES_OF_PROTOTYPE.prototype_was_not_found,
                message_of_entity_was_not_found_in_scope(NAMES_OF_PROTOTYPE, NAMES_OF_PROJECT),
                None,
            ),
            ErrorOfPrototype::VariantCatalogueGenerationFailed(reason) => {
                tracing::error!(reason = %reason, "Variant catalogue generation failed");
                (
                    ERROR_CODES_OF_PROTOTYPE.variant_catalogue_generation_failed,
                    "The Ludii Variant catalogue could not be generated. Verify the game source and LudiiService availability.".to_owned(),
                    None,
                )
            }
            ErrorOfPrototype::NoVariantsWereCompiled(reason) => {
                tracing::error!(reason = %reason, "No Ludii Variant configuration compiled");
                (
                    ERROR_CODES_OF_PROTOTYPE.no_variants_were_compiled,
                    "Ludii could not compile any valid Variant configurations for this Prototype."
                        .to_owned(),
                    None,
                )
            }
            ErrorOfPrototype::VariantCataloguePersistenceFailed(reason) => {
                tracing::error!(reason = %reason, "Variant catalogue persistence failed");
                (
                    ERROR_CODES_OF_PROTOTYPE.storage_error,
                    message_of_storage_error(NAMES_OF_PROTOTYPE),
                    None,
                )
            }
            ErrorOfPrototype::StoredDataIsInvalid(reason) => {
                tracing::error!(reason = %reason, "Stored Prototype data is invalid");
                (
                    ERROR_CODES_OF_PROTOTYPE.storage_error,
                    message_of_storage_error(NAMES_OF_PROTOTYPE),
                    None,
                )
            }
            ErrorOfPrototype::StorageError(error) => {
                tracing::error!(%error, "Prototype storage operation failed");
                (
                    ERROR_CODES_OF_PROTOTYPE.storage_error,
                    message_of_storage_error(NAMES_OF_PROTOTYPE),
                    None,
                )
            }
        };

        Self {
            code: code.to_owned(),
            message,
            field,
        }
    }
}

#[cfg(test)]
mod tests {
    use super::ERROR_CODES_OF_PROTOTYPE;

    #[test]
    fn exposes_stable_error_code_constants_as_named_values() {
        let error_codes = serde_json::to_value(ERROR_CODES_OF_PROTOTYPE).unwrap();
        assert_eq!(error_codes["nameIsDuplicate"], "NAME_IS_DUPLICATE");
        assert_eq!(
            error_codes["sourceFileNameIsRequired"],
            "SOURCE_FILE_NAME_IS_REQUIRED"
        );
        assert_eq!(
            error_codes["sourceFileNameIsTooLong"],
            "SOURCE_FILE_NAME_IS_TOO_LONG"
        );
        assert!(error_codes.get("sourceFileNameIsInvalid").is_none());
        assert_eq!(
            error_codes["variantCatalogueGenerationFailed"],
            "VARIANT_CATALOGUE_GENERATION_FAILED"
        );
        assert_eq!(
            error_codes["noVariantsWereCompiled"],
            "NO_VARIANTS_WERE_COMPILED"
        );
        assert_eq!(error_codes["storageError"], "STORAGE_ERROR");
    }
}
