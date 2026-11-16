use thiserror::Error;

use crate::features::projects::domain::{ErrorOfProject, IdOfProject, NAMES_OF_PROJECT};

use super::ports::RepositoryErrorOfProject;

#[derive(Debug, Clone, PartialEq, Eq, Error)]
pub enum ApplicationErrorOfProject {
    #[error(transparent)]
    InvalidProject(#[from] ErrorOfProject),

    #[error(
        "The name field of the {entity_name} is already in use.",
        entity_name = NAMES_OF_PROJECT.singular
    )]
    DuplicateName,

    #[error(
        "The {entity_name} with identifier {0} was not found.",
        entity_name = NAMES_OF_PROJECT.singular
    )]
    NotFound(IdOfProject),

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
