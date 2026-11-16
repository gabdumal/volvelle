use crate::features::prototypes::{
    application::{errors::ApplicationErrorOfPrototype, ports::RepositoryOfPrototype},
    domain::IdOfPrototype,
};

pub async fn execute<R: RepositoryOfPrototype + ?Sized>(
    repository_of_prototype: &R,
    id_of_prototype: IdOfPrototype,
) -> Result<(), ApplicationErrorOfPrototype> {
    if repository_of_prototype.delete(&id_of_prototype).await? {
        Ok(())
    } else {
        Err(ApplicationErrorOfPrototype::NotFound(id_of_prototype))
    }
}
