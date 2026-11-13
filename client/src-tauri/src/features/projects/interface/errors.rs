//! Stable, frontend-facing errors for Project commands.
//!
//! Internal repository diagnostics are logged locally and never returned
//! to the frontend.

use std::fmt::Display;

use serde::Serialize;
use specta::Type;

use crate::features::projects::{
    DEFINITIONS_OF_PROJECT,
    application::{errors::ProjectApplicationError, ports::ProjectRepositoryError},
    domain::{DescriptionOfProjectError, NameOfProjectError, ProjectError},
};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "SCREAMING_SNAKE_CASE")]
pub enum ProjectCommandErrorCode {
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
pub struct ProjectCommandError {
    pub code: ProjectCommandErrorCode,
    pub message: String,
    pub field: Option<String>,
}

impl ProjectCommandError {
    pub fn invalid_id_of_project() -> Self {
        Self::new(
            ProjectCommandErrorCode::InvalidIdOfProject,
            format!(
                "The {entity_name} identifier is invalid.",
                entity_name = DEFINITIONS_OF_PROJECT.entity.name.singular
            ),
            None,
        )
    }

    fn new(code: ProjectCommandErrorCode, message: impl Into<String>, field: Option<&str>) -> Self {
        Self {
            code,
            message: message.into(),
            field: field.map(str::to_owned),
        }
    }

    fn field_error(
        code: ProjectCommandErrorCode,
        message: impl Display,
        field: &'static str,
    ) -> Self {
        Self::new(code, message.to_string(), Some(field))
    }

    fn from_name_of_project_error(error: NameOfProjectError) -> Self {
        match error {
            error @ NameOfProjectError::Empty => Self::field_error(
                ProjectCommandErrorCode::NameOfProjectRequired,
                error,
                DEFINITIONS_OF_PROJECT.entity.fields.name.name,
            ),
            error @ NameOfProjectError::TooLong { .. } => Self::field_error(
                ProjectCommandErrorCode::NameOfProjectTooLong,
                error,
                DEFINITIONS_OF_PROJECT.entity.fields.name.name,
            ),
        }
    }

    fn from_description_of_project_error(error: DescriptionOfProjectError) -> Self {
        match error {
            error @ DescriptionOfProjectError::TooLong { .. } => Self::field_error(
                ProjectCommandErrorCode::DescriptionOfProjectTooLong,
                error,
                DEFINITIONS_OF_PROJECT.entity.fields.description.name,
            ),
        }
    }
}

impl From<ProjectApplicationError> for ProjectCommandError {
    fn from(error: ProjectApplicationError) -> Self {
        match error {
            ProjectApplicationError::InvalidProject(ProjectError::InvalidName(error)) => {
                Self::from_name_of_project_error(error)
            }

            ProjectApplicationError::InvalidProject(ProjectError::InvalidDescription(error)) => {
                Self::from_description_of_project_error(error)
            }

            ProjectApplicationError::DuplicateName
            | ProjectApplicationError::Repository(ProjectRepositoryError::DuplicateName) => {
                Self::field_error(
                    ProjectCommandErrorCode::NameOfProjectAlreadyExists,
                    ProjectApplicationError::DuplicateName,
                    DEFINITIONS_OF_PROJECT.entity.fields.name.name,
                )
            }

            error @ ProjectApplicationError::NotFound(_) => Self::new(
                ProjectCommandErrorCode::ProjectNotFound,
                error.to_string(),
                None,
            ),

            ProjectApplicationError::Repository(error) => {
                log_repository_error(&error);

                Self::new(
                    ProjectCommandErrorCode::StorageError,
                    format!(
                        "The {entity_name} operation could not be completed because of a storage error.",
                        entity_name = DEFINITIONS_OF_PROJECT.entity.name.singular
                    ),
                    None,
                )
            }
        }
    }
}

fn log_repository_error(error: &ProjectRepositoryError) {
    eprintln!(
        "The {entity_name} repository operation failed: {error}",
        entity_name = DEFINITIONS_OF_PROJECT.entity.name.singular
    );
}

#[cfg(test)]
mod tests {
    use crate::features::projects::{
        DEFINITIONS_OF_PROJECT,
        application::{
            errors::ProjectApplicationError,
            ports::{ProjectRepositoryError, ProjectRepositoryOperation},
        },
        domain::{DescriptionOfProjectError, NameOfProjectError, ProjectError},
    };

    use super::{ProjectCommandError, ProjectCommandErrorCode};

    #[test]
    fn reuses_the_domain_message_for_an_empty_name() {
        let domain_error = NameOfProjectError::Empty;
        let error = ProjectCommandError::from(ProjectApplicationError::InvalidProject(
            ProjectError::InvalidName(domain_error),
        ));

        assert_eq!(error.code, ProjectCommandErrorCode::NameOfProjectRequired);
        assert_eq!(error.message, domain_error.to_string());
        assert_eq!(error.message, "The project name cannot be empty.");
        assert_eq!(
            error.field.as_deref(),
            Some(DEFINITIONS_OF_PROJECT.entity.fields.name.name)
        );
    }

    #[test]
    fn maps_name_validation_errors_to_name_field() {
        let error = ProjectCommandError::from(ProjectApplicationError::InvalidProject(
            ProjectError::InvalidName(NameOfProjectError::Empty),
        ));

        assert_eq!(error.code, ProjectCommandErrorCode::NameOfProjectRequired);
        assert_eq!(
            error.field.as_deref(),
            Some(DEFINITIONS_OF_PROJECT.entity.fields.name.name)
        );
    }

    #[test]
    fn reuses_the_domain_message_for_a_name_length_error() {
        let domain_error = NameOfProjectError::TooLong {
            max_graphemes: DEFINITIONS_OF_PROJECT.entity.fields.name.max_graphemes,
        };
        let error = ProjectCommandError::from(ProjectApplicationError::InvalidProject(
            ProjectError::InvalidName(domain_error),
        ));

        assert_eq!(error.code, ProjectCommandErrorCode::NameOfProjectTooLong);
        assert_eq!(error.message, domain_error.to_string());
        assert_eq!(
            error.field.as_deref(),
            Some(DEFINITIONS_OF_PROJECT.entity.fields.name.name)
        );
    }

    #[test]
    fn maps_description_validation_errors_to_description_field() {
        let error = ProjectCommandError::from(ProjectApplicationError::InvalidProject(
            ProjectError::InvalidDescription(DescriptionOfProjectError::TooLong {
                max_graphemes: DEFINITIONS_OF_PROJECT
                    .entity
                    .fields
                    .description
                    .max_graphemes,
            }),
        ));

        assert_eq!(
            error.code,
            ProjectCommandErrorCode::DescriptionOfProjectTooLong
        );
        assert_eq!(
            error.message,
            DescriptionOfProjectError::TooLong {
                max_graphemes: DEFINITIONS_OF_PROJECT
                    .entity
                    .fields
                    .description
                    .max_graphemes,
            }
            .to_string()
        );
        assert_eq!(
            error.field.as_deref(),
            Some(DEFINITIONS_OF_PROJECT.entity.fields.description.name)
        );
    }

    #[test]
    fn maps_duplicate_names_to_name_field() {
        let error = ProjectCommandError::from(ProjectApplicationError::DuplicateName);

        assert_eq!(
            error.code,
            ProjectCommandErrorCode::NameOfProjectAlreadyExists
        );
        assert_eq!(
            error.field.as_deref(),
            Some(DEFINITIONS_OF_PROJECT.entity.fields.name.name)
        );
    }

    #[test]
    fn maps_repository_duplicate_names_to_the_same_field_error() {
        let error = ProjectCommandError::from(ProjectApplicationError::Repository(
            ProjectRepositoryError::DuplicateName,
        ));

        assert_eq!(
            error.code,
            ProjectCommandErrorCode::NameOfProjectAlreadyExists
        );
        assert_eq!(
            error.field.as_deref(),
            Some(DEFINITIONS_OF_PROJECT.entity.fields.name.name)
        );
    }

    #[test]
    fn maps_missing_projects_to_not_found() {
        use crate::features::projects::domain::IdOfProject;

        let id = IdOfProject::new_v4();
        let application_error = ProjectApplicationError::NotFound(id);
        let expected_message = application_error.to_string();
        let error = ProjectCommandError::from(application_error);

        assert_eq!(error.code, ProjectCommandErrorCode::ProjectNotFound);
        assert_eq!(error.message, expected_message);
    }

    #[test]
    fn does_not_expose_repository_diagnostics_to_frontend() {
        let error = ProjectCommandError::from(ProjectApplicationError::Repository(
            ProjectRepositoryError::OperationFailed {
                operation: ProjectRepositoryOperation::Insert,
                message: "private database path and SQL details".to_owned(),
            },
        ));

        assert_eq!(error.code, ProjectCommandErrorCode::StorageError);
        assert!(!error.message.contains("private database path"));
        assert_eq!(error.field, None);
    }

    #[test]
    fn represents_invalid_ids_as_a_stable_error() {
        let error = ProjectCommandError::invalid_id_of_project();

        assert_eq!(error.code, ProjectCommandErrorCode::InvalidIdOfProject);
    }
}
