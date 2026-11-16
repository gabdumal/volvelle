use crate::features::prototypes::{
    application::{errors::ApplicationErrorOfPrototype, ports::RepositoryOfPrototype},
    domain::{IdOfPrototype, Prototype},
};

pub async fn execute<R: RepositoryOfPrototype + ?Sized>(
    repository_of_prototype: &R,
    id_of_prototype: IdOfPrototype,
) -> Result<Prototype, ApplicationErrorOfPrototype> {
    repository_of_prototype
        .find_by_id(&id_of_prototype)
        .await?
        .ok_or(ApplicationErrorOfPrototype::NotFound(id_of_prototype))
}
