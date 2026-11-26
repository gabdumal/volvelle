use tauri::State;

use crate::{app::state::AppState, shared::domain::ids::IdOfProject};

use super::{
    dto::{CreateRequestOfProject, DtoOfProject, DtoOfSummaryOfProject, UpdateRequestOfProject},
    errors::CommandErrorOfProject,
    operations,
};

#[tauri::command]
#[specta::specta]
pub async fn projects_create(
    state: State<'_, AppState>,
    request: CreateRequestOfProject,
) -> Result<DtoOfProject, CommandErrorOfProject> {
    operations::create_project(&state.database, request.name, request.notes)
        .await
        .map(DtoOfProject::from)
        .map_err(Into::into)
}

#[tauri::command]
#[specta::specta]
pub async fn projects_get(
    state: State<'_, AppState>,
    id: String,
) -> Result<DtoOfProject, CommandErrorOfProject> {
    let id_of_project = parse_id_of_project(&id)?;
    operations::get_project(&state.database, id_of_project)
        .await
        .map(DtoOfProject::from)
        .map_err(Into::into)
}

#[tauri::command]
#[specta::specta]
pub async fn projects_list(
    state: State<'_, AppState>,
) -> Result<Vec<DtoOfSummaryOfProject>, CommandErrorOfProject> {
    operations::list_projects(&state.database)
        .await
        .map(|projects| projects.iter().map(DtoOfSummaryOfProject::from).collect())
        .map_err(Into::into)
}

#[tauri::command]
#[specta::specta]
pub async fn projects_update(
    state: State<'_, AppState>,
    request: UpdateRequestOfProject,
) -> Result<DtoOfProject, CommandErrorOfProject> {
    let id_of_project = parse_id_of_project(&request.id)?;
    operations::update_project(&state.database, id_of_project, request.name, request.notes)
        .await
        .map(DtoOfProject::from)
        .map_err(Into::into)
}

#[tauri::command]
#[specta::specta]
pub async fn projects_delete(
    state: State<'_, AppState>,
    id: String,
) -> Result<(), CommandErrorOfProject> {
    let id_of_project = parse_id_of_project(&id)?;
    operations::delete_project(&state.database, id_of_project)
        .await
        .map_err(Into::into)
}

fn parse_id_of_project(id: &str) -> Result<IdOfProject, CommandErrorOfProject> {
    id.parse::<IdOfProject>()
        .map_err(|_| CommandErrorOfProject::project_id_is_invalid())
}
