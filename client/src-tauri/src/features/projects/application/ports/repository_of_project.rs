//! Persistence contract required by Project use cases.

use async_trait::async_trait;
use thiserror::Error;

use crate::{
    features::projects::domain::{IdOfProject, NAMES_OF_PROJECT, NameOfProject, Project},
    shared::domain::text::duplicate_field_value_error_message,
};

/// Operations used to identify repository failures.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
pub enum RepositoryOperationOfProject {
    Insert,
    FindById,
    FindByName,
    FindAll,
    Update,
    Delete,
}

/// Errors the repository can report without exposing a database implementation.
#[derive(Debug, Clone, PartialEq, Eq, Error)]
pub enum RepositoryErrorOfProject {
    /// A different Project already uses the requested canonical name.
    #[error(
        "{}",
        duplicate_field_value_error_message(
            NAMES_OF_PROJECT.singular,
            "name",
        )
    )]
    DuplicateName,

    /// The generated or restored identifier is already present.
    #[error(
        "Some {entity_name} with this identifier already exists.",
        entity_name = NAMES_OF_PROJECT.singular
    )]
    DuplicateId,

    /// An unexpected persistence failure; the message is diagnostic only.
    #[error(
        "The {entity_name} repository operation {operation:?} failed: {message}",
        entity_name = NAMES_OF_PROJECT.singular
    )]
    OperationFailed {
        operation: RepositoryOperationOfProject,
        message: String,
    },
}

/// Persistence port for the Project aggregate.
///
/// Implementations must use [`NameOfProject::uniqueness_key`] and enforce name
/// uniqueness atomically in `insert` and `update`. The application-layer
/// availability check alone cannot prevent concurrent duplicate writes.
#[async_trait]
pub trait RepositoryOfProject: Send + Sync {
    /// Persists a new aggregate, rejecting duplicate identifiers and names.
    async fn insert(&self, project: &Project) -> Result<(), RepositoryErrorOfProject>;

    /// Looks up an aggregate by its stable identifier.
    async fn find_by_id(
        &self,
        id: &IdOfProject,
    ) -> Result<Option<Project>, RepositoryErrorOfProject>;

    /// Returns the identifier owning the supplied canonical name, if any.
    async fn find_by_name(
        &self,
        name: &NameOfProject,
    ) -> Result<Option<IdOfProject>, RepositoryErrorOfProject>;

    /// Returns all Projects ordered by their canonical name key.
    async fn find_all(&self) -> Result<Vec<Project>, RepositoryErrorOfProject>;

    /// Returns `false` when the Project no longer exists.
    async fn update(&self, project: &Project) -> Result<bool, RepositoryErrorOfProject>;

    /// Returns `false` when the Project did not exist.
    async fn delete(&self, id: &IdOfProject) -> Result<bool, RepositoryErrorOfProject>;
}
