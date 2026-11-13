//! Errors returned by Project application use cases.

use thiserror::Error;

use crate::{
    features::projects::{
        DEFINITIONS_OF_PROJECT,
        domain::{IdOfProject, ProjectError},
    },
    shared::domain::text::duplicate_field_value_error_message,
};

use super::ports::ProjectRepositoryError;

/// Errors that can occur while executing a Project use case.
#[derive(Debug, Clone, PartialEq, Eq, Error)]
pub enum ProjectApplicationError {
    /// The supplied Project data violates a domain invariant.
    #[error(transparent)]
    InvalidProject(#[from] ProjectError),

    /// Another Project already owns the same canonical name.
    #[error(
        "{}",
        duplicate_field_value_error_message(
            DEFINITIONS_OF_PROJECT.entity.name.singular,
            DEFINITIONS_OF_PROJECT.entity.fields.name.name,
        )
    )]
    DuplicateName,

    /// The requested Project does not exist.
    #[error(
        "The {entity_name} was not found: {0}",
        entity_name = DEFINITIONS_OF_PROJECT.entity.name.singular
    )]
    NotFound(IdOfProject),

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
