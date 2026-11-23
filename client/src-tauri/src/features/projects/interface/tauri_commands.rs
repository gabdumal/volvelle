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
    handle_create(state.repository_of_project.as_ref(), request).await
}

#[tauri::command]
#[specta::specta]
pub async fn projects_get(
    state: State<'_, CommandStateOfProject>,
    id: String,
) -> Result<DtoOfProject, CommandErrorOfProject> {
    handle_get(state.repository_of_project.as_ref(), &id).await
}

#[tauri::command]
#[specta::specta]
pub async fn projects_list(
    state: State<'_, CommandStateOfProject>,
) -> Result<Vec<DtoOfProject>, CommandErrorOfProject> {
    handle_list(state.repository_of_project.as_ref()).await
}

#[tauri::command]
#[specta::specta]
pub async fn projects_update(
    state: State<'_, CommandStateOfProject>,
    request: UpdateRequestOfProject,
) -> Result<DtoOfProject, CommandErrorOfProject> {
    handle_update(state.repository_of_project.as_ref(), request).await
}

#[tauri::command]
#[specta::specta]
pub async fn projects_delete(
    state: State<'_, CommandStateOfProject>,
    id: String,
) -> Result<(), CommandErrorOfProject> {
    handle_delete(state.repository_of_project.as_ref(), &id).await
}

async fn handle_create(
    repository_of_project: &dyn RepositoryOfProject,
    request: CreateRequestOfProject,
) -> Result<DtoOfProject, CommandErrorOfProject> {
    let created_project =
        create_project::execute(repository_of_project, request.name, request.description).await?;

    Ok(created_project.into())
}

async fn handle_get(
    repository_of_project: &dyn RepositoryOfProject,
    id: &str,
) -> Result<DtoOfProject, CommandErrorOfProject> {
    let id_of_project = parse_id_of_project(id)?;
    let found_project = get_project::execute(repository_of_project, id_of_project).await?;

    Ok(found_project.into())
}

async fn handle_list(
    repository_of_project: &dyn RepositoryOfProject,
) -> Result<Vec<DtoOfProject>, CommandErrorOfProject> {
    let listed_projects = list_projects::execute(repository_of_project).await?;

    Ok(listed_projects.into_iter().map(Into::into).collect())
}

async fn handle_update(
    repository_of_project: &dyn RepositoryOfProject,
    request: UpdateRequestOfProject,
) -> Result<DtoOfProject, CommandErrorOfProject> {
    let id_of_project = parse_id_of_project(&request.id)?;
    let updated_project = update_project::execute(
        repository_of_project,
        id_of_project,
        request.name,
        request.description,
    )
    .await?;

    Ok(updated_project.into())
}

async fn handle_delete(
    repository_of_project: &dyn RepositoryOfProject,
    id: &str,
) -> Result<(), CommandErrorOfProject> {
    let id_of_project = parse_id_of_project(id)?;
    delete_project::execute(repository_of_project, id_of_project).await?;

    Ok(())
}

fn parse_id_of_project(id: &str) -> Result<IdOfProject, CommandErrorOfProject> {
    id.parse::<IdOfProject>()
        .map_err(|_| CommandErrorOfProject::invalid_id_of_project())
}

#[cfg(test)]
mod tests {
    use super::parse_id_of_project;
    use crate::features::projects::interface::COMMAND_ERROR_CODES_OF_PROJECT;

    #[test]
    fn rejects_malformed_id_of_project_at_the_ipc_boundary() {
        let error = parse_id_of_project("not-a-uuid").unwrap_err();

        assert_eq!(
            error.code,
            COMMAND_ERROR_CODES_OF_PROJECT.invalid_id_of_project
        );
    }
}
