//! Stops affected Simulations before deleting their owning resources.

use thiserror::Error;

use sqlx::SqlitePool;

use crate::{
    features::{
        projects::{errors::ErrorOfProject, operations as project_operations},
        prototypes::{errors::ErrorOfPrototype, operations as prototype_operations},
        simulations::coordinator::CoordinatorOfSimulations,
        variants::{operations as variant_operations, persistence::ErrorOfVariantPersistence},
    },
    shared::domain::ids::{IdOfProject, IdOfPrototype, IdOfVariant},
};

#[derive(Debug, Error)]
pub enum ErrorOfResourceDeletion<E> {
    #[error("Database operation failed: {0}")]
    Database(E),
    #[error("Could not stop dependent Simulations: {0}")]
    Execution(String),
}

pub async fn delete_project(
    database: &SqlitePool,
    coordinator: &CoordinatorOfSimulations,
    id_of_project: IdOfProject,
) -> Result<(), ErrorOfResourceDeletion<ErrorOfProject>> {
    let _activation_guard = coordinator
        .teardown_simulations_of_project(id_of_project)
        .await
        .map_err(ErrorOfResourceDeletion::Execution)?;

    project_operations::delete_project(database, id_of_project)
        .await
        .map_err(ErrorOfResourceDeletion::Database)?;

    Ok(())
}

pub async fn delete_prototype(
    database: &SqlitePool,
    coordinator: &CoordinatorOfSimulations,
    id_of_project: IdOfProject,
    id_of_prototype: IdOfPrototype,
) -> Result<(), ErrorOfResourceDeletion<ErrorOfPrototype>> {
    let _activation_guard = coordinator
        .teardown_simulations_of_prototype(id_of_prototype)
        .await
        .map_err(ErrorOfResourceDeletion::Execution)?;

    prototype_operations::delete_prototype(database, id_of_project, id_of_prototype)
        .await
        .map_err(ErrorOfResourceDeletion::Database)?;

    Ok(())
}

pub async fn delete_variant(
    database: &SqlitePool,
    coordinator: &CoordinatorOfSimulations,
    id_of_prototype: IdOfPrototype,
    id_of_variant: IdOfVariant,
) -> Result<(), ErrorOfResourceDeletion<ErrorOfVariantPersistence>> {
    let _activation_guard = coordinator
        .teardown_simulations_of_variant(id_of_variant)
        .await
        .map_err(ErrorOfResourceDeletion::Execution)?;

    variant_operations::delete_variant(database, id_of_prototype, id_of_variant)
        .await
        .map_err(ErrorOfResourceDeletion::Database)?;

    Ok(())
}
