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
    use crate::features::projects::{
        application::{ports::RepositoryOfProject, testing::FakeRepositoryOfProject},
        domain::Project,
    };

    use super::{
        handle_create, handle_delete, handle_get, handle_list, handle_update, parse_id_of_project,
    };
    use crate::features::projects::interface::{
        CommandErrorCodeOfProject, CreateRequestOfProject, UpdateRequestOfProject,
    };

    #[tokio::test]
    async fn creates_and_returns_a_project_dto() {
        let repository = FakeRepositoryOfProject::new();

        let project = handle_create(
            &repository,
            CreateRequestOfProject {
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
        let repository = FakeRepositoryOfProject::new();
        let request = CreateRequestOfProject {
            name: "Chess".to_owned(),
            description: String::new(),
        };

        handle_create(&repository, request.clone()).await.unwrap();

        let error = handle_create(&repository, request).await.unwrap_err();

        assert_eq!(
            error.code,
            CommandErrorCodeOfProject::NameOfProjectAlreadyExists
        );
        assert_eq!(
            error.field,
            Some(crate::features::projects::interface::FieldOfProject::Name)
        );
    }

    #[tokio::test]
    async fn retrieves_a_project_by_uuid_string() {
        let repository = FakeRepositoryOfProject::new();
        let created = Project::create("Chess", "Notes").unwrap();
        let id = created.id().to_string();
        repository.insert(&created).await.unwrap();

        let result = handle_get(&repository, &id).await.unwrap();

        assert_eq!(result.id, id);
        assert_eq!(result.name, "Chess");
    }

    #[tokio::test]
    async fn rejects_malformed_id_of_projects() {
        let repository = FakeRepositoryOfProject::new();

        let error = handle_get(&repository, "not-a-uuid").await.unwrap_err();

        assert_eq!(error.code, CommandErrorCodeOfProject::InvalidIdOfProject);
    }

    #[tokio::test]
    async fn lists_projects_as_dtos() {
        let repository = FakeRepositoryOfProject::new();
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
        let repository = FakeRepositoryOfProject::new();
        let created = Project::create("Original", "Old").unwrap();
        let id = created.id().to_string();
        repository.insert(&created).await.unwrap();

        let updated = handle_update(
            &repository,
            UpdateRequestOfProject {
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
        let repository = FakeRepositoryOfProject::new();
        let first = Project::create("First", "").unwrap();
        let second = Project::create("Second", "").unwrap();
        repository.insert(&first).await.unwrap();
        repository.insert(&second).await.unwrap();

        let error = handle_update(
            &repository,
            UpdateRequestOfProject {
                id: second.id().to_string(),
                name: "FIRST".to_owned(),
                description: String::new(),
            },
        )
        .await
        .unwrap_err();

        assert_eq!(
            error.code,
            CommandErrorCodeOfProject::NameOfProjectAlreadyExists
        );
    }

    #[tokio::test]
    async fn deletes_a_project() {
        let repository = FakeRepositoryOfProject::new();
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
        let repository = FakeRepositoryOfProject::new();
        let missing_id = Project::create("Temporary", "").unwrap().id().to_string();

        let error = handle_get(&repository, &missing_id).await.unwrap_err();

        assert_eq!(error.code, CommandErrorCodeOfProject::ProjectNotFound);
    }
}
