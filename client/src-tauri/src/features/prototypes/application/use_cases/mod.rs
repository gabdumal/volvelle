pub mod create_prototype;
pub mod delete_prototype;
pub mod get_prototype;
pub mod list_prototypes;
pub mod update_prototype;

use crate::{
    features::{
        projects::{application::ports::RepositoryOfProject, domain::IdOfProject},
        prototypes::{
            application::{errors::ApplicationErrorOfPrototype, ports::RepositoryOfPrototype},
            domain::{IdOfPrototype, NameOfPrototype},
        },
    },
    shared::application::ensure_name_is_available,
};

pub(crate) async fn ensure_name_of_prototype_is_available<R: RepositoryOfPrototype + ?Sized>(
    repository_of_prototype: &R,
    id_of_project: IdOfProject,
    name: &NameOfPrototype,
    excluded_id: Option<IdOfPrototype>,
) -> Result<(), ApplicationErrorOfPrototype> {
    ensure_name_is_available(
        repository_of_prototype.find_by_name_in_project(&id_of_project, name),
        excluded_id,
        ApplicationErrorOfPrototype::DuplicateName,
    )
    .await
}

pub(crate) async fn ensure_project_exists<R: RepositoryOfProject + ?Sized>(
    repository_of_project: &R,
    id_of_project: IdOfProject,
) -> Result<(), ApplicationErrorOfPrototype> {
    if repository_of_project
        .find_by_id(&id_of_project)
        .await?
        .is_some()
    {
        Ok(())
    } else {
        Err(ApplicationErrorOfPrototype::ProjectNotFound(id_of_project))
    }
}
