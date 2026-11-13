//! Application operations available for Projects.

pub mod create_project;
pub mod delete_project;
pub mod get_project;
pub mod list_projects;
pub mod update_project;

use crate::features::projects::domain::{IdOfProject, NameOfProject};

use super::{errors::ProjectApplicationError, ports::ProjectRepository};

/// Checks name availability, allowing the current aggregate during updates.
///
/// The repository must use the same canonical comparison policy as the domain.
pub(crate) async fn ensure_name_available<R: ProjectRepository + ?Sized>(
    repository: &R,
    name: &NameOfProject,
    excluding: Option<IdOfProject>,
) -> Result<(), ProjectApplicationError> {
    if let Some(existing_id) = repository.find_by_name(name).await?
        && Some(existing_id) != excluding
    {
        return Err(ProjectApplicationError::DuplicateName);
    }

    Ok(())
}
