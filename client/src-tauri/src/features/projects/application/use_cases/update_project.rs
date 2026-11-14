use crate::features::projects::domain::{IdOfProject, Project};

use super::super::{errors::ApplicationErrorOfProject, ports::RepositoryOfProject};
use super::ensure_name_available;

/// Updates an existing project or returns `NotFound` when its identifier is unknown.
pub async fn execute<R: RepositoryOfProject + ?Sized>(
    repository: &R,
    id: IdOfProject,
    name: impl AsRef<str>,
    description: impl AsRef<str>,
) -> Result<Project, ApplicationErrorOfProject> {
    let Some(mut project) = repository.find_by_id(&id).await? else {
        return Err(ApplicationErrorOfProject::NotFound(id));
    };

    project.update(name, description)?;
    ensure_name_available(repository, project.name(), Some(id)).await?;

    if !repository.update(&project).await? {
        return Err(ApplicationErrorOfProject::NotFound(id));
    }

    Ok(project)
}
