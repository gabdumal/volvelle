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
struct StateOfFakeRepositoryOfProject {
    projects: HashMap<IdOfProject, Project>,
    failures: HashSet<RepositoryOperationOfProject>,
    duplicate_on_next_write: HashSet<RepositoryOperationOfProject>,
}

/// In-memory Project repository for application-layer tests.
///
/// All checks and mutations are performed while holding one mutex, so its
/// duplicate-name enforcement models an atomic repository write.
#[derive(Default)]
pub(crate) struct FakeRepositoryOfProject {
    state: Mutex<StateOfFakeRepositoryOfProject>,
}

impl FakeRepositoryOfProject {
    pub(crate) fn new() -> Self {
        Self::default()
    }

    /// Causes the next call to the selected operation to return an injected error.
    pub(crate) fn fail_next(&self, operation: RepositoryOperationOfProject) {
        self.lock_state().failures.insert(operation);
    }

    /// Simulates a database uniqueness conflict occurring after the application's
    /// availability lookup (for example, because another writer won the race).
    pub(crate) fn duplicate_on_next_write(&self, operation: RepositoryOperationOfProject) {
        self.lock_state().duplicate_on_next_write.insert(operation);
    }

    fn lock_state(&self) -> MutexGuard<'_, StateOfFakeRepositoryOfProject> {
        self.state
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner())
    }

    fn begin_operation(
        &self,
        operation: RepositoryOperationOfProject,
    ) -> Result<MutexGuard<'_, StateOfFakeRepositoryOfProject>, RepositoryErrorOfProject> {
        let mut state = self.lock_state();

        if state.failures.remove(&operation) {
            return Err(RepositoryErrorOfProject::OperationFailed {
                operation,
                message: "Injected test failure.".to_owned(),
            });
        }

        Ok(state)
    }

    fn take_duplicate_write(
        state: &mut StateOfFakeRepositoryOfProject,
        operation: RepositoryOperationOfProject,
    ) -> bool {
        state.duplicate_on_next_write.remove(&operation)
    }

    fn contains_name(
        state: &StateOfFakeRepositoryOfProject,
        name: &NameOfProject,
        excluding: Option<IdOfProject>,
    ) -> bool {
        let key = name.uniqueness_key();

        state.projects.values().any(|existing| {
            Some(*existing.id()) != excluding && existing.name().uniqueness_key() == key
        })
    }
}

#[async_trait]
impl RepositoryOfProject for FakeRepositoryOfProject {
    async fn insert(&self, project: &Project) -> Result<(), RepositoryErrorOfProject> {
        let mut state = self.begin_operation(RepositoryOperationOfProject::Insert)?;

        if Self::take_duplicate_write(&mut state, RepositoryOperationOfProject::Insert) {
            return Err(RepositoryErrorOfProject::DuplicateName);
        }

        if state.projects.contains_key(project.id()) {
            return Err(RepositoryErrorOfProject::DuplicateId);
        }

        if Self::contains_name(&state, project.name(), None) {
            return Err(RepositoryErrorOfProject::DuplicateName);
        }

        state.projects.insert(*project.id(), project.clone());
        Ok(())
    }

    async fn find_by_id(
        &self,
        id: &IdOfProject,
    ) -> Result<Option<Project>, RepositoryErrorOfProject> {
        let state = self.begin_operation(RepositoryOperationOfProject::FindById)?;
        Ok(state.projects.get(id).cloned())
    }

    async fn find_by_name(
        &self,
        name: &NameOfProject,
    ) -> Result<Option<IdOfProject>, RepositoryErrorOfProject> {
        let state = self.begin_operation(RepositoryOperationOfProject::FindByName)?;
        let key = name.uniqueness_key();

        Ok(state
            .projects
            .values()
            .find(|project| project.name().uniqueness_key() == key)
            .map(|project| *project.id()))
    }

    async fn find_all(&self) -> Result<Vec<Project>, RepositoryErrorOfProject> {
        let state = self.begin_operation(RepositoryOperationOfProject::FindAll)?;
        let mut projects: Vec<_> = state.projects.values().cloned().collect();
        projects.sort_by_key(|project| project.name().uniqueness_key());
        Ok(projects)
    }

    async fn update(&self, project: &Project) -> Result<bool, RepositoryErrorOfProject> {
        let mut state = self.begin_operation(RepositoryOperationOfProject::Update)?;

        if Self::take_duplicate_write(&mut state, RepositoryOperationOfProject::Update) {
            return Err(RepositoryErrorOfProject::DuplicateName);
        }

        if !state.projects.contains_key(project.id()) {
            return Ok(false);
        }

        if Self::contains_name(&state, project.name(), Some(*project.id())) {
            return Err(RepositoryErrorOfProject::DuplicateName);
        }

        state.projects.insert(*project.id(), project.clone());
        Ok(true)
    }

    async fn delete(&self, id: &IdOfProject) -> Result<bool, RepositoryErrorOfProject> {
        let mut state = self.begin_operation(RepositoryOperationOfProject::Delete)?;
        Ok(state.projects.remove(id).is_some())
    }
}
