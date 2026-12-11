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
    RequiredName,
    #[error("Name cannot exceed {maximum_graphemes} graphemes.")]
    NameTooLong { maximum_graphemes: usize },
    #[error("Notes cannot exceed {maximum_graphemes} graphemes.")]
    NotesTooLong { maximum_graphemes: usize },
    #[error("A project with this name already exists.")]
    DuplicateName,
    #[error("Project was not found.")]
    ProjectNotFound,
    #[error("The project contains simulations that must be torn down before deletion.")]
    SimulationsRequireTeardown,
    #[error("Stored project data is invalid: {0}")]
    InvalidStoredData(String),
    #[error("Project storage operation failed: {0}")]
    StorageFailure(#[source] sqlx::Error),
}

impl From<ErrorOfName> for ErrorOfProject {
    fn from(error: ErrorOfName) -> Self {
        match error {
            ErrorOfName::RequiredName => Self::RequiredName,
            ErrorOfName::NameTooLong { maximum_graphemes } => {
                Self::NameTooLong { maximum_graphemes }
            }
        }
    }
}

impl From<ErrorOfNotes> for ErrorOfProject {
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
pub struct ErrorCodesOfProject {
    pub invalid_id_of_project: &'static str,
    pub project_not_found: &'static str,
    pub name_is_required: &'static str,
    pub name_is_too_long: &'static str,
    pub name_is_duplicate: &'static str,
    pub notes_are_too_long: &'static str,
    pub storage_error: &'static str,
    pub simulation_coordinator_error: &'static str,
}

pub const ERROR_CODES_OF_PROJECT: ErrorCodesOfProject = ErrorCodesOfProject {
    invalid_id_of_project: "INVALID_ID_OF_PROJECT",
    project_not_found: "PROJECT_NOT_FOUND",
    name_is_required: "NAME_IS_REQUIRED",
    name_is_too_long: "NAME_IS_TOO_LONG",
    name_is_duplicate: "NAME_IS_DUPLICATE",
    notes_are_too_long: "NOTES_ARE_TOO_LONG",
    storage_error: "STORAGE_ERROR",
    simulation_coordinator_error: "SIMULATION_COORDINATOR_ERROR",
};

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct CommandErrorOfProject {
    pub code: String,
    pub message: String,
    pub field: Option<FieldOfProject>,
}

impl CommandErrorOfProject {
    pub fn invalid_id_of_project() -> Self {
        Self {
            code: ERROR_CODES_OF_PROJECT.invalid_id_of_project.to_owned(),
            message: message_of_invalid_identifier(NAMES_OF_PROJECT),
            field: None,
        }
    }

    pub fn simulation_coordinator_failure(reason: impl std::fmt::Display) -> Self {
        tracing::error!(%reason, "Could not tear down simulations before deleting project");
        Self {
            code: ERROR_CODES_OF_PROJECT
                .simulation_coordinator_error
                .to_owned(),
            message: "One or more simulations could not be torn down. The project was not deleted."
                .to_owned(),
            field: None,
        }
    }
}

impl From<ErrorOfProject> for CommandErrorOfProject {
    fn from(error: ErrorOfProject) -> Self {
        let (code, message, field) = match error {
            ErrorOfProject::RequiredName => (
                ERROR_CODES_OF_PROJECT.name_is_required,
                message_of_name_is_required(NAMES_OF_PROJECT),
                Some(FieldOfProject::Name),
            ),
            ErrorOfProject::NameTooLong { maximum_graphemes } => (
                ERROR_CODES_OF_PROJECT.name_is_too_long,
                message_of_name_is_too_long(NAMES_OF_PROJECT, maximum_graphemes),
                Some(FieldOfProject::Name),
            ),
            ErrorOfProject::NotesTooLong { maximum_graphemes } => (
                ERROR_CODES_OF_PROJECT.notes_are_too_long,
                message_of_notes_are_too_long(NAMES_OF_PROJECT, maximum_graphemes),
                Some(FieldOfProject::Notes),
            ),
            ErrorOfProject::DuplicateName => (
                ERROR_CODES_OF_PROJECT.name_is_duplicate,
                message_of_name_is_duplicate(NAMES_OF_PROJECT, None),
                Some(FieldOfProject::Name),
            ),
            ErrorOfProject::ProjectNotFound => (
                ERROR_CODES_OF_PROJECT.project_not_found,
                message_of_entity_was_not_found(NAMES_OF_PROJECT),
                None,
            ),
            ErrorOfProject::SimulationsRequireTeardown => (
                ERROR_CODES_OF_PROJECT.simulation_coordinator_error,
                "One or more simulations must finish teardown before deleting this project."
                    .to_owned(),
                None,
            ),
            ErrorOfProject::InvalidStoredData(reason) => {
                tracing::error!(reason = %reason, "Stored project data is invalid");
                (
                    ERROR_CODES_OF_PROJECT.storage_error,
                    message_of_storage_error(NAMES_OF_PROJECT),
                    None,
                )
            }
            ErrorOfProject::StorageFailure(error) => {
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
        assert_eq!(
            error_codes["simulationCoordinatorError"],
            "SIMULATION_COORDINATOR_ERROR"
        );
    }
}
