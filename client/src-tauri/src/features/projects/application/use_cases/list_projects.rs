//! Retrieve all Projects.

use crate::features::projects::domain::Project;

use super::super::{errors::ProjectApplicationError, ports::ProjectRepository};

pub async fn execute<R: ProjectRepository + ?Sized>(
    repository: &R,
) -> Result<Vec<Project>, ProjectApplicationError> {
    Ok(repository.find_all().await?)
}
