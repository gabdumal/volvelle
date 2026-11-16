pub mod create_project;
pub mod delete_project;
pub mod get_project;
pub mod list_projects;
pub mod update_project;

use crate::features::projects::domain::{IdOfProject, NameOfProject};

use super::{errors::ApplicationErrorOfProject, ports::RepositoryOfProject};

pub(crate) async fn ensure_name_of_project_is_available<R: RepositoryOfProject + ?Sized>(
    repository: &R,
    name: &NameOfProject,
    excluded_id: Option<IdOfProject>,
) -> Result<(), ApplicationErrorOfProject> {
    if let Some(existing_id) = repository.find_by_name(name).await?
        && Some(existing_id) != excluded_id
    {
        return Err(ApplicationErrorOfProject::DuplicateName);
    }

    Ok(())
}
