use crate::features::projects::domain::Project;

use super::super::{errors::ApplicationErrorOfProject, ports::RepositoryOfProject};
use super::ensure_name_of_project_is_available;

pub async fn execute<R: RepositoryOfProject + ?Sized>(
    repository_of_project: &R,
    name: impl AsRef<str>,
    description: impl AsRef<str>,
) -> Result<Project, ApplicationErrorOfProject> {
    let created_project = Project::create(name, description)?;

    ensure_name_of_project_is_available(repository_of_project, created_project.name(), None)
        .await?;
    repository_of_project.insert(&created_project).await?;

    Ok(created_project)
}
