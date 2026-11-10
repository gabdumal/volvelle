//! Update a Project's editable details.

use crate::features::projects::domain::{Project, ProjectId};

use super::super::{errors::ProjectApplicationError, ports::ProjectRepository};
use super::ensure_name_available;

pub async fn execute<R: ProjectRepository + ?Sized>(
    repository: &R,
    id: ProjectId,
    name: impl AsRef<str>,
    description: impl AsRef<str>,
) -> Result<Project, ProjectApplicationError> {
    let Some(mut project) = repository.find_by_id(&id).await? else {
        return Err(ProjectApplicationError::NotFound(id));
    };

    // The aggregate validates both values before mutating either field.
    project.update_details(name, description)?;

    // The current Project may retain its own name, but cannot take another
    // Project's canonical name.
    ensure_name_available(repository, project.name(), Some(id)).await?;

    if !repository.update(&project).await? {
        return Err(ProjectApplicationError::NotFound(id));
    }

    Ok(project)
}
