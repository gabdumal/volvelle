//! Errors returned by Project application operations.

use thiserror::Error;

use crate::{
    features::projects::domain::{ErrorOfProject, IdOfProject, NAMES_OF_PROJECT},
    shared::domain::text::duplicate_field_value_error_message,
};

use super::ports::RepositoryErrorOfProject;

/// Errors that can occur while executing a Project use case.
#[derive(Debug, Clone, PartialEq, Eq, Error)]
pub enum ApplicationErrorOfProject {
    /// The supplied Project data violates a domain invariant.
    #[error(transparent)]
    InvalidProject(#[from] ErrorOfProject),

    /// Another Project already owns the same canonical name.
    #[error(
        "{}",
        duplicate_field_value_error_message(
            NAMES_OF_PROJECT.singular,
            "name",
        )
    )]
    DuplicateName,

    /// The requested Project does not exist.
    #[error(
        "The {entity_name} was not found: {0}",
        entity_name = NAMES_OF_PROJECT.singular
    )]
    NotFound(IdOfProject),

    /// Persistence failed for a reason other than a uniqueness conflict.
    #[error(transparent)]
    Repository(RepositoryErrorOfProject),
}

impl From<RepositoryErrorOfProject> for ApplicationErrorOfProject {
    fn from(error: RepositoryErrorOfProject) -> Self {
        match error {
            RepositoryErrorOfProject::DuplicateName => Self::DuplicateName,
            other => Self::Repository(other),
        }
    }
}
