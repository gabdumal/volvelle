use crate::features::projects::domain::{IdOfProject, Project};

use super::super::{errors::ApplicationErrorOfProject, ports::RepositoryOfProject};
use super::ensure_name_of_project_is_available;

pub async fn execute<R: RepositoryOfProject + ?Sized>(
    repository_of_project: &R,
    id: IdOfProject,
    name: impl AsRef<str>,
    description: impl AsRef<str>,
) -> Result<Project, ApplicationErrorOfProject> {
    let Some(mut existing_project) = repository_of_project.find_by_id(&id).await? else {
        return Err(ApplicationErrorOfProject::NotFound(id));
    };

    existing_project.update(name, description)?;
    ensure_name_of_project_is_available(repository_of_project, existing_project.name(), Some(id))
        .await?;

    if !repository_of_project.update(&existing_project).await? {
        return Err(ApplicationErrorOfProject::NotFound(id));
    }

    Ok(existing_project)
}
