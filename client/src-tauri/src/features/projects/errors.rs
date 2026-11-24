use serde::Serialize;
use specta::Type;
use thiserror::Error;

use crate::shared::{
    domain::text::{ErrorOfName, ErrorOfNotes},
    messages::{
        message_of_entity_was_not_found, message_of_invalid_identifier,
        message_of_name_is_duplicate, message_of_name_is_required, message_of_name_is_too_long,
        message_of_notes_are_too_long, message_of_storage_error,
    },
};

use super::{dto::FieldOfProject, names::NAMES_OF_PROJECT};

#[derive(Debug, Error)]
pub enum ErrorOfProject {
    #[error("Name is required.")]
    NameIsRequired,
    #[error("Name cannot exceed {maximum_graphemes} graphemes.")]
    NameIsTooLong { maximum_graphemes: usize },
    #[error("Notes cannot exceed {maximum_graphemes} graphemes.")]
    NotesAreTooLong { maximum_graphemes: usize },
    #[error("A Project with this name already exists.")]
    NameIsDuplicate,
    #[error("Project was not found.")]
    ProjectWasNotFound,
    #[error("Stored Project data is invalid: {0}")]
    StoredDataIsInvalid(String),
    #[error("Project storage operation failed: {0}")]
    StorageError(#[source] sqlx::Error),
}

impl From<ErrorOfName> for ErrorOfProject {
    fn from(error: ErrorOfName) -> Self {
        match error {
            ErrorOfName::NameIsRequired => Self::NameIsRequired,
            ErrorOfName::NameIsTooLong { maximum_graphemes } => {
                Self::NameIsTooLong { maximum_graphemes }
            }
        }
    }
}

impl From<ErrorOfNotes> for ErrorOfProject {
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
pub struct ErrorCodesOfProject {
    pub project_id_is_invalid: &'static str,
    pub project_was_not_found: &'static str,
    pub name_is_required: &'static str,
    pub name_is_too_long: &'static str,
    pub name_is_duplicate: &'static str,
    pub notes_are_too_long: &'static str,
    pub storage_error: &'static str,
}

pub const ERROR_CODES_OF_PROJECT: ErrorCodesOfProject = ErrorCodesOfProject {
    project_id_is_invalid: "PROJECT_ID_IS_INVALID",
    project_was_not_found: "PROJECT_WAS_NOT_FOUND",
    name_is_required: "NAME_IS_REQUIRED",
    name_is_too_long: "NAME_IS_TOO_LONG",
    name_is_duplicate: "NAME_IS_DUPLICATE",
    notes_are_too_long: "NOTES_ARE_TOO_LONG",
    storage_error: "STORAGE_ERROR",
};

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct CommandErrorOfProject {
    pub code: String,
    pub message: String,
    pub field: Option<FieldOfProject>,
}

impl CommandErrorOfProject {
    pub fn project_id_is_invalid() -> Self {
        Self {
            code: ERROR_CODES_OF_PROJECT.project_id_is_invalid.to_owned(),
            message: message_of_invalid_identifier(NAMES_OF_PROJECT),
            field: None,
        }
    }
}

impl From<ErrorOfProject> for CommandErrorOfProject {
    fn from(error: ErrorOfProject) -> Self {
        let (code, message, field) = match error {
            ErrorOfProject::NameIsRequired => (
                ERROR_CODES_OF_PROJECT.name_is_required,
                message_of_name_is_required(NAMES_OF_PROJECT),
                Some(FieldOfProject::Name),
            ),
            ErrorOfProject::NameIsTooLong { maximum_graphemes } => (
                ERROR_CODES_OF_PROJECT.name_is_too_long,
                message_of_name_is_too_long(NAMES_OF_PROJECT, maximum_graphemes),
                Some(FieldOfProject::Name),
            ),
            ErrorOfProject::NotesAreTooLong { maximum_graphemes } => (
                ERROR_CODES_OF_PROJECT.notes_are_too_long,
                message_of_notes_are_too_long(NAMES_OF_PROJECT, maximum_graphemes),
                Some(FieldOfProject::Notes),
            ),
            ErrorOfProject::NameIsDuplicate => (
                ERROR_CODES_OF_PROJECT.name_is_duplicate,
                message_of_name_is_duplicate(NAMES_OF_PROJECT, None),
                Some(FieldOfProject::Name),
            ),
            ErrorOfProject::ProjectWasNotFound => (
                ERROR_CODES_OF_PROJECT.project_was_not_found,
                message_of_entity_was_not_found(NAMES_OF_PROJECT),
                None,
            ),
            ErrorOfProject::StoredDataIsInvalid(reason) => {
                tracing::error!(reason = %reason, "Stored Project data is invalid");
                (
                    ERROR_CODES_OF_PROJECT.storage_error,
                    message_of_storage_error(NAMES_OF_PROJECT),
                    None,
                )
            }
            ErrorOfProject::StorageError(error) => {
                tracing::error!(%error, "Project storage operation failed");
                (
                    ERROR_CODES_OF_PROJECT.storage_error,
                    message_of_storage_error(NAMES_OF_PROJECT),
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
    use super::ERROR_CODES_OF_PROJECT;

    #[test]
    fn exposes_stable_error_code_constants_as_named_values() {
        let error_codes = serde_json::to_value(ERROR_CODES_OF_PROJECT).unwrap();
        assert_eq!(error_codes["nameIsRequired"], "NAME_IS_REQUIRED");
        assert_eq!(error_codes["storageError"], "STORAGE_ERROR");
    }
}
