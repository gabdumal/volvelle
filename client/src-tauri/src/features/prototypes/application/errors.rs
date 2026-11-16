use thiserror::Error;

use crate::features::{
    projects::{
        application::ports::RepositoryErrorOfProject,
        domain::{IdOfProject, NAMES_OF_PROJECT},
    },
    prototypes::{
        application::ports::RepositoryErrorOfPrototype,
        domain::{ErrorOfPrototype, IdOfPrototype, NAMES_OF_PROTOTYPE},
    },
};

#[derive(Debug, Clone, PartialEq, Eq, Error)]
pub enum ApplicationErrorOfPrototype {
    #[error(transparent)]
    InvalidPrototype(#[from] ErrorOfPrototype),

    #[error(
        "The {entity_name} with identifier {0} was not found.",
        entity_name = NAMES_OF_PROJECT.singular
    )]
    ProjectNotFound(IdOfProject),

    #[error(
        "The name field of the {entity_name} is already in use.",
        entity_name = NAMES_OF_PROTOTYPE.singular
    )]
    DuplicateName,

    #[error(
        "The {entity_name} with identifier {0} was not found.",
        entity_name = NAMES_OF_PROTOTYPE.singular
    )]
    NotFound(IdOfPrototype),

    #[error(transparent)]
    ProjectRepository(#[from] RepositoryErrorOfProject),

    #[error(transparent)]
    Repository(RepositoryErrorOfPrototype),
}

impl From<RepositoryErrorOfPrototype> for ApplicationErrorOfPrototype {
    fn from(error: RepositoryErrorOfPrototype) -> Self {
        match error {
            RepositoryErrorOfPrototype::DuplicateName => Self::DuplicateName,
            RepositoryErrorOfPrototype::ProjectNotFound(id_of_project) => {
                Self::ProjectNotFound(id_of_project)
            }
            other => Self::Repository(other),
        }
    }
}

#[cfg(test)]
mod tests {
    use crate::{
        features::projects::domain::IdOfProject,
        features::prototypes::application::{
            errors::ApplicationErrorOfPrototype, ports::RepositoryErrorOfPrototype,
        },
    };

    #[test]
    fn translates_a_missing_parent_from_the_repository() {
        let id_of_project = IdOfProject::new_v4();

        assert_eq!(
            ApplicationErrorOfPrototype::from(RepositoryErrorOfPrototype::ProjectNotFound(
                id_of_project
            )),
            ApplicationErrorOfPrototype::ProjectNotFound(id_of_project)
        );
    }
}
