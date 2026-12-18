//! Coordinates explicit cleanup across the independent workspace and execution databases.
//!
//! The synchronization lock prevents Simulation snapshot creation from racing with deletion.
//! Each database operation commits locally; this is intentionally not a distributed transaction.

use thiserror::Error;

use crate::{
    app::state::StateOfApp,
    features::{
        projects::{errors::ErrorOfProject, operations as project_operations},
        prototypes::{errors::ErrorOfPrototype, operations as prototype_operations},
        simulations::{
            coordinator::CoordinatorOfSimulations, persistence as simulation_persistence,
        },
        variants::{operations as variant_operations, persistence::ErrorOfVariantPersistence},
    },
    infrastructure::database_changes::{EventOfSimulationDataChanged, ScopeOfSimulationDataChange},
    shared::domain::ids::{IdOfProject, IdOfPrototype, IdOfVariant},
};

#[derive(Debug, Error)]
pub enum ErrorOfWorkspaceExecutionCleanup<E> {
    #[error("Workspace operation failed: {0}")]
    Workspace(E),
    #[error("Execution cleanup failed: {0}")]
    Execution(String),
}

pub async fn delete_project(
    state: &StateOfApp,
    coordinator: &CoordinatorOfSimulations,
    id_of_project: IdOfProject,
) -> Result<(), ErrorOfWorkspaceExecutionCleanup<ErrorOfProject>> {
    let _guard = state.workspace_execution_lock.lock().await;
    project_operations::get_project(&state.workspace_database, id_of_project)
        .await
        .map_err(ErrorOfWorkspaceExecutionCleanup::Workspace)?;

    coordinator
        .teardown_simulations_of_project(&state.workspace_database, id_of_project)
        .await
        .map_err(|error| ErrorOfWorkspaceExecutionCleanup::Execution(error.to_string()))?;
    simulation_persistence::delete_simulations_of_project_in_workspace(
        &state.execution_database,
        &state.workspace_database,
        id_of_project,
    )
    .await
    .map_err(|error| ErrorOfWorkspaceExecutionCleanup::Execution(error.to_string()))?;
    project_operations::delete_project(&state.workspace_database, id_of_project)
        .await
        .map_err(ErrorOfWorkspaceExecutionCleanup::Workspace)?;

    publish_cleanup_change(state, None);
    Ok(())
}

pub async fn delete_prototype(
    state: &StateOfApp,
    coordinator: &CoordinatorOfSimulations,
    id_of_project: IdOfProject,
    id_of_prototype: IdOfPrototype,
) -> Result<(), ErrorOfWorkspaceExecutionCleanup<ErrorOfPrototype>> {
    let _guard = state.workspace_execution_lock.lock().await;
    prototype_operations::get_prototype(&state.workspace_database, id_of_project, id_of_prototype)
        .await
        .map_err(ErrorOfWorkspaceExecutionCleanup::Workspace)?;

    let variants =
        variant_operations::list_variants_of_prototype(&state.workspace_database, id_of_prototype)
            .await
            .map_err(|error| {
                ErrorOfWorkspaceExecutionCleanup::Workspace(error_of_prototype_from_variant(error))
            })?
            .into_iter()
            .map(|variant| *variant.id())
            .collect::<Vec<_>>();

    cleanup_variants(state, coordinator, &variants)
        .await
        .map_err(ErrorOfWorkspaceExecutionCleanup::Execution)?;
    prototype_operations::delete_prototype(
        &state.workspace_database,
        id_of_project,
        id_of_prototype,
    )
    .await
    .map_err(ErrorOfWorkspaceExecutionCleanup::Workspace)?;

    publish_cleanup_change(state, None);
    Ok(())
}

pub async fn delete_variant(
    state: &StateOfApp,
    coordinator: &CoordinatorOfSimulations,
    id_of_prototype: IdOfPrototype,
    id_of_variant: IdOfVariant,
) -> Result<(), ErrorOfWorkspaceExecutionCleanup<ErrorOfVariantPersistence>> {
    let _guard = state.workspace_execution_lock.lock().await;
    let variants =
        variant_operations::list_variants_of_prototype(&state.workspace_database, id_of_prototype)
            .await
            .map_err(ErrorOfWorkspaceExecutionCleanup::Workspace)?;
    if !variants
        .iter()
        .any(|variant| variant.id() == &id_of_variant)
    {
        return Err(ErrorOfWorkspaceExecutionCleanup::Workspace(
            ErrorOfVariantPersistence::VariantNotFound,
        ));
    }

    cleanup_variants(state, coordinator, &[id_of_variant])
        .await
        .map_err(ErrorOfWorkspaceExecutionCleanup::Execution)?;
    variant_operations::delete_variant(&state.workspace_database, id_of_prototype, id_of_variant)
        .await
        .map_err(ErrorOfWorkspaceExecutionCleanup::Workspace)?;

    publish_cleanup_change(state, Some(id_of_variant.to_string()));
    Ok(())
}

fn error_of_prototype_from_variant(error: ErrorOfVariantPersistence) -> ErrorOfPrototype {
    match error {
        ErrorOfVariantPersistence::Storage(error) => ErrorOfPrototype::StorageFailure(error),
        ErrorOfVariantPersistence::PrototypeNotFound => ErrorOfPrototype::PrototypeNotFound,
        ErrorOfVariantPersistence::InvalidStoredData(reason) => {
            ErrorOfPrototype::InvalidStoredData(reason)
        }
        other => ErrorOfPrototype::InvalidStoredData(other.to_string()),
    }
}

async fn cleanup_variants(
    state: &StateOfApp,
    coordinator: &CoordinatorOfSimulations,
    variants: &[IdOfVariant],
) -> Result<(), String> {
    coordinator
        .teardown_simulations_of_variants(variants)
        .await?;
    simulation_persistence::delete_simulations_of_variants(&state.execution_database, variants)
        .await
        .map_err(|error| error.to_string())
}

fn publish_cleanup_change(state: &StateOfApp, id_of_variant: Option<String>) {
    state
        .database_changes
        .publish_simulation_data_after_commit(EventOfSimulationDataChanged::new(
            None,
            id_of_variant,
            [
                ScopeOfSimulationDataChange::Queue,
                ScopeOfSimulationDataChange::Simulation,
                ScopeOfSimulationDataChange::Trials,
                ScopeOfSimulationDataChange::Summary,
            ],
        ));
}
