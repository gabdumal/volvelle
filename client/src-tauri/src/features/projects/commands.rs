use tauri::State;

use crate::{
    app::resource_deletion,
    features::simulations::coordinator::CoordinatorOfSimulations,
    shared::domain::ids::{IdOfProject, parse_typed_id},
};

use super::{
    dto::{
        ProjectInListOfProjects, RequestToCreateProject, RequestToUpdateProject,
        ResponseOfProjectDetails,
    },
    errors::CommandErrorOfProject,
    operations,
};

#[tauri::command]
pub async fn create_project(
    state: State<'_, sqlx::SqlitePool>,
    request: RequestToCreateProject,
) -> Result<ResponseOfProjectDetails, CommandErrorOfProject> {
    let project = operations::create_project(state.inner(), request.name, request.notes)
        .await
        .map_err(CommandErrorOfProject::from)?;
    Ok(ResponseOfProjectDetails::from(project))
}

#[tauri::command]
pub async fn get_project(
    state: State<'_, sqlx::SqlitePool>,
    id: String,
) -> Result<ResponseOfProjectDetails, CommandErrorOfProject> {
    let id_of_project = parse_id_of_project(&id)?;
    operations::get_project(state.inner(), id_of_project)
        .await
        .map(ResponseOfProjectDetails::from)
        .map_err(Into::into)
}

#[tauri::command]
pub async fn list_projects(
    state: State<'_, sqlx::SqlitePool>,
) -> Result<Vec<ProjectInListOfProjects>, CommandErrorOfProject> {
    operations::list_projects(state.inner())
        .await
        .map(|projects| projects.iter().map(ProjectInListOfProjects::from).collect())
        .map_err(Into::into)
}

#[tauri::command]
pub async fn update_project(
    state: State<'_, sqlx::SqlitePool>,
    request: RequestToUpdateProject,
) -> Result<ResponseOfProjectDetails, CommandErrorOfProject> {
    let id_of_project = parse_id_of_project(&request.id)?;
    let project =
        operations::update_project(state.inner(), id_of_project, request.name, request.notes)
            .await
            .map_err(CommandErrorOfProject::from)?;
    Ok(ResponseOfProjectDetails::from(project))
}

#[tauri::command]
pub async fn delete_project(
    state: State<'_, sqlx::SqlitePool>,
    coordinator: State<'_, CoordinatorOfSimulations>,
    id: String,
) -> Result<(), CommandErrorOfProject> {
    let id_of_project = parse_id_of_project(&id)?;
    resource_deletion::delete_project(state.inner(), coordinator.inner(), id_of_project)
        .await
        .map_err(|error| match error {
            resource_deletion::ErrorOfResourceDeletion::Database(error) => {
                CommandErrorOfProject::from(error)
            }
            resource_deletion::ErrorOfResourceDeletion::Execution(reason) => {
                CommandErrorOfProject::simulation_coordinator_failure(reason)
            }
        })
}

fn parse_id_of_project(id: &str) -> Result<IdOfProject, CommandErrorOfProject> {
    parse_typed_id(id, CommandErrorOfProject::invalid_id_of_project)
}
