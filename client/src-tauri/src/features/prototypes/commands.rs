use tauri::State;

use crate::{
    app::state::StateOfApp,
    features::simulations::coordinator::CoordinatorOfSimulations,
    infrastructure::database_changes::{EventOfSimulationDataChanged, ScopeOfSimulationDataChange},
    integrations::ludii::RuntimeOfLudii,
    shared::domain::ids::{IdOfProject, IdOfPrototype, IdOfVariant, parse_typed_id},
};

use super::{
    dto::{
        PrototypeInProjectList, RequestToCreatePrototype, RequestToUpdatePrototype,
        ResponseOfPrototypeCreation, ResponseOfPrototypeDetails,
    },
    errors::{CommandErrorOfPrototype, ErrorOfPrototype},
    operations,
};

#[tauri::command]
pub async fn create_prototype_in_project(
    state: State<'_, StateOfApp>,
    ludii_service: State<'_, RuntimeOfLudii>,
    request: RequestToCreatePrototype,
) -> Result<ResponseOfPrototypeCreation, CommandErrorOfPrototype> {
    let id_of_project = parse_id_of_project(&request.id_of_project)?;
    let prototype = operations::create_prototype_for_project(
        &state.workspace_database,
        ludii_service.inner().clone(),
        id_of_project,
        request.name,
        request.notes,
        request.name_of_source_file,
        request.content,
    )
    .await
    .map_err(CommandErrorOfPrototype::from)?;
    Ok(ResponseOfPrototypeCreation::from(&prototype))
}

#[tauri::command]
pub async fn get_prototype_in_project(
    state: State<'_, StateOfApp>,
    id_of_project: String,
    id_of_prototype: String,
) -> Result<ResponseOfPrototypeDetails, CommandErrorOfPrototype> {
    let id_of_project = parse_id_of_project(&id_of_project)?;
    let id_of_prototype = parse_id_of_prototype(&id_of_prototype)?;
    operations::get_prototype(&state.workspace_database, id_of_project, id_of_prototype)
        .await
        .map(ResponseOfPrototypeDetails::from)
        .map_err(Into::into)
}

#[tauri::command]
pub async fn list_prototypes_in_project(
    state: State<'_, StateOfApp>,
    id_of_project: String,
) -> Result<Vec<PrototypeInProjectList>, CommandErrorOfPrototype> {
    let id_of_project = parse_id_of_project(&id_of_project)?;
    operations::list_prototypes_of_project(&state.workspace_database, id_of_project)
        .await
        .map(|prototypes| {
            prototypes
                .into_iter()
                .map(PrototypeInProjectList::from)
                .collect()
        })
        .map_err(Into::into)
}

#[tauri::command]
pub async fn update_prototype_in_project(
    state: State<'_, StateOfApp>,
    request: RequestToUpdatePrototype,
) -> Result<PrototypeInProjectList, CommandErrorOfPrototype> {
    let id_of_project = parse_id_of_project(&request.id_of_project)?;
    let id_of_prototype = parse_id_of_prototype(&request.id_of_prototype)?;
    let prototype = operations::update_prototype(
        &state.workspace_database,
        id_of_project,
        id_of_prototype,
        request.name,
        request.notes,
        request.name_of_source_file,
    )
    .await
    .map_err(CommandErrorOfPrototype::from)?;
    Ok(PrototypeInProjectList::from(prototype))
}

#[tauri::command]
pub async fn delete_prototype_in_project(
    state: State<'_, StateOfApp>,
    coordinator: State<'_, CoordinatorOfSimulations>,
    id_of_project: String,
    id_of_prototype: String,
) -> Result<(), CommandErrorOfPrototype> {
    let id_of_project = parse_id_of_project(&id_of_project)?;
    let id_of_prototype = parse_id_of_prototype(&id_of_prototype)?;
    let _workspace_execution_guard = state.workspace_execution_lock.lock().await;

    // Validate the complete parent relationship before removing any execution history.
    operations::get_prototype(&state.workspace_database, id_of_project, id_of_prototype)
        .await
        .map_err(CommandErrorOfPrototype::from)?;

    let variant_ids = sqlx::query_scalar::<_, String>(
        "SELECT id FROM variants_of_prototype WHERE id_of_prototype = ? ORDER BY id",
    )
    .bind(id_of_prototype.to_string())
    .fetch_all(&state.workspace_database)
    .await
    .map_err(|error| CommandErrorOfPrototype::from(ErrorOfPrototype::StorageFailure(error)))?;

    let variants = variant_ids
        .into_iter()
        .map(|id| {
            id.parse::<IdOfVariant>().map_err(|error| {
                CommandErrorOfPrototype::from(ErrorOfPrototype::InvalidStoredData(format!(
                    "invalid Variant identifier while deleting Prototype: {error}"
                )))
            })
        })
        .collect::<Result<Vec<_>, _>>()?;

    // Each variant teardown is explicit. The coordinator serializes each teardown
    // with queue activation; the application lock prevents a concurrent Simulation
    // creation from adding new execution rows during the cleanup boundary.
    for id_of_variant in &variants {
        coordinator
            .teardown_simulations_of_variant(*id_of_variant)
            .await
            .map_err(CommandErrorOfPrototype::simulation_coordinator_failure)?;
    }
    crate::features::simulations::persistence::delete_simulations_of_variants(
        &state.execution_database,
        &variants,
    )
    .await
    .map_err(CommandErrorOfPrototype::simulation_coordinator_failure)?;

    operations::delete_prototype(&state.workspace_database, id_of_project, id_of_prototype)
        .await
        .map_err(CommandErrorOfPrototype::from)?;
    state
        .database_changes
        .publish_simulation_data_after_commit(EventOfSimulationDataChanged::new(
            None,
            None,
            [
                ScopeOfSimulationDataChange::Queue,
                ScopeOfSimulationDataChange::Simulation,
                ScopeOfSimulationDataChange::Trials,
                ScopeOfSimulationDataChange::Summary,
            ],
        ));
    Ok(())
}

fn parse_id_of_project(id: &str) -> Result<IdOfProject, CommandErrorOfPrototype> {
    parse_typed_id(id, CommandErrorOfPrototype::invalid_id_of_project)
}

fn parse_id_of_prototype(id: &str) -> Result<IdOfPrototype, CommandErrorOfPrototype> {
    parse_typed_id(id, CommandErrorOfPrototype::invalid_id_of_prototype)
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::RequestToUpdatePrototype;

    #[test]
    fn prototype_update_contract_rejects_content_changes() {
        let update = serde_json::from_value::<RequestToUpdatePrototype>(json!({
            "idOfProject": "00000000-0000-4000-8000-000000000001",
            "idOfPrototype": "00000000-0000-4000-8000-000000000002",
            "name": "Updated",
            "notes": "New notes",
            "nameOfSourceFile": "Updated.lud",
            "content": "attempted source replacement"
        }));
        assert!(update.is_err());
    }
}
