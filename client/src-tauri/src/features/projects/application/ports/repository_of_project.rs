use async_trait::async_trait;
use thiserror::Error;

use crate::features::projects::domain::{IdOfProject, NAMES_OF_PROJECT, NameOfProject, Project};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
pub enum RepositoryOperationOfProject {
    Insert,
    FindById,
    FindByName,
    FindAll,
    Update,
    Delete,
}

#[derive(Debug, Clone, PartialEq, Eq, Error)]
pub enum RepositoryErrorOfProject {
    #[error(
        "The name field of the {entity_name} conflicts with an existing record.",
        entity_name = NAMES_OF_PROJECT.singular
    )]
    DuplicateName,

    #[error(
        "The identifier of the {entity_name} is already in use.",
        entity_name = NAMES_OF_PROJECT.singular
    )]
    DuplicateId,

    #[error(
        "The {entity_name} repository operation {operation:?} failed: {message}",
        entity_name = NAMES_OF_PROJECT.singular
    )]
    OperationFailed {
        operation: RepositoryOperationOfProject,
        message: String,
    },
}

#[async_trait]
pub trait RepositoryOfProject: Send + Sync {
    async fn insert(&self, project: &Project) -> Result<(), RepositoryErrorOfProject>;

    async fn find_by_id(
        &self,
        project_id: &IdOfProject,
    ) -> Result<Option<Project>, RepositoryErrorOfProject>;

    async fn find_by_name(
        &self,
        project_name: &NameOfProject,
    ) -> Result<Option<IdOfProject>, RepositoryErrorOfProject>;

    async fn find_all(&self) -> Result<Vec<Project>, RepositoryErrorOfProject>;

    async fn update(&self, project: &Project) -> Result<bool, RepositoryErrorOfProject>;

    async fn delete(&self, project_id: &IdOfProject) -> Result<bool, RepositoryErrorOfProject>;
}
