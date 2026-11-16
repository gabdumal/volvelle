use crate::features::{
    projects::{application::ports::RepositoryOfProject, domain::IdOfProject},
    prototypes::{
        application::{errors::ApplicationErrorOfPrototype, ports::RepositoryOfPrototype},
        domain::{LudemeOfPrototype, Prototype},
    },
};

use super::{ensure_name_of_prototype_is_available, ensure_project_exists};

pub async fn execute<P, R>(
    repository_of_project: &P,
    repository_of_prototype: &R,
    id_of_project: IdOfProject,
    name: impl AsRef<str>,
    description: impl AsRef<str>,
    ludeme_source: impl Into<LudemeOfPrototype>,
) -> Result<Prototype, ApplicationErrorOfPrototype>
where
    P: RepositoryOfProject + ?Sized,
    R: RepositoryOfPrototype + ?Sized,
{
    let created_prototype = Prototype::create(id_of_project, name, description, ludeme_source)?;

    ensure_project_exists(repository_of_project, id_of_project).await?;
    ensure_name_of_prototype_is_available(
        repository_of_prototype,
        id_of_project,
        created_prototype.name(),
        None,
    )
    .await?;

    repository_of_prototype.insert(&created_prototype).await?;

    Ok(created_prototype)
}
