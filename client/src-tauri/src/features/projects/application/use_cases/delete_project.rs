use crate::features::projects::domain::IdOfProject;

use super::super::{errors::ApplicationErrorOfProject, ports::RepositoryOfProject};

/// Deletes the project matching `id`, or returns `NotFound` when absent.
pub async fn execute<R: RepositoryOfProject + ?Sized>(
    repository: &R,
    id: IdOfProject,
) -> Result<(), ApplicationErrorOfProject> {
    if repository.delete(&id).await? {
        Ok(())
    } else {
        Err(ApplicationErrorOfProject::NotFound(id))
    }
}
