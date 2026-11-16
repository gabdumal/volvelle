use crate::features::projects::domain::{IdOfProject, Project};

use super::super::{errors::ApplicationErrorOfProject, ports::RepositoryOfProject};

pub async fn execute<R: RepositoryOfProject + ?Sized>(
    repository_of_project: &R,
    id: IdOfProject,
) -> Result<Project, ApplicationErrorOfProject> {
    repository_of_project
        .find_by_id(&id)
        .await?
        .ok_or(ApplicationErrorOfProject::NotFound(id))
}
