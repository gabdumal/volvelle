use futures_executor::block_on;

use crate::features::projects::{
    application::{
        errors::ApplicationErrorOfProject,
        ports::{RepositoryErrorOfProject, RepositoryOfProject, RepositoryOperationOfProject},
        testing::FakeRepositoryOfProject,
        use_cases::{create_project, delete_project, get_project, list_projects, update_project},
    },
    domain::{IdOfProject, Project},
};

fn project(name: &str, description: &str) -> Project {
    Project::create(name, description).expect("test project should be valid")
}

#[test]
fn create_project_persists_and_returns_the_project() {
    let repository = FakeRepositoryOfProject::new();

    let created = block_on(create_project::execute(
        &repository,
        "  Chess Variants  ",
        "Research notes",
    ))
    .expect("project should be created");

    assert_eq!(created.name().as_ref(), "Chess Variants");
    assert_eq!(created.description().as_ref(), "Research notes");
    assert_eq!(
        block_on(repository.find_by_id(created.id())).expect("repository lookup"),
        Some(created)
    );
}

#[test]
fn create_project_rejects_invalid_domain_data_without_persisting() {
    let repository = FakeRepositoryOfProject::new();

    let result = block_on(create_project::execute(&repository, "  ", "description"));

    assert!(matches!(
        result,
        Err(ApplicationErrorOfProject::InvalidProject(_))
    ));
    assert!(
        block_on(list_projects::execute(&repository))
            .expect("list should work")
            .is_empty()
    );
}

#[test]
fn create_project_rejects_a_case_insensitive_duplicate_name() {
    let repository = FakeRepositoryOfProject::new();
    block_on(create_project::execute(
        &repository,
        "Chess Research",
        "first",
    ))
    .expect("first project should be created");

    let result = block_on(create_project::execute(
        &repository,
        "chess research",
        "second",
    ));

    assert_eq!(result, Err(ApplicationErrorOfProject::DuplicateName));
    assert_eq!(
        block_on(list_projects::execute(&repository)).unwrap().len(),
        1
    );
}

#[test]
fn create_project_rejects_canonically_equivalent_unicode_names() {
    let repository = FakeRepositoryOfProject::new();
    block_on(create_project::execute(&repository, "Café", "first"))
        .expect("first project should be created");

    let result = block_on(create_project::execute(
        &repository,
        "Cafe\u{301}",
        "second",
    ));

    assert_eq!(result, Err(ApplicationErrorOfProject::DuplicateName));
}

#[test]
fn create_maps_a_write_time_name_conflict_to_duplicate_name() {
    let repository = FakeRepositoryOfProject::new();
    repository.duplicate_on_next_write(RepositoryOperationOfProject::Insert);

    let result = block_on(create_project::execute(&repository, "Concurrent", ""));

    assert_eq!(result, Err(ApplicationErrorOfProject::DuplicateName));
}

#[test]
fn get_project_returns_an_existing_project() {
    let repository = FakeRepositoryOfProject::new();
    let created = block_on(create_project::execute(&repository, "Chess", ""))
        .expect("project should be created");

    let retrieved = block_on(get_project::execute(&repository, *created.id()))
        .expect("project should be found");

    assert_eq!(retrieved, created);
}

#[test]
fn get_project_returns_not_found_for_a_missing_id() {
    let repository = FakeRepositoryOfProject::new();
    let id = IdOfProject::new_v4();

    assert_eq!(
        block_on(get_project::execute(&repository, id)),
        Err(ApplicationErrorOfProject::NotFound(id))
    );
}

#[test]
fn list_projects_returns_an_empty_collection_when_no_projects_exist() {
    let repository = FakeRepositoryOfProject::new();

    assert!(
        block_on(list_projects::execute(&repository))
            .expect("listing should work")
            .is_empty()
    );
}

#[test]
fn list_projects_returns_all_projects() {
    let repository = FakeRepositoryOfProject::new();
    let alpha = block_on(create_project::execute(&repository, "Alpha", ""))
        .expect("project should be created");
    let beta = block_on(create_project::execute(&repository, "Beta", ""))
        .expect("project should be created");

    let projects = block_on(list_projects::execute(&repository)).expect("listing should work");

    assert_eq!(projects.len(), 2);
    assert_eq!(projects[0], alpha);
    assert_eq!(projects[1], beta);
}

#[test]
fn update_project_changes_details_and_preserves_identity() {
    let repository = FakeRepositoryOfProject::new();
    let created = block_on(create_project::execute(
        &repository,
        "Original",
        "Old description",
    ))
    .expect("project should be created");

    let updated = block_on(update_project::execute(
        &repository,
        *created.id(),
        "Updated",
        "New description",
    ))
    .expect("project should be updated");

    assert_eq!(updated.id(), created.id());
    assert_eq!(updated.name().as_ref(), "Updated");
    assert_eq!(updated.description().as_ref(), "New description");
}

#[test]
fn update_project_allows_keeping_its_own_name() {
    let repository = FakeRepositoryOfProject::new();
    let created = block_on(create_project::execute(&repository, "Chess", "Old"))
        .expect("project should be created");

    let updated = block_on(update_project::execute(
        &repository,
        *created.id(),
        "CHESS",
        "New",
    ))
    .expect("a project may retain its own unique name");

    assert_eq!(updated.description().as_ref(), "New");
}

#[test]
fn update_project_rejects_another_projects_name_without_mutating_either() {
    let repository = FakeRepositoryOfProject::new();
    let first = block_on(create_project::execute(&repository, "Chess", "first"))
        .expect("first project should be created");
    let second = block_on(create_project::execute(&repository, "Go", "second"))
        .expect("second project should be created");

    let result = block_on(update_project::execute(
        &repository,
        *second.id(),
        "CHESS",
        "changed",
    ));

    assert_eq!(result, Err(ApplicationErrorOfProject::DuplicateName));
    assert_eq!(
        block_on(repository.find_by_id(first.id())).unwrap(),
        Some(first)
    );
    assert_eq!(
        block_on(repository.find_by_id(second.id())).unwrap(),
        Some(second)
    );
}

#[test]
fn update_project_rejects_invalid_data_without_partial_mutation() {
    let repository = FakeRepositoryOfProject::new();
    let created = block_on(create_project::execute(
        &repository,
        "Original",
        "Description",
    ))
    .expect("project should be created");

    let result = block_on(update_project::execute(
        &repository,
        *created.id(),
        "  ",
        "Changed description",
    ));

    assert!(matches!(
        result,
        Err(ApplicationErrorOfProject::InvalidProject(_))
    ));
    assert_eq!(
        block_on(repository.find_by_id(created.id())).unwrap(),
        Some(created)
    );
}

#[test]
fn update_maps_a_write_time_name_conflict_to_duplicate_name() {
    let repository = FakeRepositoryOfProject::new();
    let created = block_on(create_project::execute(&repository, "Original", ""))
        .expect("project should be created");
    repository.duplicate_on_next_write(RepositoryOperationOfProject::Update);

    let result = block_on(update_project::execute(
        &repository,
        *created.id(),
        "New name",
        "",
    ));

    assert_eq!(result, Err(ApplicationErrorOfProject::DuplicateName));
    assert_eq!(
        block_on(repository.find_by_id(created.id())).unwrap(),
        Some(created)
    );
}

#[test]
fn update_project_returns_not_found_when_project_does_not_exist() {
    let repository = FakeRepositoryOfProject::new();
    let id = IdOfProject::new_v4();

    assert_eq!(
        block_on(update_project::execute(
            &repository,
            id,
            "Name",
            "Description"
        )),
        Err(ApplicationErrorOfProject::NotFound(id))
    );
}

#[test]
fn delete_project_removes_an_existing_project() {
    let repository = FakeRepositoryOfProject::new();
    let created = block_on(create_project::execute(&repository, "To delete", ""))
        .expect("project should be created");

    block_on(delete_project::execute(&repository, *created.id()))
        .expect("project should be deleted");

    assert_eq!(block_on(repository.find_by_id(created.id())).unwrap(), None);
}

#[test]
fn delete_project_returns_not_found_for_a_missing_project() {
    let repository = FakeRepositoryOfProject::new();
    let id = IdOfProject::new_v4();

    assert_eq!(
        block_on(delete_project::execute(&repository, id)),
        Err(ApplicationErrorOfProject::NotFound(id))
    );
}

#[test]
fn application_propagates_repository_failures() {
    let repository = FakeRepositoryOfProject::new();
    repository.fail_next(RepositoryOperationOfProject::FindAll);

    let result = block_on(list_projects::execute(&repository));

    assert_eq!(
        result,
        Err(ApplicationErrorOfProject::Repository(
            RepositoryErrorOfProject::OperationFailed {
                operation: RepositoryOperationOfProject::FindAll,
                message: "Injected test failure.".to_owned(),
            }
        ))
    );
}

#[test]
fn fake_repository_enforces_name_uniqueness_even_without_application_precheck() {
    let repository = FakeRepositoryOfProject::new();
    let first = project("Chess", "");
    let duplicate = project("chess", "");

    block_on(repository.insert(&first)).expect("first insert should succeed");

    assert_eq!(
        block_on(repository.insert(&duplicate)),
        Err(RepositoryErrorOfProject::DuplicateName)
    );
}
