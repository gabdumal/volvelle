use crate::features::projects::domain::IdOfProject;

use super::super::{errors::ApplicationErrorOfProject, ports::RepositoryOfProject};

pub async fn execute<R: RepositoryOfProject + ?Sized>(
    repository_of_project: &R,
    id: IdOfProject,
) -> Result<(), ApplicationErrorOfProject> {
    if repository_of_project.delete(&id).await? {
        Ok(())
    } else {
        Err(ApplicationErrorOfProject::NotFound(id))
    }
}
