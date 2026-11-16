use crate::features::{
    projects::{application::ports::RepositoryOfProject, domain::IdOfProject},
    prototypes::{
        application::{errors::ApplicationErrorOfPrototype, ports::RepositoryOfPrototype},
        domain::Prototype,
    },
};

use super::ensure_project_exists;

pub async fn execute<P, R>(
    project_repository: &P,
    prototype_repository: &R,
    id_of_project: IdOfProject,
) -> Result<Vec<Prototype>, ApplicationErrorOfPrototype>
where
    P: RepositoryOfProject + ?Sized,
    R: RepositoryOfPrototype + ?Sized,
{
    ensure_project_exists(project_repository, id_of_project).await?;
    Ok(prototype_repository
        .find_all_in_project(&id_of_project)
        .await?)
}
