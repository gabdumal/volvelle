//! Retrieve a Project by its identifier.

use crate::features::projects::domain::{Project, ProjectId};

use super::super::{errors::ProjectApplicationError, ports::ProjectRepository};

pub async fn execute<R: ProjectRepository + ?Sized>(
    repository: &R,
    id: ProjectId,
) -> Result<Project, ProjectApplicationError> {
    repository
        .find_by_id(&id)
        .await?
        .ok_or(ProjectApplicationError::NotFound(id))
}
