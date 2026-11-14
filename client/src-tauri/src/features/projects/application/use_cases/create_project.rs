use crate::features::projects::domain::Project;

use super::super::{errors::ApplicationErrorOfProject, ports::RepositoryOfProject};
use super::ensure_name_available;

/// Creates a project after validating its fields and checking name uniqueness.
///
/// The repository must enforce uniqueness again during insertion to cover
/// concurrent creates after the availability check.
pub async fn execute<R: RepositoryOfProject + ?Sized>(
    repository: &R,
    name: impl AsRef<str>,
    description: impl AsRef<str>,
) -> Result<Project, ApplicationErrorOfProject> {
    let project = Project::create(name, description)?;

    ensure_name_available(repository, project.name(), None).await?;
    repository.insert(&project).await?;

    Ok(project)
}
