//! Maps application failures to the stable Project IPC error contract.

use std::fmt::Display;

use crate::shared::domain::text::NameValidationErrorKind;

use serde::Serialize;
use specta::Type;

use super::dto::FieldOfProject;

use crate::features::projects::{
    application::{errors::ApplicationErrorOfProject, ports::RepositoryErrorOfProject},
    domain::{ErrorOfDescriptionOfProject, ErrorOfNameOfProject, ErrorOfProject, NAMES_OF_PROJECT},
};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "SCREAMING_SNAKE_CASE")]
pub enum CommandErrorCodeOfProject {
    InvalidIdOfProject,
    ProjectNotFound,
    NameOfProjectRequired,
    NameOfProjectTooLong,
    DescriptionOfProjectTooLong,
    NameOfProjectAlreadyExists,
    StorageError,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct CommandErrorOfProject {
    pub code: CommandErrorCodeOfProject,
    pub message: String,
    pub field: Option<FieldOfProject>,
}

impl CommandErrorOfProject {
    pub fn invalid_id_of_project() -> Self {
        Self::new(
            CommandErrorCodeOfProject::InvalidIdOfProject,
            format!(
                "The identifier of the {entity_name} is invalid.",
                entity_name = NAMES_OF_PROJECT.singular
            ),
            None,
        )
    }

    fn new(
        code: CommandErrorCodeOfProject,
        message: impl Into<String>,
        field: Option<FieldOfProject>,
    ) -> Self {
        Self {
            code,
            message: message.into(),
            field,
        }
    }

    fn field_error(
        code: CommandErrorCodeOfProject,
        message: impl Display,
        field: FieldOfProject,
    ) -> Self {
        Self::new(code, message.to_string(), Some(field))
    }

    fn from_name_of_project_error(error: ErrorOfNameOfProject) -> Self {
        let code = match error.kind() {
            NameValidationErrorKind::Empty => CommandErrorCodeOfProject::NameOfProjectRequired,
            NameValidationErrorKind::TooLong { .. } => CommandErrorCodeOfProject::NameOfProjectTooLong,
        };

        Self::field_error(code, error, FieldOfProject::Name)
    }

    fn from_description_of_project_error(error: ErrorOfDescriptionOfProject) -> Self {
        Self::field_error(
            CommandErrorCodeOfProject::DescriptionOfProjectTooLong,
            error,
            FieldOfProject::Description,
        )
    }
}

impl From<ApplicationErrorOfProject> for CommandErrorOfProject {
    fn from(error: ApplicationErrorOfProject) -> Self {
        match error {
            ApplicationErrorOfProject::InvalidProject(ErrorOfProject::InvalidName(error)) => {
                Self::from_name_of_project_error(error)
            }

            ApplicationErrorOfProject::InvalidProject(ErrorOfProject::InvalidDescription(
                error,
            )) => Self::from_description_of_project_error(error),

            ApplicationErrorOfProject::DuplicateName => Self::field_error(
                CommandErrorCodeOfProject::NameOfProjectAlreadyExists,
                ApplicationErrorOfProject::DuplicateName,
                FieldOfProject::Name,
            ),

            error @ ApplicationErrorOfProject::NotFound(_) => Self::new(
                CommandErrorCodeOfProject::ProjectNotFound,
                error.to_string(),
                None,
            ),

            ApplicationErrorOfProject::Repository(error) => {
                log_repository_error(&error);

                Self::new(
                    CommandErrorCodeOfProject::StorageError,
                    format!(
                        "The {entity_name} operation could not be completed because of a storage error.",
                        entity_name = NAMES_OF_PROJECT.singular
                    ),
                    None,
                )
            }
        }
    }
}

fn log_repository_error(error: &RepositoryErrorOfProject) {
    eprintln!(
        "The {entity_name} repository operation failed: {error}",
        entity_name = NAMES_OF_PROJECT.singular
    );
}

#[cfg(test)]
mod tests {
    use crate::features::projects::{
        application::{
            errors::ApplicationErrorOfProject,
            ports::{RepositoryErrorOfProject, RepositoryOperationOfProject},
        },
        domain::{
            ErrorOfDescriptionOfProject, ErrorOfNameOfProject, ErrorOfProject, RULES_OF_PROJECT,
        },
    };

    use super::{CommandErrorCodeOfProject, CommandErrorOfProject, FieldOfProject};

    #[test]
    fn formats_an_empty_name_error_at_the_interface_boundary() {
        let domain_error = ErrorOfNameOfProject::empty();
        let error = CommandErrorOfProject::from(ApplicationErrorOfProject::InvalidProject(
            ErrorOfProject::InvalidName(domain_error),
        ));

        assert_eq!(error.code, CommandErrorCodeOfProject::NameOfProjectRequired);
        assert_eq!(
            error.message,
            "The name field of the project must not be empty."
        );
        assert_eq!(error.field, Some(FieldOfProject::Name));
    }

    #[test]
    fn maps_name_validation_errors_to_name_field() {
        let error = CommandErrorOfProject::from(ApplicationErrorOfProject::InvalidProject(
            ErrorOfProject::InvalidName(ErrorOfNameOfProject::empty()),
        ));

        assert_eq!(error.code, CommandErrorCodeOfProject::NameOfProjectRequired);
        assert_eq!(error.field, Some(FieldOfProject::Name));
    }

    #[test]
    fn formats_a_name_length_error_at_the_interface_boundary() {
        let domain_error = ErrorOfNameOfProject::too_long(RULES_OF_PROJECT.name.max_graphemes);
        let error = CommandErrorOfProject::from(ApplicationErrorOfProject::InvalidProject(
            ErrorOfProject::InvalidName(domain_error),
        ));

        assert_eq!(error.code, CommandErrorCodeOfProject::NameOfProjectTooLong);
        assert_eq!(
            error.message,
            format!(
                "The name field of the project must not exceed {} characters.",
                RULES_OF_PROJECT.name.max_graphemes
            )
        );
        assert_eq!(error.field, Some(FieldOfProject::Name));
    }

    #[test]
    fn maps_description_validation_errors_to_description_field() {
        let error = CommandErrorOfProject::from(ApplicationErrorOfProject::InvalidProject(
            ErrorOfProject::InvalidDescription(ErrorOfDescriptionOfProject::too_long(
                RULES_OF_PROJECT.description.max_graphemes,
            )),
        ));

        assert_eq!(
            error.code,
            CommandErrorCodeOfProject::DescriptionOfProjectTooLong
        );
        assert_eq!(
            error.message,
            format!(
                "The description field of the project must not exceed {} characters.",
                RULES_OF_PROJECT.description.max_graphemes
            )
        );
        assert_eq!(error.field, Some(FieldOfProject::Description));
    }

    #[test]
    fn maps_duplicate_names_to_name_field() {
        let error = CommandErrorOfProject::from(ApplicationErrorOfProject::DuplicateName);

        assert_eq!(
            error.code,
            CommandErrorCodeOfProject::NameOfProjectAlreadyExists
        );
        assert_eq!(
            error.message,
            "The name field of the project is already in use."
        );
        assert_eq!(error.field, Some(FieldOfProject::Name));
    }

    #[test]
    fn maps_missing_projects_to_not_found() {
        use crate::features::projects::domain::IdOfProject;

        let id = IdOfProject::new_v4();
        let application_error = ApplicationErrorOfProject::NotFound(id);
        let expected_message = application_error.to_string();
        let error = CommandErrorOfProject::from(application_error);

        assert_eq!(error.code, CommandErrorCodeOfProject::ProjectNotFound);
        assert_eq!(
            error.message,
            format!("The project with identifier {id} was not found.")
        );
        assert_eq!(error.message, expected_message);
    }

    #[test]
    fn does_not_expose_repository_diagnostics_to_frontend() {
        let error = CommandErrorOfProject::from(ApplicationErrorOfProject::Repository(
            RepositoryErrorOfProject::OperationFailed {
                operation: RepositoryOperationOfProject::Insert,
                message: "private database path and SQL details.".to_owned(),
            },
        ));

        assert_eq!(error.code, CommandErrorCodeOfProject::StorageError);
        assert!(!error.message.contains("private database path"));
        assert_eq!(error.field, None);
    }

    #[test]
    fn represents_invalid_ids_as_a_stable_error() {
        let error = CommandErrorOfProject::invalid_id_of_project();

        assert_eq!(error.code, CommandErrorCodeOfProject::InvalidIdOfProject);
        assert_eq!(error.message, "The identifier of the project is invalid.");
    }

    #[test]
    fn uses_a_complete_sentence_for_storage_errors() {
        let error = CommandErrorOfProject::from(ApplicationErrorOfProject::Repository(
            RepositoryErrorOfProject::OperationFailed {
                operation: RepositoryOperationOfProject::Insert,
                message: "Private database details.".to_owned(),
            },
        ));

        assert_eq!(
            error.message,
            "The project operation could not be completed because of a storage error."
        );
    }
}
