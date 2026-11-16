pub mod create_project;
pub mod delete_project;
pub mod get_project;
pub mod list_projects;
pub mod update_project;

use crate::{
    features::projects::domain::{IdOfProject, NameOfProject},
    shared::application::ensure_name_is_available,
};

use super::{errors::ApplicationErrorOfProject, ports::RepositoryOfProject};

pub(crate) async fn ensure_name_of_project_is_available<R: RepositoryOfProject + ?Sized>(
    repository_of_project: &R,
    name: &NameOfProject,
    excluded_id: Option<IdOfProject>,
) -> Result<(), ApplicationErrorOfProject> {
    ensure_name_is_available(
        repository_of_project.find_by_name(name),
        excluded_id,
        ApplicationErrorOfProject::DuplicateName,
    )
    .await
}
