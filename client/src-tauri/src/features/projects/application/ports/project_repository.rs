//! Persistence boundary for Project aggregates.

use async_trait::async_trait;
use thiserror::Error;

use crate::{
    features::projects::{
        DEFINITIONS_OF_PROJECT,
        domain::{IdOfProject, NameOfProject, Project},
    },
    shared::domain::text::duplicate_field_value_error_message,
};

/// Repository operations, also used to identify infrastructure failures.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
pub enum ProjectRepositoryOperation {
    Insert,
    FindById,
    FindByName,
    FindAll,
    Update,
    Delete,
}

/// Errors the repository can report without exposing a database implementation.
#[derive(Debug, Clone, PartialEq, Eq, Error)]
pub enum ProjectRepositoryError {
    /// A different Project already uses the requested canonical name.
    #[error(
        "{}",
        duplicate_field_value_error_message(
            DEFINITIONS_OF_PROJECT.entity.name.singular,
            DEFINITIONS_OF_PROJECT.entity.fields.name.name,
        )
    )]
    DuplicateName,

    /// The generated or restored identifier is already present.
    #[error(
        "Some {entity_name} with this identifier already exists.",
        entity_name = DEFINITIONS_OF_PROJECT.entity.name.singular
    )]
    DuplicateId,

    /// An unexpected persistence failure. The message is intended for diagnostics,
    /// not as a stable frontend error contract.
    #[error(
        "The {entity_name} repository operation {operation:?} failed: {message}",
        entity_name = DEFINITIONS_OF_PROJECT.entity.name.singular
    )]
    OperationFailed {
        operation: ProjectRepositoryOperation,
        message: String,
    },
}

/// Persistence port for the Project aggregate.
///
/// Implementations must compare names using [`NameOfProject::uniqueness_key`].
/// `insert` and `update` must enforce that uniqueness atomically and return
/// [`ProjectRepositoryError::DuplicateName`] when a conflict occurs. The
/// application layer performs an earlier lookup for a friendly error, but that
/// lookup alone is not sufficient to prevent concurrent duplicate writes.
#[async_trait]
pub trait ProjectRepository: Send + Sync {
    async fn insert(&self, project: &Project) -> Result<(), ProjectRepositoryError>;

    async fn find_by_id(&self, id: &IdOfProject)
    -> Result<Option<Project>, ProjectRepositoryError>;

    async fn find_by_name(
        &self,
        name: &NameOfProject,
    ) -> Result<Option<IdOfProject>, ProjectRepositoryError>;

    /// Returns all Projects ordered by their canonical name key.
    async fn find_all(&self) -> Result<Vec<Project>, ProjectRepositoryError>;

    /// Returns `false` when the Project no longer exists.
    async fn update(&self, project: &Project) -> Result<bool, ProjectRepositoryError>;

    /// Returns `false` when the Project did not exist.
    async fn delete(&self, id: &IdOfProject) -> Result<bool, ProjectRepositoryError>;
}
