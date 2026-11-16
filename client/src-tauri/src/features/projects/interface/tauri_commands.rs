//! Tauri IPC commands for Project.

use tauri::State;

use crate::features::projects::{
    application::{
        ports::RepositoryOfProject,
        use_cases::{create_project, delete_project, get_project, list_projects, update_project},
    },
    domain::IdOfProject,
};

use super::{
    dto::{CreateRequestOfProject, DtoOfProject, UpdateRequestOfProject},
    errors::CommandErrorOfProject,
    state::CommandStateOfProject,
};

#[tauri::command]
#[specta::specta]
pub async fn projects_create(
    state: State<'_, CommandStateOfProject>,
    request: CreateRequestOfProject,
) -> Result<DtoOfProject, CommandErrorOfProject> {
    handle_create(state.repository.as_ref(), request).await
}

#[tauri::command]
#[specta::specta]
pub async fn projects_get(
    state: State<'_, CommandStateOfProject>,
    id: String,
) -> Result<DtoOfProject, CommandErrorOfProject> {
    handle_get(state.repository.as_ref(), &id).await
}

#[tauri::command]
#[specta::specta]
pub async fn projects_list(
    state: State<'_, CommandStateOfProject>,
) -> Result<Vec<DtoOfProject>, CommandErrorOfProject> {
    handle_list(state.repository.as_ref()).await
}

#[tauri::command]
#[specta::specta]
pub async fn projects_update(
    state: State<'_, CommandStateOfProject>,
    request: UpdateRequestOfProject,
) -> Result<DtoOfProject, CommandErrorOfProject> {
    handle_update(state.repository.as_ref(), request).await
}

#[tauri::command]
#[specta::specta]
pub async fn projects_delete(
    state: State<'_, CommandStateOfProject>,
    id: String,
) -> Result<(), CommandErrorOfProject> {
    handle_delete(state.repository.as_ref(), &id).await
}

async fn handle_create(
    repository: &dyn RepositoryOfProject,
    request: CreateRequestOfProject,
) -> Result<DtoOfProject, CommandErrorOfProject> {
    let project = create_project::execute(repository, request.name, request.description).await?;

    Ok(project.into())
}

async fn handle_get(
    repository: &dyn RepositoryOfProject,
    id: &str,
) -> Result<DtoOfProject, CommandErrorOfProject> {
    let id = parse_id_of_project(id)?;
    let project = get_project::execute(repository, id).await?;

    Ok(project.into())
}

async fn handle_list(
    repository: &dyn RepositoryOfProject,
) -> Result<Vec<DtoOfProject>, CommandErrorOfProject> {
    let projects = list_projects::execute(repository).await?;

    Ok(projects.into_iter().map(Into::into).collect())
}

async fn handle_update(
    repository: &dyn RepositoryOfProject,
    request: UpdateRequestOfProject,
) -> Result<DtoOfProject, CommandErrorOfProject> {
    let id = parse_id_of_project(&request.id)?;
    let project =
        update_project::execute(repository, id, request.name, request.description).await?;

    Ok(project.into())
}

async fn handle_delete(
    repository: &dyn RepositoryOfProject,
    id: &str,
) -> Result<(), CommandErrorOfProject> {
    let id = parse_id_of_project(id)?;
    delete_project::execute(repository, id).await?;

    Ok(())
}

fn parse_id_of_project(value: &str) -> Result<IdOfProject, CommandErrorOfProject> {
    value
        .parse::<IdOfProject>()
        .map_err(|_| CommandErrorOfProject::invalid_id_of_project())
}

#[cfg(test)]
mod tests {
    use super::parse_id_of_project;
    use crate::features::projects::interface::CommandErrorCodeOfProject;

    #[test]
    fn rejects_malformed_project_id_at_the_ipc_boundary() {
        let error = parse_id_of_project("not-a-uuid").unwrap_err();

        assert_eq!(error.code, CommandErrorCodeOfProject::InvalidIdOfProject);
    }
}
