//! Stable, frontend-facing errors for Project commands.
//!
//! Internal repository diagnostics are logged locally and never returned
//! to the frontend.

use std::fmt::Display;

use serde::Serialize;
use specta::Type;

use crate::features::projects::{
    application::{errors::ProjectApplicationError, ports::ProjectRepositoryError},
    domain::{PROJECT_ENTITY_NAME, ProjectDescriptionError, ProjectError, ProjectNameError},
};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "SCREAMING_SNAKE_CASE")]
pub enum ProjectCommandErrorCode {
    InvalidProjectId,
    ProjectNotFound,
    ProjectNameRequired,
    ProjectNameTooLong,
    ProjectDescriptionTooLong,
    ProjectNameAlreadyExists,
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
    pub fn invalid_project_id() -> Self {
        Self::new(
            ProjectCommandErrorCode::InvalidProjectId,
            "The project identifier is invalid.",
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

    fn from_project_name_error(error: ProjectNameError) -> Self {
        match error {
            ProjectNameError::Empty => Self::field_error(
                ProjectCommandErrorCode::ProjectNameRequired,
                format!("{PROJECT_ENTITY_NAME} name is required."),
                "name",
            ),
            error @ ProjectNameError::TooLong { .. } => {
                Self::field_error(ProjectCommandErrorCode::ProjectNameTooLong, error, "name")
            }
        }
    }

    fn from_project_description_error(error: ProjectDescriptionError) -> Self {
        match error {
            error @ ProjectDescriptionError::TooLong { .. } => Self::field_error(
                ProjectCommandErrorCode::ProjectDescriptionTooLong,
                error,
                "description",
            ),
        }
    }
}

impl From<ProjectApplicationError> for ProjectCommandError {
    fn from(error: ProjectApplicationError) -> Self {
        match error {
            ProjectApplicationError::InvalidProject(ProjectError::InvalidName(error)) => {
                Self::from_project_name_error(error)
            }

            ProjectApplicationError::InvalidProject(ProjectError::InvalidDescription(error)) => {
                Self::from_project_description_error(error)
            }

            ProjectApplicationError::DuplicateName
            | ProjectApplicationError::Repository(ProjectRepositoryError::DuplicateName) => {
                Self::field_error(
                    ProjectCommandErrorCode::ProjectNameAlreadyExists,
                    ProjectApplicationError::DuplicateName,
                    "name",
                )
            }

            ProjectApplicationError::NotFound(id) => Self::new(
                ProjectCommandErrorCode::ProjectNotFound,
                format!("Project '{id}' was not found."),
                None,
            ),

            ProjectApplicationError::Repository(error) => {
                log_repository_error(&error);

                Self::new(
                    ProjectCommandErrorCode::StorageError,
                    "The project operation could not be completed because of a storage error.",
                    None,
                )
            }
        }
    }
}

fn log_repository_error(error: &ProjectRepositoryError) {
    eprintln!("Project repository operation failed: {error}");
}

#[cfg(test)]
mod tests {
    use crate::features::projects::{
        application::{
            errors::ProjectApplicationError,
            ports::{ProjectRepositoryError, ProjectRepositoryOperation},
        },
        domain::{
            MAX_PROJECT_DESCRIPTION_GRAPHEMES, MAX_PROJECT_NAME_GRAPHEMES, ProjectDescriptionError,
            ProjectError, ProjectNameError,
        },
    };

    use super::{ProjectCommandError, ProjectCommandErrorCode};

    #[test]
    fn maps_name_validation_errors_to_name_field() {
        let error = ProjectCommandError::from(ProjectApplicationError::InvalidProject(
            ProjectError::InvalidName(ProjectNameError::Empty),
        ));

        assert_eq!(error.code, ProjectCommandErrorCode::ProjectNameRequired);
        assert_eq!(error.field.as_deref(), Some("name"));
    }

    #[test]
    fn reuses_the_domain_message_for_a_name_length_error() {
        let domain_error = ProjectNameError::TooLong {
            max_graphemes: MAX_PROJECT_NAME_GRAPHEMES,
        };
        let error = ProjectCommandError::from(ProjectApplicationError::InvalidProject(
            ProjectError::InvalidName(domain_error),
        ));

        assert_eq!(error.code, ProjectCommandErrorCode::ProjectNameTooLong);
        assert_eq!(error.message, domain_error.to_string());
        assert_eq!(error.field.as_deref(), Some("name"));
    }

    #[test]
    fn maps_description_validation_errors_to_description_field() {
        let error = ProjectCommandError::from(ProjectApplicationError::InvalidProject(
            ProjectError::InvalidDescription(ProjectDescriptionError::TooLong {
                max_graphemes: MAX_PROJECT_DESCRIPTION_GRAPHEMES,
            }),
        ));

        assert_eq!(
            error.code,
            ProjectCommandErrorCode::ProjectDescriptionTooLong
        );
        assert_eq!(
            error.message,
            ProjectDescriptionError::TooLong {
                max_graphemes: MAX_PROJECT_DESCRIPTION_GRAPHEMES,
            }
            .to_string()
        );
        assert_eq!(error.field.as_deref(), Some("description"));
    }

    #[test]
    fn maps_duplicate_names_to_name_field() {
        let error = ProjectCommandError::from(ProjectApplicationError::DuplicateName);

        assert_eq!(
            error.code,
            ProjectCommandErrorCode::ProjectNameAlreadyExists
        );
        assert_eq!(error.field.as_deref(), Some("name"));
    }

    #[test]
    fn maps_repository_duplicate_names_to_the_same_field_error() {
        let error = ProjectCommandError::from(ProjectApplicationError::Repository(
            ProjectRepositoryError::DuplicateName,
        ));

        assert_eq!(
            error.code,
            ProjectCommandErrorCode::ProjectNameAlreadyExists
        );
        assert_eq!(error.field.as_deref(), Some("name"));
    }

    #[test]
    fn maps_missing_projects_to_not_found() {
        use crate::features::projects::domain::ProjectId;

        let id = ProjectId::new_v4();
        let error = ProjectCommandError::from(ProjectApplicationError::NotFound(id));

        assert_eq!(error.code, ProjectCommandErrorCode::ProjectNotFound);
        assert!(error.message.contains(&id.to_string()));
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
        let error = ProjectCommandError::invalid_project_id();

        assert_eq!(error.code, ProjectCommandErrorCode::InvalidProjectId);
    }
}
