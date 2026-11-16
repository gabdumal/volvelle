use crate::features::{
    projects::{application::ports::RepositoryOfProject, domain::IdOfProject},
    prototypes::{
        application::{errors::ApplicationErrorOfPrototype, ports::RepositoryOfPrototype},
        domain::Prototype,
    },
};

use super::ensure_project_exists;

pub async fn execute<P, R>(
    repository_of_project: &P,
    repository_of_prototype: &R,
    id_of_project: IdOfProject,
) -> Result<Vec<Prototype>, ApplicationErrorOfPrototype>
where
    P: RepositoryOfProject + ?Sized,
    R: RepositoryOfPrototype + ?Sized,
{
    ensure_project_exists(repository_of_project, id_of_project).await?;
    Ok(repository_of_prototype
        .find_all_in_project(&id_of_project)
        .await?)
}
