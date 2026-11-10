//! Create and persist a new Project.

use crate::features::projects::domain::Project;

use super::super::{errors::ProjectApplicationError, ports::ProjectRepository};
use super::ensure_name_available;

/// Creates a Project after validating its fields and checking name uniqueness.
///
/// The repository write must still enforce uniqueness atomically to protect
/// against concurrent creates between the lookup and insert.
pub async fn execute<R: ProjectRepository + ?Sized>(
    repository: &R,
    name: impl AsRef<str>,
    description: impl AsRef<str>,
) -> Result<Project, ProjectApplicationError> {
    let project = Project::create(name, description)?;

    ensure_name_available(repository, project.name(), None).await?;
    repository.insert(&project).await?;

    Ok(project)
}
