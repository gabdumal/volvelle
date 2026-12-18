use tauri::State;

use crate::{
    app::{state::StateOfApp, workspace_execution_cleanup},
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
    state: State<'_, StateOfApp>,
    request: RequestToCreateProject,
) -> Result<ResponseOfProjectDetails, CommandErrorOfProject> {
    let project =
        operations::create_project(&state.workspace_database, request.name, request.notes)
            .await
            .map_err(CommandErrorOfProject::from)?;
    Ok(ResponseOfProjectDetails::from(project))
}

#[tauri::command]
pub async fn get_project(
    state: State<'_, StateOfApp>,
    id: String,
) -> Result<ResponseOfProjectDetails, CommandErrorOfProject> {
    let id_of_project = parse_id_of_project(&id)?;
    operations::get_project(&state.workspace_database, id_of_project)
        .await
        .map(ResponseOfProjectDetails::from)
        .map_err(Into::into)
}

#[tauri::command]
pub async fn list_projects(
    state: State<'_, StateOfApp>,
) -> Result<Vec<ProjectInListOfProjects>, CommandErrorOfProject> {
    operations::list_projects(&state.workspace_database)
        .await
        .map(|projects| projects.iter().map(ProjectInListOfProjects::from).collect())
        .map_err(Into::into)
}

#[tauri::command]
pub async fn update_project(
    state: State<'_, StateOfApp>,
    request: RequestToUpdateProject,
) -> Result<ResponseOfProjectDetails, CommandErrorOfProject> {
    let id_of_project = parse_id_of_project(&request.id)?;
    let project = operations::update_project(
        &state.workspace_database,
        id_of_project,
        request.name,
        request.notes,
    )
    .await
    .map_err(CommandErrorOfProject::from)?;
    Ok(ResponseOfProjectDetails::from(project))
}

#[tauri::command]
pub async fn delete_project(
    state: State<'_, StateOfApp>,
    coordinator: State<'_, CoordinatorOfSimulations>,
    id: String,
) -> Result<(), CommandErrorOfProject> {
    let id_of_project = parse_id_of_project(&id)?;
    workspace_execution_cleanup::delete_project(state.inner(), coordinator.inner(), id_of_project)
        .await
        .map_err(|error| match error {
            workspace_execution_cleanup::ErrorOfWorkspaceExecutionCleanup::Workspace(error) => {
                CommandErrorOfProject::from(error)
            }
            workspace_execution_cleanup::ErrorOfWorkspaceExecutionCleanup::Execution(reason) => {
                CommandErrorOfProject::simulation_coordinator_failure(reason)
            }
        })
}

fn parse_id_of_project(id: &str) -> Result<IdOfProject, CommandErrorOfProject> {
    parse_typed_id(id, CommandErrorOfProject::invalid_id_of_project)
}
