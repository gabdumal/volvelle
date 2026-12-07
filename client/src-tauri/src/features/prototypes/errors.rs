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
    RequiredName,
    #[error("Name cannot exceed {maximum_graphemes} graphemes.")]
    NameTooLong { maximum_graphemes: usize },
    #[error("Notes cannot exceed {maximum_graphemes} graphemes.")]
    NotesTooLong { maximum_graphemes: usize },
    #[error("Prototype content is required.")]
    RequiredContent,
    #[error("The Ludii source filename is required.")]
    RequiredNameOfSourceFile,
    #[error("The Ludii source filename cannot exceed {maximum_graphemes} graphemes.")]
    NameOfSourceFileTooLong { maximum_graphemes: usize },
    #[error("A prototype with this name already exists in this project.")]
    DuplicateName,
    #[error("Project was not found.")]
    ProjectNotFound,
    #[error("Prototype was not found in the requested project.")]
    PrototypeNotFound,
    #[error("Stored prototype data is invalid: {0}")]
    InvalidStoredData(String),
    #[error("Ludii variant materialization generation failed: {0}")]
    GenerationFailureOfAutomaticVariantMaterialization(String),
    #[error("Ludii did not successfully compile any variant configuration: {0}")]
    NoVariantsCompiled(String),
    #[error("Variant materialization persistence failed: {0}")]
    PersistenceFailureOfAutomaticVariantMaterialization(String),
    #[error("Prototype storage operation failed: {0}")]
    StorageFailure(#[source] sqlx::Error),
}

impl From<ErrorOfName> for ErrorOfPrototype {
    fn from(error: ErrorOfName) -> Self {
        match error {
            ErrorOfName::RequiredName => Self::RequiredName,
            ErrorOfName::NameTooLong { maximum_graphemes } => {
                Self::NameTooLong { maximum_graphemes }
            }
        }
    }
}

impl From<ErrorOfNotes> for ErrorOfPrototype {
    fn from(error: ErrorOfNotes) -> Self {
        match error {
            ErrorOfNotes::NotesTooLong { maximum_graphemes } => {
                Self::NotesTooLong { maximum_graphemes }
            }
        }
    }
}

/// Stable string values exposed to TypeScript as a readonly constant object.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct ErrorCodesOfPrototype {
    pub invalid_id_of_project: &'static str,
    pub invalid_id_of_prototype: &'static str,
    pub project_not_found: &'static str,
    pub prototype_not_found: &'static str,
    pub name_is_required: &'static str,
    pub name_is_too_long: &'static str,
    pub name_is_duplicate: &'static str,
    pub notes_are_too_long: &'static str,
    pub content_is_required: &'static str,
    pub required_name_of_source_file: &'static str,
    pub name_of_source_file_too_long: &'static str,
    pub generation_failure_of_automatic_variant_materialization: &'static str,
    pub no_variants_compiled: &'static str,
    pub storage_error: &'static str,
}

pub const ERROR_CODES_OF_PROTOTYPE: ErrorCodesOfPrototype = ErrorCodesOfPrototype {
    invalid_id_of_project: "INVALID_ID_OF_PROJECT",
    invalid_id_of_prototype: "INVALID_ID_OF_PROTOTYPE",
    project_not_found: "PROJECT_NOT_FOUND",
    prototype_not_found: "PROTOTYPE_NOT_FOUND",
    name_is_required: "NAME_IS_REQUIRED",
    name_is_too_long: "NAME_IS_TOO_LONG",
    name_is_duplicate: "NAME_IS_DUPLICATE",
    notes_are_too_long: "NOTES_ARE_TOO_LONG",
    content_is_required: "CONTENT_IS_REQUIRED",
    required_name_of_source_file: "REQUIRED_NAME_OF_SOURCE_FILE",
    name_of_source_file_too_long: "NAME_OF_SOURCE_FILE_TOO_LONG",
    generation_failure_of_automatic_variant_materialization: "GENERATION_FAILURE_OF_AUTOMATIC_VARIANT_MATERIALIZATION",
    no_variants_compiled: "NO_VARIANTS_COMPILED",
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
    pub fn invalid_id_of_project() -> Self {
        Self {
            code: ERROR_CODES_OF_PROTOTYPE.invalid_id_of_project.to_owned(),
            message: message_of_invalid_identifier(NAMES_OF_PROJECT),
            field: None,
        }
    }

    pub fn invalid_id_of_prototype() -> Self {
        Self {
            code: ERROR_CODES_OF_PROTOTYPE.invalid_id_of_prototype.to_owned(),
            message: message_of_invalid_identifier(NAMES_OF_PROTOTYPE),
            field: None,
        }
    }
}

impl From<ErrorOfPrototype> for CommandErrorOfPrototype {
    fn from(error: ErrorOfPrototype) -> Self {
        let (code, message, field) = match error {
            ErrorOfPrototype::RequiredName => (
                ERROR_CODES_OF_PROTOTYPE.name_is_required,
                message_of_name_is_required(NAMES_OF_PROTOTYPE),
                Some(FieldOfPrototype::Name),
            ),
            ErrorOfPrototype::NameTooLong { maximum_graphemes } => (
                ERROR_CODES_OF_PROTOTYPE.name_is_too_long,
                message_of_name_is_too_long(NAMES_OF_PROTOTYPE, maximum_graphemes),
                Some(FieldOfPrototype::Name),
            ),
            ErrorOfPrototype::NotesTooLong { maximum_graphemes } => (
                ERROR_CODES_OF_PROTOTYPE.notes_are_too_long,
                message_of_notes_are_too_long(NAMES_OF_PROTOTYPE, maximum_graphemes),
                Some(FieldOfPrototype::Notes),
            ),
            ErrorOfPrototype::RequiredContent => (
                ERROR_CODES_OF_PROTOTYPE.content_is_required,
                message_of_content_is_required(NAMES_OF_PROTOTYPE),
                Some(FieldOfPrototype::Content),
            ),
            ErrorOfPrototype::RequiredNameOfSourceFile => (
                ERROR_CODES_OF_PROTOTYPE.required_name_of_source_file,
                "A Ludii source filename is required.".to_owned(),
                Some(FieldOfPrototype::NameOfSourceFile),
            ),
            ErrorOfPrototype::NameOfSourceFileTooLong { maximum_graphemes } => (
                ERROR_CODES_OF_PROTOTYPE.name_of_source_file_too_long,
                format!("The Ludii source filename cannot exceed {maximum_graphemes} graphemes."),
                Some(FieldOfPrototype::NameOfSourceFile),
            ),
            ErrorOfPrototype::DuplicateName => (
                ERROR_CODES_OF_PROTOTYPE.name_is_duplicate,
                message_of_name_is_duplicate(NAMES_OF_PROTOTYPE, Some(NAMES_OF_PROJECT)),
                Some(FieldOfPrototype::Name),
            ),
            ErrorOfPrototype::ProjectNotFound => (
                ERROR_CODES_OF_PROTOTYPE.project_not_found,
                message_of_entity_was_not_found(NAMES_OF_PROJECT),
                None,
            ),
            ErrorOfPrototype::PrototypeNotFound => (
                ERROR_CODES_OF_PROTOTYPE.prototype_not_found,
                message_of_entity_was_not_found_in_scope(NAMES_OF_PROTOTYPE, NAMES_OF_PROJECT),
                None,
            ),
            ErrorOfPrototype::GenerationFailureOfAutomaticVariantMaterialization(reason) => {
                tracing::error!(reason = %reason, "Variant materialization generation failed");
                (
                    ERROR_CODES_OF_PROTOTYPE.generation_failure_of_automatic_variant_materialization,
                    "The Ludii variant materialization could not be generated. Verify the game source and LudiiService availability.".to_owned(),
                    None,
                )
            }
            ErrorOfPrototype::NoVariantsCompiled(reason) => {
                tracing::error!(reason = %reason, "No Ludii variant configuration compiled");
                (
                    ERROR_CODES_OF_PROTOTYPE.no_variants_compiled,
                    "Ludii could not compile any valid variant configurations for this prototype."
                        .to_owned(),
                    None,
                )
            }
            ErrorOfPrototype::PersistenceFailureOfAutomaticVariantMaterialization(reason) => {
                tracing::error!(reason = %reason, "Variant materialization persistence failed");
                (
                    ERROR_CODES_OF_PROTOTYPE.storage_error,
                    message_of_storage_error(NAMES_OF_PROTOTYPE),
                    None,
                )
            }
            ErrorOfPrototype::InvalidStoredData(reason) => {
                tracing::error!(reason = %reason, "Stored prototype data is invalid");
                (
                    ERROR_CODES_OF_PROTOTYPE.storage_error,
                    message_of_storage_error(NAMES_OF_PROTOTYPE),
                    None,
                )
            }
            ErrorOfPrototype::StorageFailure(error) => {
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
            error_codes["requiredNameOfSourceFile"],
            "REQUIRED_NAME_OF_SOURCE_FILE"
        );
        assert_eq!(
            error_codes["nameOfSourceFileTooLong"],
            "NAME_OF_SOURCE_FILE_TOO_LONG"
        );
        assert!(error_codes.get("invalidNameOfSourceFile").is_none());
        assert_eq!(
            error_codes["generationFailureOfAutomaticVariantMaterialization"],
            "GENERATION_FAILURE_OF_AUTOMATIC_VARIANT_MATERIALIZATION"
        );
        assert_eq!(error_codes["noVariantsCompiled"], "NO_VARIANTS_COMPILED");
        assert_eq!(error_codes["storageError"], "STORAGE_ERROR");
    }
}
