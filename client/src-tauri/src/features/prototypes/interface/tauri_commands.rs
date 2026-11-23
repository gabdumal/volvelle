use tauri::State;

use crate::features::{
    projects::{application::ports::RepositoryOfProject, domain::IdOfProject},
    prototypes::{
        application::{
            ports::RepositoryOfPrototype,
            use_cases::{
                create_prototype, delete_prototype, get_prototype, list_prototypes,
                update_prototype,
            },
        },
        domain::IdOfPrototype,
    },
};

use super::{
    dto::{
        CreateRequestOfPrototype, DtoOfPrototype, DtoOfPrototypeSummary, UpdateRequestOfPrototype,
    },
    errors::CommandErrorOfPrototype,
    state::CommandStateOfPrototype,
};

#[tauri::command]
#[specta::specta]
pub async fn prototypes_create(
    state: State<'_, CommandStateOfPrototype>,
    request: CreateRequestOfPrototype,
) -> Result<DtoOfPrototype, CommandErrorOfPrototype> {
    handle_create(
        state.repository_of_project.as_ref(),
        state.repository_of_prototype.as_ref(),
        request,
    )
    .await
}

#[tauri::command]
#[specta::specta]
pub async fn prototypes_get(
    state: State<'_, CommandStateOfPrototype>,
    id: String,
) -> Result<DtoOfPrototype, CommandErrorOfPrototype> {
    handle_get(state.repository_of_prototype.as_ref(), &id).await
}

#[tauri::command]
#[specta::specta]
pub async fn prototypes_list(
    state: State<'_, CommandStateOfPrototype>,
    id_of_project: String,
) -> Result<Vec<DtoOfPrototypeSummary>, CommandErrorOfPrototype> {
    handle_list(
        state.repository_of_project.as_ref(),
        state.repository_of_prototype.as_ref(),
        &id_of_project,
    )
    .await
}

#[tauri::command]
#[specta::specta]
pub async fn prototypes_update(
    state: State<'_, CommandStateOfPrototype>,
    request: UpdateRequestOfPrototype,
) -> Result<DtoOfPrototype, CommandErrorOfPrototype> {
    handle_update(state.repository_of_prototype.as_ref(), request).await
}

#[tauri::command]
#[specta::specta]
pub async fn prototypes_delete(
    state: State<'_, CommandStateOfPrototype>,
    id: String,
) -> Result<(), CommandErrorOfPrototype> {
    handle_delete(state.repository_of_prototype.as_ref(), &id).await
}

async fn handle_create(
    repository_of_project: &dyn RepositoryOfProject,
    repository_of_prototype: &dyn RepositoryOfPrototype,
    request: CreateRequestOfPrototype,
) -> Result<DtoOfPrototype, CommandErrorOfPrototype> {
    let id_of_project = parse_id_of_project(&request.id_of_project)?;
    let created_prototype = create_prototype::execute(
        repository_of_project,
        repository_of_prototype,
        id_of_project,
        request.name,
        request.description,
        request.ludeme,
    )
    .await?;

    Ok(created_prototype.into())
}

async fn handle_get(
    repository_of_prototype: &dyn RepositoryOfPrototype,
    id: &str,
) -> Result<DtoOfPrototype, CommandErrorOfPrototype> {
    let id_of_prototype = parse_id_of_prototype(id)?;
    let found_prototype = get_prototype::execute(repository_of_prototype, id_of_prototype).await?;

    Ok(found_prototype.into())
}

async fn handle_list(
    repository_of_project: &dyn RepositoryOfProject,
    repository_of_prototype: &dyn RepositoryOfPrototype,
    id_of_project: &str,
) -> Result<Vec<DtoOfPrototypeSummary>, CommandErrorOfPrototype> {
    let id_of_project = parse_id_of_project(id_of_project)?;
    let listed_prototypes = list_prototypes::execute(
        repository_of_project,
        repository_of_prototype,
        id_of_project,
    )
    .await?;

    Ok(listed_prototypes.into_iter().map(Into::into).collect())
}

async fn handle_update(
    repository_of_prototype: &dyn RepositoryOfPrototype,
    request: UpdateRequestOfPrototype,
) -> Result<DtoOfPrototype, CommandErrorOfPrototype> {
    let id_of_prototype = parse_id_of_prototype(&request.id)?;
    let updated_prototype = update_prototype::execute(
        repository_of_prototype,
        id_of_prototype,
        request.name,
        request.description,
    )
    .await?;

    Ok(updated_prototype.into())
}

async fn handle_delete(
    repository_of_prototype: &dyn RepositoryOfPrototype,
    id: &str,
) -> Result<(), CommandErrorOfPrototype> {
    let id_of_prototype = parse_id_of_prototype(id)?;
    delete_prototype::execute(repository_of_prototype, id_of_prototype).await?;

    Ok(())
}

fn parse_id_of_project(id: &str) -> Result<IdOfProject, CommandErrorOfPrototype> {
    id.parse::<IdOfProject>()
        .map_err(|_| CommandErrorOfPrototype::invalid_id_of_project())
}

fn parse_id_of_prototype(id: &str) -> Result<IdOfPrototype, CommandErrorOfPrototype> {
    id.parse::<IdOfPrototype>()
        .map_err(|_| CommandErrorOfPrototype::invalid_id_of_prototype())
}

#[cfg(test)]
mod tests {
    use super::{
        handle_create, handle_delete, handle_get, handle_list, handle_update, parse_id_of_project,
        parse_id_of_prototype,
    };
    use crate::features::{
        projects::{
            application::{ports::RepositoryOfProject, testing::FakeRepositoryOfProject},
            domain::{IdOfProject, Project},
        },
        prototypes::{
            application::{ports::RepositoryOfPrototype, testing::FakeRepositoryOfPrototype},
            domain::{IdOfPrototype, Prototype},
            interface::{
                COMMAND_ERROR_CODES_OF_PROTOTYPE, CreateRequestOfPrototype,
                UpdateRequestOfPrototype,
            },
        },
    };

    #[test]
    fn rejects_a_malformed_parent_id_of_project_at_the_prototype_ipc_boundary() {
        let error = parse_id_of_project("not-a-uuid").unwrap_err();

        assert_eq!(
            error.code,
            COMMAND_ERROR_CODES_OF_PROTOTYPE.invalid_id_of_project
        );
    }

    #[test]
    fn rejects_malformed_id_of_prototype_at_the_ipc_boundary() {
        let error = parse_id_of_prototype("not-a-uuid").unwrap_err();

        assert_eq!(
            error.code,
            COMMAND_ERROR_CODES_OF_PROTOTYPE.invalid_id_of_prototype
        );
    }

    #[test]
    fn parses_valid_identifiers_at_the_ipc_boundary() {
        let id_of_project = IdOfProject::new_v4();
        let id_of_prototype = IdOfPrototype::new_v4();

        assert_eq!(
            parse_id_of_project(&id_of_project.to_string()).unwrap(),
            id_of_project
        );
        assert_eq!(
            parse_id_of_prototype(&id_of_prototype.to_string()).unwrap(),
            id_of_prototype
        );
    }

    #[tokio::test]
    async fn create_handler_returns_the_original_ludeme_source() {
        let repository_of_project = FakeRepositoryOfProject::new();
        let repository_of_prototype = FakeRepositoryOfPrototype::new();
        let project = Project::create("Chess Research", "").unwrap();
        repository_of_project.insert(&project).await.unwrap();

        let ludeme_source = "  (game \"Chess\")\n";
        let created_prototype = handle_create(
            &repository_of_project,
            &repository_of_prototype,
            CreateRequestOfPrototype {
                id_of_project: project.id().to_string(),
                name: "Chess".to_owned(),
                description: "Opening research".to_owned(),
                ludeme: ludeme_source.to_owned(),
            },
        )
        .await
        .unwrap();

        assert_eq!(created_prototype.id_of_project, project.id().to_string());
        assert_eq!(created_prototype.ludeme, ludeme_source);
    }

    #[tokio::test]
    async fn list_handler_returns_only_prototypes_from_the_requested_project() {
        let repository_of_project = FakeRepositoryOfProject::new();
        let repository_of_prototype = FakeRepositoryOfPrototype::new();
        let first_project = Project::create("First Project", "").unwrap();
        let second_project = Project::create("Second Project", "").unwrap();
        repository_of_project.insert(&first_project).await.unwrap();
        repository_of_project.insert(&second_project).await.unwrap();

        let first_prototype =
            Prototype::create(*first_project.id(), "First Game", "", "first source").unwrap();
        let second_prototype =
            Prototype::create(*second_project.id(), "Second Game", "", "second source").unwrap();
        repository_of_prototype
            .insert(&first_prototype)
            .await
            .unwrap();
        repository_of_prototype
            .insert(&second_prototype)
            .await
            .unwrap();

        let listed_prototypes = handle_list(
            &repository_of_project,
            &repository_of_prototype,
            &first_project.id().to_string(),
        )
        .await
        .unwrap();

        assert_eq!(listed_prototypes.len(), 1);
        assert_eq!(listed_prototypes[0].id, first_prototype.id().to_string());
        assert_eq!(
            listed_prototypes[0].id_of_project,
            first_project.id().to_string()
        );
        assert_eq!(listed_prototypes[0].name, "First Game");
    }

    #[tokio::test]
    async fn get_and_delete_handlers_use_the_prototype_identifier() {
        let repository_of_prototype = FakeRepositoryOfPrototype::new();
        let prototype =
            Prototype::create(IdOfProject::new_v4(), "Chess", "Research", "(game Chess)").unwrap();
        repository_of_prototype.insert(&prototype).await.unwrap();

        let found_prototype = handle_get(&repository_of_prototype, &prototype.id().to_string())
            .await
            .unwrap();

        assert_eq!(found_prototype.id, prototype.id().to_string());
        assert_eq!(found_prototype.ludeme, "(game Chess)");

        handle_delete(&repository_of_prototype, &prototype.id().to_string())
            .await
            .unwrap();

        let repeated_delete = handle_delete(&repository_of_prototype, &prototype.id().to_string())
            .await
            .unwrap_err();

        assert_eq!(
            repeated_delete.code,
            COMMAND_ERROR_CODES_OF_PROTOTYPE.prototype_not_found
        );
    }

    #[tokio::test]
    async fn update_handler_changes_details_without_changing_project_or_ludeme() {
        let repository_of_project = FakeRepositoryOfProject::new();
        let repository_of_prototype = FakeRepositoryOfPrototype::new();
        let project = Project::create("Chess Research", "").unwrap();
        repository_of_project.insert(&project).await.unwrap();

        let ludeme_source = "(game Chess)";
        let prototype =
            Prototype::create(*project.id(), "Chess", "Old description", ludeme_source).unwrap();
        repository_of_prototype.insert(&prototype).await.unwrap();

        let updated_prototype = handle_update(
            &repository_of_prototype,
            UpdateRequestOfPrototype {
                id: prototype.id().to_string(),
                name: "Chess Variant".to_owned(),
                description: "New description".to_owned(),
            },
        )
        .await
        .unwrap();

        assert_eq!(updated_prototype.id, prototype.id().to_string());
        assert_eq!(updated_prototype.id_of_project, project.id().to_string());
        assert_eq!(updated_prototype.name, "Chess Variant");
        assert_eq!(updated_prototype.description, "New description");
        assert_eq!(updated_prototype.ludeme, ludeme_source);
    }
}
