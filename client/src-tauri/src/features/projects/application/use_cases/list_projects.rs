use crate::features::projects::domain::Project;

use super::super::{errors::ApplicationErrorOfProject, ports::RepositoryOfProject};

/// Returns all projects in the repository's canonical-name order.
pub async fn execute<R: RepositoryOfProject + ?Sized>(
    repository: &R,
) -> Result<Vec<Project>, ApplicationErrorOfProject> {
    Ok(repository.find_all().await?)
}
