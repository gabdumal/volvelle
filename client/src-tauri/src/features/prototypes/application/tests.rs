use futures_executor::block_on;

use crate::features::{
    projects::{
        application::{
            ports::RepositoryOperationOfProject, testing::FakeRepositoryOfProject,
            use_cases::create_project,
        },
        domain::IdOfProject,
    },
    prototypes::{
        application::{
            errors::ApplicationErrorOfPrototype,
            ports::{
                RepositoryErrorOfPrototype, RepositoryOfPrototype, RepositoryOperationOfPrototype,
            },
            testing::FakeRepositoryOfPrototype,
            use_cases::{
                create_prototype, delete_prototype, get_prototype, list_prototypes,
                update_prototype,
            },
        },
        domain::{IdOfPrototype, Prototype},
    },
};

fn create_parent_project(repository: &FakeRepositoryOfProject, name: &str) -> IdOfProject {
    *block_on(create_project::execute(repository, name, ""))
        .expect("parent project should be created")
        .id()
}

fn create_stored_prototype(
    project_repository: &FakeRepositoryOfProject,
    prototype_repository: &FakeRepositoryOfPrototype,
    id_of_project: IdOfProject,
    name: &str,
    description: &str,
    ludeme_source: &str,
) -> Prototype {
    block_on(create_prototype::execute(
        project_repository,
        prototype_repository,
        id_of_project,
        name,
        description,
        ludeme_source,
    ))
    .expect("Prototype should be created")
}

#[test]
fn create_prototype_persists_and_returns_its_details_and_source() {
    let project_repository = FakeRepositoryOfProject::new();
    let prototype_repository = FakeRepositoryOfPrototype::new();
    let id_of_project = create_parent_project(&project_repository, "Chess workspace");

    let created_prototype = create_stored_prototype(
        &project_repository,
        &prototype_repository,
        id_of_project,
        "  Chess variants  ",
        "Research notes",
        "  (game Chess)\n",
    );

    assert_eq!(created_prototype.name().as_ref(), "Chess variants");
    assert_eq!(created_prototype.description().as_ref(), "Research notes");
    assert_eq!(created_prototype.ludeme().as_ref(), "  (game Chess)\n");
    assert_eq!(created_prototype.id_of_project(), &id_of_project);
    assert_eq!(
        block_on(prototype_repository.find_by_id(created_prototype.id()))
            .expect("Prototype lookup"),
        Some(created_prototype)
    );
}

#[test]
fn create_prototype_rejects_invalid_domain_data_without_persisting() {
    let project_repository = FakeRepositoryOfProject::new();
    let prototype_repository = FakeRepositoryOfPrototype::new();
    let id_of_project = create_parent_project(&project_repository, "Chess workspace");

    let creation_result = block_on(create_prototype::execute(
        &project_repository,
        &prototype_repository,
        id_of_project,
        "  ",
        "description",
        "source",
    ));

    assert!(matches!(
        creation_result,
        Err(ApplicationErrorOfPrototype::InvalidPrototype(_))
    ));
    assert!(
        block_on(list_prototypes::execute(
            &project_repository,
            &prototype_repository,
            id_of_project,
        ))
        .expect("Prototype listing should work")
        .is_empty()
    );
}

#[test]
fn create_prototype_rejects_a_missing_parent_project() {
    let project_repository = FakeRepositoryOfProject::new();
    let prototype_repository = FakeRepositoryOfPrototype::new();
    let id_of_missing_project = IdOfProject::new_v4();

    assert_eq!(
        block_on(create_prototype::execute(
            &project_repository,
            &prototype_repository,
            id_of_missing_project,
            "Chess",
            "",
            "source",
        )),
        Err(ApplicationErrorOfPrototype::ProjectNotFound(
            id_of_missing_project
        ))
    );
}

#[test]
fn create_prototype_rejects_a_canonically_equivalent_name_in_the_same_project() {
    let project_repository = FakeRepositoryOfProject::new();
    let prototype_repository = FakeRepositoryOfPrototype::new();
    let id_of_project = create_parent_project(&project_repository, "Chess workspace");
    create_stored_prototype(
        &project_repository,
        &prototype_repository,
        id_of_project,
        "Café",
        "first",
        "first source",
    );

    let creation_result = block_on(create_prototype::execute(
        &project_repository,
        &prototype_repository,
        id_of_project,
        "Cafe\u{301}",
        "second",
        "second source",
    ));

    assert_eq!(
        creation_result,
        Err(ApplicationErrorOfPrototype::DuplicateName)
    );
}

#[test]
fn create_prototype_allows_the_same_name_in_different_projects() {
    let project_repository = FakeRepositoryOfProject::new();
    let prototype_repository = FakeRepositoryOfPrototype::new();
    let first_project_id = create_parent_project(&project_repository, "First workspace");
    let second_project_id = create_parent_project(&project_repository, "Second workspace");

    let first_prototype = create_stored_prototype(
        &project_repository,
        &prototype_repository,
        first_project_id,
        "Chess",
        "first",
        "first source",
    );
    let second_prototype = create_stored_prototype(
        &project_repository,
        &prototype_repository,
        second_project_id,
        "Chess",
        "second",
        "second source",
    );

    assert_eq!(first_prototype.name(), second_prototype.name());
    assert_ne!(
        first_prototype.id_of_project(),
        second_prototype.id_of_project()
    );
}

#[test]
fn create_prototype_maps_a_write_time_name_conflict_to_duplicate_name() {
    let project_repository = FakeRepositoryOfProject::new();
    let prototype_repository = FakeRepositoryOfPrototype::new();
    let id_of_project = create_parent_project(&project_repository, "Chess workspace");
    prototype_repository.duplicate_name_on_next_write(RepositoryOperationOfPrototype::Insert);

    let creation_result = block_on(create_prototype::execute(
        &project_repository,
        &prototype_repository,
        id_of_project,
        "Concurrent",
        "",
        "source",
    ));

    assert_eq!(
        creation_result,
        Err(ApplicationErrorOfPrototype::DuplicateName)
    );
}

#[test]
fn get_prototype_returns_an_existing_prototype() {
    let project_repository = FakeRepositoryOfProject::new();
    let prototype_repository = FakeRepositoryOfPrototype::new();
    let id_of_project = create_parent_project(&project_repository, "Chess workspace");
    let created_prototype = create_stored_prototype(
        &project_repository,
        &prototype_repository,
        id_of_project,
        "Chess",
        "",
        "source",
    );

    assert_eq!(
        block_on(get_prototype::execute(
            &prototype_repository,
            *created_prototype.id(),
        )),
        Ok(created_prototype)
    );
}

#[test]
fn get_prototype_returns_not_found_for_a_missing_id() {
    let prototype_repository = FakeRepositoryOfPrototype::new();
    let id_of_missing_prototype = IdOfPrototype::new_v4();

    assert_eq!(
        block_on(get_prototype::execute(
            &prototype_repository,
            id_of_missing_prototype,
        )),
        Err(ApplicationErrorOfPrototype::NotFound(
            id_of_missing_prototype
        ))
    );
}

#[test]
fn list_prototypes_returns_an_empty_collection_for_an_existing_project() {
    let project_repository = FakeRepositoryOfProject::new();
    let prototype_repository = FakeRepositoryOfPrototype::new();
    let id_of_project = create_parent_project(&project_repository, "Chess workspace");

    assert!(
        block_on(list_prototypes::execute(
            &project_repository,
            &prototype_repository,
            id_of_project,
        ))
        .expect("Prototype listing should work")
        .is_empty()
    );
}

#[test]
fn list_prototypes_returns_only_the_selected_projects_prototypes() {
    let project_repository = FakeRepositoryOfProject::new();
    let prototype_repository = FakeRepositoryOfPrototype::new();
    let first_project_id = create_parent_project(&project_repository, "First workspace");
    let second_project_id = create_parent_project(&project_repository, "Second workspace");
    let first_prototype = create_stored_prototype(
        &project_repository,
        &prototype_repository,
        first_project_id,
        "Alpha",
        "",
        "alpha source",
    );
    let second_prototype = create_stored_prototype(
        &project_repository,
        &prototype_repository,
        second_project_id,
        "Beta",
        "",
        "beta source",
    );

    assert_eq!(
        block_on(list_prototypes::execute(
            &project_repository,
            &prototype_repository,
            first_project_id,
        ))
        .expect("First project listing should work"),
        vec![first_prototype]
    );
    assert_eq!(
        block_on(list_prototypes::execute(
            &project_repository,
            &prototype_repository,
            second_project_id,
        ))
        .expect("Second project listing should work"),
        vec![second_prototype]
    );
}

#[test]
fn list_prototypes_returns_project_not_found_for_a_missing_parent() {
    let project_repository = FakeRepositoryOfProject::new();
    let prototype_repository = FakeRepositoryOfPrototype::new();
    let id_of_missing_project = IdOfProject::new_v4();

    assert_eq!(
        block_on(list_prototypes::execute(
            &project_repository,
            &prototype_repository,
            id_of_missing_project,
        )),
        Err(ApplicationErrorOfPrototype::ProjectNotFound(
            id_of_missing_project
        ))
    );
}

#[test]
fn update_prototype_changes_details_and_preserves_identity_parent_and_source() {
    let project_repository = FakeRepositoryOfProject::new();
    let prototype_repository = FakeRepositoryOfPrototype::new();
    let id_of_project = create_parent_project(&project_repository, "Chess workspace");
    let original_prototype = create_stored_prototype(
        &project_repository,
        &prototype_repository,
        id_of_project,
        "Original",
        "Old description",
        "original source",
    );

    let updated_prototype = block_on(update_prototype::execute(
        &prototype_repository,
        *original_prototype.id(),
        "Updated",
        "New description",
    ))
    .expect("Prototype should be updated");

    assert_eq!(updated_prototype.id(), original_prototype.id());
    assert_eq!(updated_prototype.id_of_project(), &id_of_project);
    assert_eq!(updated_prototype.name().as_ref(), "Updated");
    assert_eq!(updated_prototype.description().as_ref(), "New description");
    assert_eq!(updated_prototype.ludeme().as_ref(), "original source");
}

#[test]
fn update_prototype_allows_keeping_its_own_name() {
    let project_repository = FakeRepositoryOfProject::new();
    let prototype_repository = FakeRepositoryOfPrototype::new();
    let id_of_project = create_parent_project(&project_repository, "Chess workspace");
    let original_prototype = create_stored_prototype(
        &project_repository,
        &prototype_repository,
        id_of_project,
        "Chess",
        "Old description",
        "source",
    );

    let updated_prototype = block_on(update_prototype::execute(
        &prototype_repository,
        *original_prototype.id(),
        "CHESS",
        "New description",
    ))
    .expect("Prototype may retain its own unique name");

    assert_eq!(updated_prototype.description().as_ref(), "New description");
}

#[test]
fn update_prototype_rejects_another_prototypes_name_without_mutating_either() {
    let project_repository = FakeRepositoryOfProject::new();
    let prototype_repository = FakeRepositoryOfPrototype::new();
    let id_of_project = create_parent_project(&project_repository, "Chess workspace");
    let first_prototype = create_stored_prototype(
        &project_repository,
        &prototype_repository,
        id_of_project,
        "Chess",
        "first description",
        "first source",
    );
    let second_prototype = create_stored_prototype(
        &project_repository,
        &prototype_repository,
        id_of_project,
        "Go",
        "second description",
        "second source",
    );

    let update_result = block_on(update_prototype::execute(
        &prototype_repository,
        *second_prototype.id(),
        "CHESS",
        "changed description",
    ));

    assert_eq!(
        update_result,
        Err(ApplicationErrorOfPrototype::DuplicateName)
    );
    assert_eq!(
        block_on(prototype_repository.find_by_id(first_prototype.id())).unwrap(),
        Some(first_prototype)
    );
    assert_eq!(
        block_on(prototype_repository.find_by_id(second_prototype.id())).unwrap(),
        Some(second_prototype)
    );
}

#[test]
fn update_prototype_rejects_invalid_data_without_mutating_the_stored_prototype() {
    let project_repository = FakeRepositoryOfProject::new();
    let prototype_repository = FakeRepositoryOfPrototype::new();
    let id_of_project = create_parent_project(&project_repository, "Chess workspace");
    let original_prototype = create_stored_prototype(
        &project_repository,
        &prototype_repository,
        id_of_project,
        "Original",
        "Original description",
        "original source",
    );

    let update_result = block_on(update_prototype::execute(
        &prototype_repository,
        *original_prototype.id(),
        "  ",
        "Changed description",
    ));

    assert!(matches!(
        update_result,
        Err(ApplicationErrorOfPrototype::InvalidPrototype(_))
    ));
    assert_eq!(
        block_on(prototype_repository.find_by_id(original_prototype.id())).unwrap(),
        Some(original_prototype)
    );
}

#[test]
fn update_prototype_maps_a_write_time_name_conflict_to_duplicate_name() {
    let project_repository = FakeRepositoryOfProject::new();
    let prototype_repository = FakeRepositoryOfPrototype::new();
    let id_of_project = create_parent_project(&project_repository, "Chess workspace");
    let original_prototype = create_stored_prototype(
        &project_repository,
        &prototype_repository,
        id_of_project,
        "Original",
        "",
        "source",
    );
    prototype_repository.duplicate_name_on_next_write(RepositoryOperationOfPrototype::Update);

    let update_result = block_on(update_prototype::execute(
        &prototype_repository,
        *original_prototype.id(),
        "Updated",
        "",
    ));

    assert_eq!(
        update_result,
        Err(ApplicationErrorOfPrototype::DuplicateName)
    );
    assert_eq!(
        block_on(prototype_repository.find_by_id(original_prototype.id())).unwrap(),
        Some(original_prototype)
    );
}

#[test]
fn update_prototype_returns_not_found_for_a_missing_id() {
    let prototype_repository = FakeRepositoryOfPrototype::new();
    let id_of_missing_prototype = IdOfPrototype::new_v4();

    assert_eq!(
        block_on(update_prototype::execute(
            &prototype_repository,
            id_of_missing_prototype,
            "Name",
            "Description",
        )),
        Err(ApplicationErrorOfPrototype::NotFound(
            id_of_missing_prototype
        ))
    );
}

#[test]
fn delete_prototype_removes_an_existing_prototype() {
    let project_repository = FakeRepositoryOfProject::new();
    let prototype_repository = FakeRepositoryOfPrototype::new();
    let id_of_project = create_parent_project(&project_repository, "Chess workspace");
    let prototype_to_delete = create_stored_prototype(
        &project_repository,
        &prototype_repository,
        id_of_project,
        "To delete",
        "",
        "source",
    );

    block_on(delete_prototype::execute(
        &prototype_repository,
        *prototype_to_delete.id(),
    ))
    .expect("Prototype should be deleted");

    assert_eq!(
        block_on(prototype_repository.find_by_id(prototype_to_delete.id())).unwrap(),
        None
    );
}

#[test]
fn delete_prototype_returns_not_found_for_a_missing_id() {
    let prototype_repository = FakeRepositoryOfPrototype::new();
    let id_of_missing_prototype = IdOfPrototype::new_v4();

    assert_eq!(
        block_on(delete_prototype::execute(
            &prototype_repository,
            id_of_missing_prototype,
        )),
        Err(ApplicationErrorOfPrototype::NotFound(
            id_of_missing_prototype
        ))
    );
}

#[test]
fn application_propagates_project_repository_failures() {
    let project_repository = FakeRepositoryOfProject::new();
    let prototype_repository = FakeRepositoryOfPrototype::new();
    let id_of_project = IdOfProject::new_v4();
    project_repository.fail_next_operation(RepositoryOperationOfProject::FindById);

    let creation_result = block_on(create_prototype::execute(
        &project_repository,
        &prototype_repository,
        id_of_project,
        "Chess",
        "",
        "source",
    ));

    assert!(matches!(
        creation_result,
        Err(ApplicationErrorOfPrototype::ProjectRepository(_))
    ));
}

#[test]
fn application_propagates_prototype_repository_failures() {
    let prototype_repository = FakeRepositoryOfPrototype::new();
    prototype_repository.fail_next_operation(RepositoryOperationOfPrototype::FindById);
    let id_of_prototype = IdOfPrototype::new_v4();

    assert!(matches!(
        block_on(get_prototype::execute(
            &prototype_repository,
            id_of_prototype
        )),
        Err(ApplicationErrorOfPrototype::Repository(
            RepositoryErrorOfPrototype::OperationFailed {
                operation: RepositoryOperationOfPrototype::FindById,
                ..
            }
        ))
    ));
}
