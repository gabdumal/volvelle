use async_trait::async_trait;
use thiserror::Error;

use crate::{
    features::{
        projects::domain::{IdOfProject, NAMES_OF_PROJECT},
        prototypes::domain::{IdOfPrototype, NAMES_OF_PROTOTYPE, NameOfPrototype, Prototype},
    },
    shared::application::RepositoryOperation,
};

pub type RepositoryOperationOfPrototype = RepositoryOperation;

#[derive(Debug, Clone, PartialEq, Eq, Error)]
pub enum RepositoryErrorOfPrototype {
    #[error(
        "The {entity_name} with identifier {0} was not found.",
        entity_name = NAMES_OF_PROJECT.singular
    )]
    ProjectNotFound(IdOfProject),

    #[error(
        "The name field of the {entity_name} conflicts with an existing record.",
        entity_name = NAMES_OF_PROTOTYPE.singular
    )]
    DuplicateName,

    #[error(
        "The identifier of the {entity_name} is already in use.",
        entity_name = NAMES_OF_PROTOTYPE.singular
    )]
    DuplicateId,

    #[error(
        "The {entity_name} repository operation {operation:?} failed: {message}",
        entity_name = NAMES_OF_PROTOTYPE.singular
    )]
    OperationFailed {
        operation: RepositoryOperationOfPrototype,
        message: String,
    },
}

#[async_trait]
pub trait RepositoryOfPrototype: Send + Sync {
    async fn insert(&self, prototype: &Prototype) -> Result<(), RepositoryErrorOfPrototype>;

    async fn find_by_id(
        &self,
        id: &IdOfPrototype,
    ) -> Result<Option<Prototype>, RepositoryErrorOfPrototype>;

    async fn find_by_name_in_project(
        &self,
        id_of_project: &IdOfProject,
        name: &NameOfPrototype,
    ) -> Result<Option<IdOfPrototype>, RepositoryErrorOfPrototype>;

    async fn find_all_in_project(
        &self,
        id_of_project: &IdOfProject,
    ) -> Result<Vec<Prototype>, RepositoryErrorOfPrototype>;

    async fn update(&self, prototype: &Prototype) -> Result<bool, RepositoryErrorOfPrototype>;

    async fn delete(&self, id: &IdOfPrototype) -> Result<bool, RepositoryErrorOfPrototype>;
}
