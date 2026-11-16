use crate::features::projects::domain::{IdOfProject, Project};

use super::super::{errors::ApplicationErrorOfProject, ports::RepositoryOfProject};

pub async fn execute<R: RepositoryOfProject + ?Sized>(
    repository: &R,
    id: IdOfProject,
) -> Result<Project, ApplicationErrorOfProject> {
    repository
        .find_by_id(&id)
        .await?
        .ok_or(ApplicationErrorOfProject::NotFound(id))
}
