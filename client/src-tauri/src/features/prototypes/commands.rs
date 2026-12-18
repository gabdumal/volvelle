use tauri::State;

use crate::{
    app::{state::StateOfApp, workspace_execution_cleanup},
    features::simulations::coordinator::CoordinatorOfSimulations,
    integrations::ludii::RuntimeOfLudii,
    shared::domain::ids::{IdOfProject, IdOfPrototype, parse_typed_id},
};

use super::{
    dto::{
        PrototypeInProjectList, RequestToCreatePrototype, RequestToUpdatePrototype,
        ResponseOfPrototypeCreation, ResponseOfPrototypeDetails,
    },
    errors::CommandErrorOfPrototype,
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
    workspace_execution_cleanup::delete_prototype(
        state.inner(),
        coordinator.inner(),
        id_of_project,
        id_of_prototype,
    )
    .await
    .map_err(|error| match error {
        workspace_execution_cleanup::ErrorOfWorkspaceExecutionCleanup::Workspace(error) => {
            CommandErrorOfPrototype::from(error)
        }
        workspace_execution_cleanup::ErrorOfWorkspaceExecutionCleanup::Execution(reason) => {
            CommandErrorOfPrototype::simulation_coordinator_failure(reason)
        }
    })?;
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
