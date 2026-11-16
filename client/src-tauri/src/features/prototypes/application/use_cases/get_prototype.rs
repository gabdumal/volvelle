use crate::features::prototypes::{
    application::{errors::ApplicationErrorOfPrototype, ports::RepositoryOfPrototype},
    domain::{IdOfPrototype, Prototype},
};

pub async fn execute<R: RepositoryOfPrototype + ?Sized>(
    repository: &R,
    id_of_prototype: IdOfPrototype,
) -> Result<Prototype, ApplicationErrorOfPrototype> {
    repository
        .find_by_id(&id_of_prototype)
        .await?
        .ok_or(ApplicationErrorOfPrototype::NotFound(id_of_prototype))
}
