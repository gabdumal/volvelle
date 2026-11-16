use crate::features::prototypes::{
    application::{errors::ApplicationErrorOfPrototype, ports::RepositoryOfPrototype},
    domain::{IdOfPrototype, Prototype},
};

use super::ensure_name_of_prototype_is_available;

pub async fn execute<R: RepositoryOfPrototype + ?Sized>(
    repository_of_prototype: &R,
    id_of_prototype: IdOfPrototype,
    name: impl AsRef<str>,
    description: impl AsRef<str>,
) -> Result<Prototype, ApplicationErrorOfPrototype> {
    let Some(mut existing_prototype) = repository_of_prototype.find_by_id(&id_of_prototype).await?
    else {
        return Err(ApplicationErrorOfPrototype::NotFound(id_of_prototype));
    };

    existing_prototype.update(name, description)?;
    ensure_name_of_prototype_is_available(
        repository_of_prototype,
        *existing_prototype.id_of_project(),
        existing_prototype.name(),
        Some(id_of_prototype),
    )
    .await?;

    if !repository_of_prototype.update(&existing_prototype).await? {
        return Err(ApplicationErrorOfPrototype::NotFound(id_of_prototype));
    }

    Ok(existing_prototype)
}
