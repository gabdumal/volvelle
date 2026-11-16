use std::{
    collections::{HashMap, HashSet},
    sync::{Mutex, MutexGuard},
};

use async_trait::async_trait;

use crate::features::projects::{
    application::ports::{
        RepositoryErrorOfProject, RepositoryOfProject, RepositoryOperationOfProject,
    },
    domain::{IdOfProject, NameOfProject, Project},
};

#[derive(Default)]
struct FakeRepositoryStateOfProject {
    projects_by_id: HashMap<IdOfProject, Project>,
    operations_to_fail: HashSet<RepositoryOperationOfProject>,
    writes_with_duplicate_name_conflict: HashSet<RepositoryOperationOfProject>,
}

#[derive(Default)]
pub(crate) struct FakeRepositoryOfProject {
    state: Mutex<FakeRepositoryStateOfProject>,
}

impl FakeRepositoryOfProject {
    pub(crate) fn new() -> Self {
        Self::default()
    }

    pub(crate) fn fail_next_operation(&self, operation: RepositoryOperationOfProject) {
        self.lock_state().operations_to_fail.insert(operation);
    }

    pub(crate) fn duplicate_name_on_next_write(&self, operation: RepositoryOperationOfProject) {
        self.lock_state()
            .writes_with_duplicate_name_conflict
            .insert(operation);
    }

    fn lock_state(&self) -> MutexGuard<'_, FakeRepositoryStateOfProject> {
        self.state
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner())
    }

    fn begin_operation(
        &self,
        operation: RepositoryOperationOfProject,
    ) -> Result<MutexGuard<'_, FakeRepositoryStateOfProject>, RepositoryErrorOfProject> {
        let mut state = self.lock_state();

        if state.operations_to_fail.remove(&operation) {
            return Err(RepositoryErrorOfProject::OperationFailed {
                operation,
                message: "Injected test failure.".to_owned(),
            });
        }

        Ok(state)
    }

    fn take_duplicate_name_conflict(
        state: &mut FakeRepositoryStateOfProject,
        operation: RepositoryOperationOfProject,
    ) -> bool {
        state.writes_with_duplicate_name_conflict.remove(&operation)
    }

    fn contains_canonical_name(
        state: &FakeRepositoryStateOfProject,
        project_name: &NameOfProject,
        excluded_project_id: Option<IdOfProject>,
    ) -> bool {
        let canonical_name_key = project_name.uniqueness_key();

        state.projects_by_id.values().any(|stored_project| {
            Some(*stored_project.id()) != excluded_project_id
                && stored_project.name().uniqueness_key() == canonical_name_key
        })
    }
}

#[async_trait]
impl RepositoryOfProject for FakeRepositoryOfProject {
    async fn insert(&self, project: &Project) -> Result<(), RepositoryErrorOfProject> {
        let mut state = self.begin_operation(RepositoryOperationOfProject::Insert)?;

        if Self::take_duplicate_name_conflict(&mut state, RepositoryOperationOfProject::Insert) {
            return Err(RepositoryErrorOfProject::DuplicateName);
        }

        if state.projects_by_id.contains_key(project.id()) {
            return Err(RepositoryErrorOfProject::DuplicateId);
        }

        if Self::contains_canonical_name(&state, project.name(), None) {
            return Err(RepositoryErrorOfProject::DuplicateName);
        }

        state.projects_by_id.insert(*project.id(), project.clone());
        Ok(())
    }

    async fn find_by_id(
        &self,
        id: &IdOfProject,
    ) -> Result<Option<Project>, RepositoryErrorOfProject> {
        let state = self.begin_operation(RepositoryOperationOfProject::FindById)?;
        Ok(state.projects_by_id.get(id).cloned())
    }

    async fn find_by_name(
        &self,
        name: &NameOfProject,
    ) -> Result<Option<IdOfProject>, RepositoryErrorOfProject> {
        let state = self.begin_operation(RepositoryOperationOfProject::FindByName)?;
        let canonical_name_key = name.uniqueness_key();

        Ok(state
            .projects_by_id
            .values()
            .find(|stored_project| stored_project.name().uniqueness_key() == canonical_name_key)
            .map(|stored_project| *stored_project.id()))
    }

    async fn find_all(&self) -> Result<Vec<Project>, RepositoryErrorOfProject> {
        let state = self.begin_operation(RepositoryOperationOfProject::FindAll)?;
        let mut stored_projects: Vec<_> = state.projects_by_id.values().cloned().collect();
        stored_projects.sort_by_key(|stored_project| stored_project.name().uniqueness_key());
        Ok(stored_projects)
    }

    async fn update(&self, project: &Project) -> Result<bool, RepositoryErrorOfProject> {
        let mut state = self.begin_operation(RepositoryOperationOfProject::Update)?;

        if Self::take_duplicate_name_conflict(&mut state, RepositoryOperationOfProject::Update) {
            return Err(RepositoryErrorOfProject::DuplicateName);
        }

        if !state.projects_by_id.contains_key(project.id()) {
            return Ok(false);
        }

        if Self::contains_canonical_name(&state, project.name(), Some(*project.id())) {
            return Err(RepositoryErrorOfProject::DuplicateName);
        }

        state.projects_by_id.insert(*project.id(), project.clone());
        Ok(true)
    }

    async fn delete(&self, id: &IdOfProject) -> Result<bool, RepositoryErrorOfProject> {
        let mut state = self.begin_operation(RepositoryOperationOfProject::Delete)?;
        Ok(state.projects_by_id.remove(id).is_some())
    }
}


#[cfg(test)]
mod tests {
    use futures_executor::block_on;

    use crate::features::projects::{
        application::ports::{RepositoryErrorOfProject, RepositoryOfProject},
        domain::Project,
    };

    use super::FakeRepositoryOfProject;

    #[test]
    fn rejects_a_duplicate_canonical_name() {
        let repository = FakeRepositoryOfProject::new();
        let original_project = Project::create("Chess", "").expect("valid project");
        let duplicate_project = Project::create("chess", "").expect("valid project");

        block_on(repository.insert(&original_project)).expect("first insert should succeed");

        assert_eq!(
            block_on(repository.insert(&duplicate_project)),
            Err(RepositoryErrorOfProject::DuplicateName)
        );
    }
}
