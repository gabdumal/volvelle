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

fn valid_project(name: &str, description: &str) -> Project {
    Project::create(name, description).expect("valid project")
}

#[test]
fn create_project_persists_and_returns_the_project() {
    let repository = FakeRepositoryOfProject::new();

    let created_project = block_on(create_project::execute(
        &repository,
        "  Chess Variants  ",
        "Research notes",
    ))
    .expect("project should be created");

    assert_eq!(created_project.name().as_ref(), "Chess Variants");
    assert_eq!(created_project.description().as_ref(), "Research notes");
    assert_eq!(
        block_on(repository.find_by_id(created_project.id())).expect("project lookup"),
        Some(created_project)
    );
}

#[test]
fn create_project_rejects_invalid_domain_data_without_persisting() {
    let repository = FakeRepositoryOfProject::new();

    let creation_result = block_on(create_project::execute(&repository, "  ", "description"));

    assert!(matches!(
        creation_result,
        Err(ApplicationErrorOfProject::InvalidProject(_))
    ));
    assert!(
        block_on(list_projects::execute(&repository))
            .expect("project listing should work")
            .is_empty()
    );
}

#[test]
fn create_project_rejects_a_case_insensitive_duplicate_name() {
    let repository = FakeRepositoryOfProject::new();
    block_on(create_project::execute(
        &repository,
        "Chess Research",
        "first description",
    ))
    .expect("first project should be created");

    let creation_result = block_on(create_project::execute(
        &repository,
        "chess research",
        "second description",
    ));

    assert_eq!(
        creation_result,
        Err(ApplicationErrorOfProject::DuplicateName)
    );
    assert_eq!(
        block_on(list_projects::execute(&repository))
            .expect("project listing should work")
            .len(),
        1
    );
}

#[test]
fn create_project_rejects_canonically_equivalent_unicode_names() {
    let repository = FakeRepositoryOfProject::new();
    block_on(create_project::execute(
        &repository,
        "Café",
        "first description",
    ))
    .expect("first project should be created");

    let creation_result = block_on(create_project::execute(
        &repository,
        "Cafe\u{301}",
        "second description",
    ));

    assert_eq!(
        creation_result,
        Err(ApplicationErrorOfProject::DuplicateName)
    );
}

#[test]
fn create_maps_a_write_time_name_conflict_to_duplicate_name() {
    let repository = FakeRepositoryOfProject::new();
    repository.duplicate_name_on_next_write(RepositoryOperationOfProject::Insert);

    let creation_result = block_on(create_project::execute(&repository, "Concurrent", ""));

    assert_eq!(
        creation_result,
        Err(ApplicationErrorOfProject::DuplicateName)
    );
}

#[test]
fn get_project_returns_an_existing_project() {
    let repository = FakeRepositoryOfProject::new();
    let created_project = block_on(create_project::execute(&repository, "Chess", ""))
        .expect("project should be created");

    let retrieved_project = block_on(get_project::execute(&repository, *created_project.id()))
        .expect("project should be found");

    assert_eq!(retrieved_project, created_project);
}

#[test]
fn get_project_returns_not_found_for_a_missing_id() {
    let repository = FakeRepositoryOfProject::new();
    let id_of_missing_project = IdOfProject::new_v4();

    assert_eq!(
        block_on(get_project::execute(&repository, id_of_missing_project)),
        Err(ApplicationErrorOfProject::NotFound(id_of_missing_project))
    );
}

#[test]
fn list_projects_returns_an_empty_collection_when_no_projects_exist() {
    let repository = FakeRepositoryOfProject::new();

    assert!(
        block_on(list_projects::execute(&repository))
            .expect("project listing should work")
            .is_empty()
    );
}

#[test]
fn list_projects_returns_all_projects() {
    let repository = FakeRepositoryOfProject::new();
    let alpha_project = block_on(create_project::execute(&repository, "Alpha", ""))
        .expect("Alpha project should be created");
    let beta_project = block_on(create_project::execute(&repository, "Beta", ""))
        .expect("Beta project should be created");

    let stored_projects =
        block_on(list_projects::execute(&repository)).expect("project listing should work");

    assert_eq!(stored_projects.len(), 2);
    assert_eq!(stored_projects[0], alpha_project);
    assert_eq!(stored_projects[1], beta_project);
}

#[test]
fn update_project_changes_details_and_preserves_identity() {
    let repository = FakeRepositoryOfProject::new();
    let original_project = block_on(create_project::execute(
        &repository,
        "Original",
        "Old description",
    ))
    .expect("original project should be created");

    let updated_project = block_on(update_project::execute(
        &repository,
        *original_project.id(),
        "Updated",
        "New description",
    ))
    .expect("project should be updated");

    assert_eq!(updated_project.id(), original_project.id());
    assert_eq!(updated_project.name().as_ref(), "Updated");
    assert_eq!(updated_project.description().as_ref(), "New description");
}

#[test]
fn update_project_allows_keeping_its_own_name() {
    let repository = FakeRepositoryOfProject::new();
    let original_project = block_on(create_project::execute(&repository, "Chess", "Old"))
        .expect("project should be created");

    let updated_project = block_on(update_project::execute(
        &repository,
        *original_project.id(),
        "CHESS",
        "New",
    ))
    .expect("project may retain its own unique name");

    assert_eq!(updated_project.description().as_ref(), "New");
}

#[test]
fn update_project_rejects_another_projects_name_without_mutating_either() {
    let repository = FakeRepositoryOfProject::new();
    let first_project = block_on(create_project::execute(&repository, "Chess", "first"))
        .expect("first project should be created");
    let second_project = block_on(create_project::execute(&repository, "Go", "second"))
        .expect("second project should be created");

    let update_result = block_on(update_project::execute(
        &repository,
        *second_project.id(),
        "CHESS",
        "changed",
    ));

    assert_eq!(update_result, Err(ApplicationErrorOfProject::DuplicateName));
    assert_eq!(
        block_on(repository.find_by_id(first_project.id())).unwrap(),
        Some(first_project)
    );
    assert_eq!(
        block_on(repository.find_by_id(second_project.id())).unwrap(),
        Some(second_project)
    );
}

#[test]
fn update_project_rejects_invalid_data_without_partial_mutation() {
    let repository = FakeRepositoryOfProject::new();
    let original_project = block_on(create_project::execute(
        &repository,
        "Original",
        "Description",
    ))
    .expect("project should be created");

    let update_result = block_on(update_project::execute(
        &repository,
        *original_project.id(),
        "  ",
        "Changed description",
    ));

    assert!(matches!(
        update_result,
        Err(ApplicationErrorOfProject::InvalidProject(_))
    ));
    assert_eq!(
        block_on(repository.find_by_id(original_project.id())).unwrap(),
        Some(original_project)
    );
}

#[test]
fn update_maps_a_write_time_name_conflict_to_duplicate_name() {
    let repository = FakeRepositoryOfProject::new();
    let original_project = block_on(create_project::execute(&repository, "Original", ""))
        .expect("project should be created");
    repository.duplicate_name_on_next_write(RepositoryOperationOfProject::Update);

    let update_result = block_on(update_project::execute(
        &repository,
        *original_project.id(),
        "New name",
        "",
    ));

    assert_eq!(update_result, Err(ApplicationErrorOfProject::DuplicateName));
    assert_eq!(
        block_on(repository.find_by_id(original_project.id())).unwrap(),
        Some(original_project)
    );
}

#[test]
fn update_project_returns_not_found_when_project_does_not_exist() {
    let repository = FakeRepositoryOfProject::new();
    let id_of_missing_project = IdOfProject::new_v4();

    assert_eq!(
        block_on(update_project::execute(
            &repository,
            id_of_missing_project,
            "Name",
            "Description"
        )),
        Err(ApplicationErrorOfProject::NotFound(id_of_missing_project))
    );
}

#[test]
fn delete_project_removes_an_existing_project() {
    let repository = FakeRepositoryOfProject::new();
    let project_to_delete = block_on(create_project::execute(&repository, "To delete", ""))
        .expect("project should be created");

    block_on(delete_project::execute(
        &repository,
        *project_to_delete.id(),
    ))
    .expect("project should be deleted");

    assert_eq!(
        block_on(repository.find_by_id(project_to_delete.id())).unwrap(),
        None
    );
}

#[test]
fn delete_project_returns_not_found_for_a_missing_project() {
    let repository = FakeRepositoryOfProject::new();
    let id_of_missing_project = IdOfProject::new_v4();

    assert_eq!(
        block_on(delete_project::execute(&repository, id_of_missing_project)),
        Err(ApplicationErrorOfProject::NotFound(id_of_missing_project))
    );
}

#[test]
fn application_propagates_repository_failures() {
    let repository = FakeRepositoryOfProject::new();
    repository.fail_next_operation(RepositoryOperationOfProject::FindAll);

    let listing_result = block_on(list_projects::execute(&repository));

    assert_eq!(
        listing_result,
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
    let original_project = valid_project("Chess", "");
    let duplicate_project = valid_project("chess", "");

    block_on(repository.insert(&original_project)).expect("first insert should succeed");

    assert_eq!(
        block_on(repository.insert(&duplicate_project)),
        Err(RepositoryErrorOfProject::DuplicateName)
    );
}
