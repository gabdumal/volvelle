//! Tauri IPC commands for the Projects feature.

use tauri::State;

use crate::features::projects::{
    application::{
        ports::ProjectRepository,
        use_cases::{create_project, delete_project, get_project, list_projects, update_project},
    },
    domain::IdOfProject,
};

use super::{
    dto::{CreateProjectRequest, ProjectDto, UpdateProjectRequest},
    errors::ProjectCommandError,
    state::ProjectCommandState,
};

#[tauri::command]
#[specta::specta]
pub async fn projects_create(
    state: State<'_, ProjectCommandState>,
    request: CreateProjectRequest,
) -> Result<ProjectDto, ProjectCommandError> {
    handle_create(state.repository.as_ref(), request).await
}

#[tauri::command]
#[specta::specta]
pub async fn projects_get(
    state: State<'_, ProjectCommandState>,
    id: String,
) -> Result<ProjectDto, ProjectCommandError> {
    handle_get(state.repository.as_ref(), &id).await
}

#[tauri::command]
#[specta::specta]
pub async fn projects_list(
    state: State<'_, ProjectCommandState>,
) -> Result<Vec<ProjectDto>, ProjectCommandError> {
    handle_list(state.repository.as_ref()).await
}

#[tauri::command]
#[specta::specta]
pub async fn projects_update(
    state: State<'_, ProjectCommandState>,
    request: UpdateProjectRequest,
) -> Result<ProjectDto, ProjectCommandError> {
    handle_update(state.repository.as_ref(), request).await
}

#[tauri::command]
#[specta::specta]
pub async fn projects_delete(
    state: State<'_, ProjectCommandState>,
    id: String,
) -> Result<(), ProjectCommandError> {
    handle_delete(state.repository.as_ref(), &id).await
}

async fn handle_create(
    repository: &dyn ProjectRepository,
    request: CreateProjectRequest,
) -> Result<ProjectDto, ProjectCommandError> {
    let project = create_project::execute(repository, request.name, request.description).await?;

    Ok(project.into())
}

async fn handle_get(
    repository: &dyn ProjectRepository,
    id: &str,
) -> Result<ProjectDto, ProjectCommandError> {
    let id = parse_id_of_project(id)?;
    let project = get_project::execute(repository, id).await?;

    Ok(project.into())
}

async fn handle_list(
    repository: &dyn ProjectRepository,
) -> Result<Vec<ProjectDto>, ProjectCommandError> {
    let projects = list_projects::execute(repository).await?;

    Ok(projects.into_iter().map(Into::into).collect())
}

async fn handle_update(
    repository: &dyn ProjectRepository,
    request: UpdateProjectRequest,
) -> Result<ProjectDto, ProjectCommandError> {
    let id = parse_id_of_project(&request.id)?;
    let project =
        update_project::execute(repository, id, request.name, request.description).await?;

    Ok(project.into())
}

async fn handle_delete(
    repository: &dyn ProjectRepository,
    id: &str,
) -> Result<(), ProjectCommandError> {
    let id = parse_id_of_project(id)?;
    delete_project::execute(repository, id).await?;

    Ok(())
}

fn parse_id_of_project(value: &str) -> Result<IdOfProject, ProjectCommandError> {
    value
        .parse::<IdOfProject>()
        .map_err(|_| ProjectCommandError::invalid_id_of_project())
}

#[cfg(test)]
mod tests {
    use crate::features::projects::{
        DEFINITIONS_OF_PROJECT,
        application::{ports::ProjectRepository, testing::FakeProjectRepository},
        domain::Project,
    };

    use super::{
        handle_create, handle_delete, handle_get, handle_list, handle_update, parse_id_of_project,
    };
    use crate::features::projects::interface::{
        CreateProjectRequest, ProjectCommandErrorCode, UpdateProjectRequest,
    };

    #[tokio::test]
    async fn creates_and_returns_a_project_dto() {
        let repository = FakeProjectRepository::new();

        let project = handle_create(
            &repository,
            CreateProjectRequest {
                name: "Chess Research".to_owned(),
                description: "Opening ideas".to_owned(),
            },
        )
        .await
        .expect("create should succeed");

        assert_eq!(project.name, "Chess Research");
        assert_eq!(project.description, "Opening ideas");
        assert!(!project.id.is_empty());

        let id_of_project = parse_id_of_project(&project.id).unwrap();
        let persisted = repository.find_by_id(&id_of_project).await.unwrap();
        assert!(persisted.is_some());
    }

    #[tokio::test]
    async fn create_returns_a_duplicate_name_error() {
        let repository = FakeProjectRepository::new();
        let request = CreateProjectRequest {
            name: "Chess".to_owned(),
            description: String::new(),
        };

        handle_create(&repository, request.clone()).await.unwrap();

        let error = handle_create(&repository, request).await.unwrap_err();

        assert_eq!(
            error.code,
            ProjectCommandErrorCode::NameOfProjectAlreadyExists
        );
        assert_eq!(
            error.field.as_deref(),
            Some(DEFINITIONS_OF_PROJECT.entity.fields.name.name)
        );
    }

    #[tokio::test]
    async fn retrieves_a_project_by_uuid_string() {
        let repository = FakeProjectRepository::new();
        let created = Project::create("Chess", "Notes").unwrap();
        let id = created.id().to_string();
        repository.insert(&created).await.unwrap();

        let result = handle_get(&repository, &id).await.unwrap();

        assert_eq!(result.id, id);
        assert_eq!(result.name, "Chess");
    }

    #[tokio::test]
    async fn rejects_malformed_id_of_projects() {
        let repository = FakeProjectRepository::new();

        let error = handle_get(&repository, "not-a-uuid").await.unwrap_err();

        assert_eq!(error.code, ProjectCommandErrorCode::InvalidIdOfProject);
    }

    #[tokio::test]
    async fn lists_projects_as_dtos() {
        let repository = FakeProjectRepository::new();
        let zulu = Project::create("Zulu", "").unwrap();
        let alpha = Project::create("Alpha", "").unwrap();

        repository.insert(&zulu).await.unwrap();
        repository.insert(&alpha).await.unwrap();

        let result = handle_list(&repository).await.unwrap();

        assert_eq!(result.len(), 2);
        assert_eq!(result[0].name, "Alpha");
        assert_eq!(result[1].name, "Zulu");
    }

    #[tokio::test]
    async fn updates_a_project_without_changing_its_id() {
        let repository = FakeProjectRepository::new();
        let created = Project::create("Original", "Old").unwrap();
        let id = created.id().to_string();
        repository.insert(&created).await.unwrap();

        let updated = handle_update(
            &repository,
            UpdateProjectRequest {
                id: id.clone(),
                name: "Updated".to_owned(),
                description: "New".to_owned(),
            },
        )
        .await
        .unwrap();

        assert_eq!(updated.id, id);
        assert_eq!(updated.name, "Updated");
        assert_eq!(updated.description, "New");
    }

    #[tokio::test]
    async fn update_reports_duplicate_name() {
        let repository = FakeProjectRepository::new();
        let first = Project::create("First", "").unwrap();
        let second = Project::create("Second", "").unwrap();
        repository.insert(&first).await.unwrap();
        repository.insert(&second).await.unwrap();

        let error = handle_update(
            &repository,
            UpdateProjectRequest {
                id: second.id().to_string(),
                name: "FIRST".to_owned(),
                description: String::new(),
            },
        )
        .await
        .unwrap_err();

        assert_eq!(
            error.code,
            ProjectCommandErrorCode::NameOfProjectAlreadyExists
        );
    }

    #[tokio::test]
    async fn deletes_a_project() {
        let repository = FakeProjectRepository::new();
        let created = Project::create("To delete", "").unwrap();
        let id = created.id().to_string();
        repository.insert(&created).await.unwrap();

        handle_delete(&repository, &id)
            .await
            .expect("delete should succeed");

        let id_of_project = *created.id();
        assert!(
            repository
                .find_by_id(&id_of_project)
                .await
                .unwrap()
                .is_none()
        );
    }

    #[tokio::test]
    async fn maps_a_missing_project_to_not_found() {
        let repository = FakeProjectRepository::new();
        let missing_id = Project::create("Temporary", "").unwrap().id().to_string();

        let error = handle_get(&repository, &missing_id).await.unwrap_err();

        assert_eq!(error.code, ProjectCommandErrorCode::ProjectNotFound);
    }
}
