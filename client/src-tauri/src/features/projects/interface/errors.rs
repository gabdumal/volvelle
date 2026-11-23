use std::fmt::Display;

use crate::shared::domain::text::KindOfValidationErrorOfName;

use serde::Serialize;
use specta::Type;

use super::dto::FieldOfProject;

use crate::features::projects::{
    application::{errors::ApplicationErrorOfProject, ports::RepositoryErrorOfProject},
    domain::{ErrorOfDescriptionOfProject, ErrorOfNameOfProject, ErrorOfProject, NAMES_OF_PROJECT},
};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "SCREAMING_SNAKE_CASE")]
pub struct CommandErrorCodesOfProject {
    pub invalid_id_of_project: &'static str,
    pub project_not_found: &'static str,
    pub name_of_project_required: &'static str,
    pub name_of_project_too_long: &'static str,
    pub description_of_project_too_long: &'static str,
    pub name_of_project_already_exists: &'static str,
    pub storage_error: &'static str,
}

pub const COMMAND_ERROR_CODES_OF_PROJECT: CommandErrorCodesOfProject = CommandErrorCodesOfProject {
    invalid_id_of_project: "INVALID_ID_OF_PROJECT",
    project_not_found: "PROJECT_NOT_FOUND",
    name_of_project_required: "NAME_OF_PROJECT_REQUIRED",
    name_of_project_too_long: "NAME_OF_PROJECT_TOO_LONG",
    description_of_project_too_long: "DESCRIPTION_OF_PROJECT_TOO_LONG",
    name_of_project_already_exists: "NAME_OF_PROJECT_ALREADY_EXISTS",
    storage_error: "STORAGE_ERROR",
};

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct CommandErrorOfProject {
    pub code: String,
    pub message: String,
    pub field: Option<String>,
}

impl CommandErrorOfProject {
    pub fn invalid_id_of_project() -> Self {
        Self::new(
            COMMAND_ERROR_CODES_OF_PROJECT.invalid_id_of_project,
            format!(
                "The identifier of the {entity_name} is invalid.",
                entity_name = NAMES_OF_PROJECT.singular
            ),
            None,
        )
    }

    fn new(code: &str, message: impl Into<String>, field: Option<FieldOfProject>) -> Self {
        Self {
            code: code.to_owned(),
            message: message.into(),
            field: field.map(|value| value.as_str().to_owned()),
        }
    }

    fn error_of_field(code: &str, message: impl Display, field: FieldOfProject) -> Self {
        Self::new(code, message.to_string(), Some(field))
    }

    fn from_error_of_name_of_project(error: ErrorOfNameOfProject) -> Self {
        let code = match error.kind() {
            KindOfValidationErrorOfName::Empty => {
                COMMAND_ERROR_CODES_OF_PROJECT.name_of_project_required
            }
            KindOfValidationErrorOfName::TooLong { .. } => {
                COMMAND_ERROR_CODES_OF_PROJECT.name_of_project_too_long
            }
        };

        Self::error_of_field(code, error, FieldOfProject::Name)
    }

    fn from_error_of_description_of_project(error: ErrorOfDescriptionOfProject) -> Self {
        Self::error_of_field(
            COMMAND_ERROR_CODES_OF_PROJECT.description_of_project_too_long,
            error,
            FieldOfProject::Description,
        )
    }
}

impl From<ApplicationErrorOfProject> for CommandErrorOfProject {
    fn from(error: ApplicationErrorOfProject) -> Self {
        match error {
            ApplicationErrorOfProject::InvalidProject(ErrorOfProject::InvalidName(error)) => {
                Self::from_error_of_name_of_project(error)
            }

            ApplicationErrorOfProject::InvalidProject(ErrorOfProject::InvalidDescription(
                error,
            )) => Self::from_error_of_description_of_project(error),

            ApplicationErrorOfProject::DuplicateName => Self::error_of_field(
                COMMAND_ERROR_CODES_OF_PROJECT.name_of_project_already_exists,
                ApplicationErrorOfProject::DuplicateName,
                FieldOfProject::Name,
            ),

            error @ ApplicationErrorOfProject::NotFound(_) => Self::new(
                COMMAND_ERROR_CODES_OF_PROJECT.project_not_found,
                error.to_string(),
                None,
            ),

            ApplicationErrorOfProject::Repository(error) => {
                log_project_repository_error(&error);

                Self::new(
                    COMMAND_ERROR_CODES_OF_PROJECT.storage_error,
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

fn log_project_repository_error(repository_error: &RepositoryErrorOfProject) {
    eprintln!(
        "The {entity_name} repository operation failed: {repository_error}",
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

    use super::{COMMAND_ERROR_CODES_OF_PROJECT, CommandErrorOfProject};

    #[test]
    fn formats_an_empty_name_error_at_the_interface_boundary() {
        let domain_error = ErrorOfNameOfProject::empty();
        let error = CommandErrorOfProject::from(ApplicationErrorOfProject::InvalidProject(
            ErrorOfProject::InvalidName(domain_error),
        ));

        assert_eq!(
            error.code,
            COMMAND_ERROR_CODES_OF_PROJECT.name_of_project_required
        );
        assert_eq!(
            error.message,
            "The name field of the project must not be empty."
        );
        assert_eq!(error.field, Some("name".to_owned()));
    }

    #[test]
    fn formats_error_of_name_length_at_the_interface_boundary() {
        let domain_error = ErrorOfNameOfProject::too_long(RULES_OF_PROJECT.name.max_graphemes);
        let error = CommandErrorOfProject::from(ApplicationErrorOfProject::InvalidProject(
            ErrorOfProject::InvalidName(domain_error),
        ));

        assert_eq!(
            error.code,
            COMMAND_ERROR_CODES_OF_PROJECT.name_of_project_too_long
        );
        assert_eq!(
            error.message,
            format!(
                "The name field of the project must not exceed {} characters.",
                RULES_OF_PROJECT.name.max_graphemes
            )
        );
        assert_eq!(error.field, Some("name".to_owned()));
    }

    #[test]
    fn maps_validation_errors_of_description_to_description_field() {
        let error = CommandErrorOfProject::from(ApplicationErrorOfProject::InvalidProject(
            ErrorOfProject::InvalidDescription(ErrorOfDescriptionOfProject::too_long(
                RULES_OF_PROJECT.description.max_graphemes,
            )),
        ));

        assert_eq!(
            error.code,
            COMMAND_ERROR_CODES_OF_PROJECT.description_of_project_too_long
        );
        assert_eq!(
            error.message,
            format!(
                "The description field of the project must not exceed {} characters.",
                RULES_OF_PROJECT.description.max_graphemes
            )
        );
        assert_eq!(error.field, Some("description".to_owned()));
    }

    #[test]
    fn maps_error_of_duplicate_names_to_name_field() {
        let error = CommandErrorOfProject::from(ApplicationErrorOfProject::DuplicateName);

        assert_eq!(
            error.code,
            COMMAND_ERROR_CODES_OF_PROJECT.name_of_project_already_exists
        );
        assert_eq!(
            error.message,
            "The name field of the project is already in use."
        );
        assert_eq!(error.field, Some("name".to_owned()));
    }

    #[test]
    fn maps_error_of_missing_projects_to_not_found() {
        use crate::features::projects::domain::IdOfProject;

        let id_of_project = IdOfProject::new_v4();
        let application_error = ApplicationErrorOfProject::NotFound(id_of_project);
        let error = CommandErrorOfProject::from(application_error);

        assert_eq!(error.code, COMMAND_ERROR_CODES_OF_PROJECT.project_not_found);
        assert_eq!(
            error.message,
            format!("The project with identifier {id_of_project} was not found.")
        );
    }

    #[test]
    fn represents_invalid_ids_as_a_stable_error() {
        let error = CommandErrorOfProject::invalid_id_of_project();

        assert_eq!(
            error.code,
            COMMAND_ERROR_CODES_OF_PROJECT.invalid_id_of_project
        );
        assert_eq!(error.message, "The identifier of the project is invalid.");
    }

    #[test]
    fn hides_repository_diagnostics_behind_a_stable_storage_error() {
        let error = CommandErrorOfProject::from(ApplicationErrorOfProject::Repository(
            RepositoryErrorOfProject::OperationFailed {
                operation: RepositoryOperationOfProject::Insert,
                message: "private database path and SQL details.".to_owned(),
            },
        ));

        assert_eq!(error.code, COMMAND_ERROR_CODES_OF_PROJECT.storage_error);
        assert_eq!(
            error.message,
            "The project operation could not be completed because of a storage error."
        );
        assert_eq!(error.field, None);
        assert!(!error.message.contains("private database path"));
    }
}
