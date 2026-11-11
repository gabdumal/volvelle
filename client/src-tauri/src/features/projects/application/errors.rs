//! Errors returned by Project application use cases.

use thiserror::Error;

use crate::features::projects::domain::{ProjectDefinitions, ProjectError, ProjectId};

use super::ports::ProjectRepositoryError;

/// Errors that can occur while executing a Project use case.
#[derive(Debug, Clone, PartialEq, Eq, Error)]
pub enum ProjectApplicationError {
    /// The supplied Project data violates a domain invariant.
    #[error(transparent)]
    InvalidProject(#[from] ProjectError),

    /// Another Project already owns the same canonical name.
    #[error(
        "Some {entity_name} with this name already exists.",
        entity_name = ProjectDefinitions::ENTITY_NAME_IN_SINGULAR
    )]
    DuplicateName,

    /// The requested Project does not exist.
    #[error(
        "The {entity_name} was not found: {0}",
        entity_name = ProjectDefinitions::ENTITY_NAME_IN_SINGULAR
    )]
    NotFound(ProjectId),

    /// Persistence failed for a reason other than a uniqueness conflict.
    #[error(transparent)]
    Repository(ProjectRepositoryError),
}

impl From<ProjectRepositoryError> for ProjectApplicationError {
    fn from(error: ProjectRepositoryError) -> Self {
        match error {
            ProjectRepositoryError::DuplicateName => Self::DuplicateName,
            other => Self::Repository(other),
        }
    }
}
