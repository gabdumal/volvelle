//! Delete a Project by its identifier.

use crate::features::projects::domain::ProjectId;

use super::super::{errors::ProjectApplicationError, ports::ProjectRepository};

pub async fn execute<R: ProjectRepository + ?Sized>(
    repository: &R,
    id: ProjectId,
) -> Result<(), ProjectApplicationError> {
    if repository.delete(&id).await? {
        Ok(())
    } else {
        Err(ProjectApplicationError::NotFound(id))
    }
}
