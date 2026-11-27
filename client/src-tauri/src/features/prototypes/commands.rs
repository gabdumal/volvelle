use tauri::State;

use crate::{
    app::state::AppState,
    integrations::ludii::LudiiRuntime,
    shared::domain::ids::{IdOfProject, IdOfPrototype},
};

use super::{
    dto::{
        CreateRequestOfPrototype, DtoOfPrototype, DtoOfSummaryOfPrototype, UpdateRequestOfPrototype,
    },
    errors::CommandErrorOfPrototype,
    operations,
};

#[tauri::command]
#[specta::specta]
pub async fn prototypes_create(
    state: State<'_, AppState>,
    ludii_service: State<'_, LudiiRuntime>,
    request: CreateRequestOfPrototype,
) -> Result<DtoOfSummaryOfPrototype, CommandErrorOfPrototype> {
    let id_of_project = parse_id_of_project(&request.id_of_project)?;
    operations::create_prototype_for_project(
        &state.database,
        ludii_service.inner().clone(),
        id_of_project,
        request.name,
        request.notes,
        request.source_file_name,
        request.content,
    )
    .await
    .map(|prototype| DtoOfSummaryOfPrototype::from(&prototype))
    .map_err(Into::into)
}

#[tauri::command]
#[specta::specta]
pub async fn prototypes_get(
    state: State<'_, AppState>,
    id_of_project: String,
    id_of_prototype: String,
) -> Result<DtoOfPrototype, CommandErrorOfPrototype> {
    let id_of_project = parse_id_of_project(&id_of_project)?;
    let id_of_prototype = parse_id_of_prototype(&id_of_prototype)?;
    operations::get_prototype(&state.database, id_of_project, id_of_prototype)
        .await
        .map(DtoOfPrototype::from)
        .map_err(Into::into)
}

#[tauri::command]
#[specta::specta]
pub async fn prototypes_list(
    state: State<'_, AppState>,
    id_of_project: String,
) -> Result<Vec<DtoOfSummaryOfPrototype>, CommandErrorOfPrototype> {
    let id_of_project = parse_id_of_project(&id_of_project)?;
    operations::list_prototypes_of_project(&state.database, id_of_project)
        .await
        .map(|prototypes| {
            prototypes
                .into_iter()
                .map(DtoOfSummaryOfPrototype::from)
                .collect()
        })
        .map_err(Into::into)
}

#[tauri::command]
#[specta::specta]
pub async fn prototypes_update(
    state: State<'_, AppState>,
    request: UpdateRequestOfPrototype,
) -> Result<DtoOfSummaryOfPrototype, CommandErrorOfPrototype> {
    let id_of_project = parse_id_of_project(&request.id_of_project)?;
    let id_of_prototype = parse_id_of_prototype(&request.id_of_prototype)?;
    operations::update_prototype(
        &state.database,
        id_of_project,
        id_of_prototype,
        request.name,
        request.notes,
        request.source_file_name,
    )
    .await
    .map(DtoOfSummaryOfPrototype::from)
    .map_err(Into::into)
}

#[tauri::command]
#[specta::specta]
pub async fn prototypes_delete(
    state: State<'_, AppState>,
    id_of_project: String,
    id_of_prototype: String,
) -> Result<(), CommandErrorOfPrototype> {
    let id_of_project = parse_id_of_project(&id_of_project)?;
    let id_of_prototype = parse_id_of_prototype(&id_of_prototype)?;
    operations::delete_prototype(&state.database, id_of_project, id_of_prototype)
        .await
        .map_err(Into::into)
}

fn parse_id_of_project(id: &str) -> Result<IdOfProject, CommandErrorOfPrototype> {
    id.parse::<IdOfProject>()
        .map_err(|_| CommandErrorOfPrototype::project_id_is_invalid())
}

fn parse_id_of_prototype(id: &str) -> Result<IdOfPrototype, CommandErrorOfPrototype> {
    id.parse::<IdOfPrototype>()
        .map_err(|_| CommandErrorOfPrototype::prototype_id_is_invalid())
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::UpdateRequestOfPrototype;

    #[test]
    fn prototype_update_contract_rejects_content_changes() {
        let update = serde_json::from_value::<UpdateRequestOfPrototype>(json!({
            "idOfProject": "00000000-0000-4000-8000-000000000001",
            "idOfPrototype": "00000000-0000-4000-8000-000000000002",
            "name": "Updated",
            "notes": "New notes",
            "sourceFileName": "Updated.lud",
            "content": "attempted source replacement"
        }));
        assert!(update.is_err());
    }
}
