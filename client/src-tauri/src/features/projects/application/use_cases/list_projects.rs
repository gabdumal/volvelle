use crate::features::projects::domain::Project;

use super::super::{errors::ApplicationErrorOfProject, ports::RepositoryOfProject};

pub async fn execute<R: RepositoryOfProject + ?Sized>(
    repository_of_project: &R,
) -> Result<Vec<Project>, ApplicationErrorOfProject> {
    Ok(repository_of_project.find_all().await?)
}
