use tauri::State;

use crate::{
    app::state::StateOfApp,
    features::simulations::coordinator::CoordinatorOfSimulations,
    infrastructure::database_changes::{EventOfSimulationDataChanged, ScopeOfSimulationDataChange},
    shared::domain::ids::{IdOfProject, parse_typed_id},
};

use super::{
    dto::{
        ProjectInListOfProjects, RequestToCreateProject, RequestToUpdateProject,
        ResponseOfProjectDetails,
    },
    errors::{CommandErrorOfProject, ErrorOfProject},
    operations,
};

#[tauri::command]
pub async fn create_project(
    state: State<'_, StateOfApp>,
    request: RequestToCreateProject,
) -> Result<ResponseOfProjectDetails, CommandErrorOfProject> {
    let project = operations::create_project(&state.database, request.name, request.notes)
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
    operations::get_project(&state.database, id_of_project)
        .await
        .map(ResponseOfProjectDetails::from)
        .map_err(Into::into)
}

#[tauri::command]
pub async fn list_projects(
    state: State<'_, StateOfApp>,
) -> Result<Vec<ProjectInListOfProjects>, CommandErrorOfProject> {
    operations::list_projects(&state.database)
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
    let project =
        operations::update_project(&state.database, id_of_project, request.name, request.notes)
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
    const MAXIMUM_ATTEMPTS_TO_DELETE_PROJECT: usize = 3;

    let id_of_project = parse_id_of_project(&id)?;

    for _ in 0..MAXIMUM_ATTEMPTS_TO_DELETE_PROJECT {
        coordinator
            .teardown_simulations_of_project(id_of_project)
            .await
            .map_err(CommandErrorOfProject::simulation_coordinator_failure)?;

        match operations::delete_project(&state.database, id_of_project).await {
            Ok(()) => {
                state.database_changes.publish_simulation_data_after_commit(
                    EventOfSimulationDataChanged::new(
                        None,
                        None,
                        [
                            ScopeOfSimulationDataChange::Queue,
                            ScopeOfSimulationDataChange::Simulation,
                            ScopeOfSimulationDataChange::Trials,
                            ScopeOfSimulationDataChange::Summary,
                        ],
                    ),
                );
                return Ok(());
            }
            Err(ErrorOfProject::SimulationsRequireTeardown) => continue,
            Err(error) => return Err(error.into()),
        }
    }

    Err(CommandErrorOfProject::simulation_coordinator_failure(
        "New simulations continued to appear while the project was being deleted.",
    ))
}

fn parse_id_of_project(id: &str) -> Result<IdOfProject, CommandErrorOfProject> {
    parse_typed_id(id, CommandErrorOfProject::invalid_id_of_project)
}
