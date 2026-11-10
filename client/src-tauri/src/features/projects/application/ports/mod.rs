//! Outbound ports required by the Project application layer.

mod project_repository;

pub use project_repository::{
    ProjectRepository, ProjectRepositoryError, ProjectRepositoryOperation,
};
