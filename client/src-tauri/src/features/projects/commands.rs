use tauri::State;

use crate::{app::state::StateOfApp, shared::domain::ids::IdOfProject};

use super::{
    dto::{CreateRequestOfProject, DtoOfProject, DtoOfSummaryOfProject, UpdateRequestOfProject},
    errors::CommandErrorOfProject,
    operations,
};

#[tauri::command]
#[specta::specta]
pub async fn create_project(
    state: State<'_, StateOfApp>,
    request: CreateRequestOfProject,
) -> Result<DtoOfProject, CommandErrorOfProject> {
    operations::create_project(&state.database, request.name, request.notes)
        .await
        .map(DtoOfProject::from)
        .map_err(Into::into)
}

#[tauri::command]
#[specta::specta]
pub async fn get_project(
    state: State<'_, StateOfApp>,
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
pub async fn list_projects(
    state: State<'_, StateOfApp>,
) -> Result<Vec<DtoOfSummaryOfProject>, CommandErrorOfProject> {
    operations::list_projects(&state.database)
        .await
        .map(|projects| projects.iter().map(DtoOfSummaryOfProject::from).collect())
        .map_err(Into::into)
}

#[tauri::command]
#[specta::specta]
pub async fn update_project(
    state: State<'_, StateOfApp>,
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
pub async fn delete_project(
    state: State<'_, StateOfApp>,
    id: String,
) -> Result<(), CommandErrorOfProject> {
    let id_of_project = parse_id_of_project(&id)?;
    operations::delete_project(&state.database, id_of_project)
        .await
        .map_err(Into::into)
}

fn parse_id_of_project(id: &str) -> Result<IdOfProject, CommandErrorOfProject> {
    id.parse::<IdOfProject>()
        .map_err(|_| CommandErrorOfProject::invalid_id_of_project())
}
