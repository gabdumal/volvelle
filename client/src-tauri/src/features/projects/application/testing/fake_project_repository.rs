use std::{
    collections::{HashMap, HashSet},
    sync::{Mutex, MutexGuard},
};

use async_trait::async_trait;

use crate::features::projects::{
    application::ports::{ProjectRepository, ProjectRepositoryError, ProjectRepositoryOperation},
    domain::{IdOfProject, NameOfProject, Project},
};

#[derive(Default)]
struct FakeRepositoryState {
    projects: HashMap<IdOfProject, Project>,
    failures: HashSet<ProjectRepositoryOperation>,
    duplicate_on_next_write: HashSet<ProjectRepositoryOperation>,
}

/// In-memory Project repository for application-layer tests.
///
/// All checks and mutations are performed while holding one mutex, so its
/// duplicate-name enforcement models an atomic repository write.
#[derive(Default)]
pub(crate) struct FakeProjectRepository {
    state: Mutex<FakeRepositoryState>,
}

impl FakeProjectRepository {
    pub(crate) fn new() -> Self {
        Self::default()
    }

    /// Causes the next call to the selected operation to return an injected error.
    pub(crate) fn fail_next(&self, operation: ProjectRepositoryOperation) {
        self.lock_state().failures.insert(operation);
    }

    /// Simulates a database uniqueness conflict occurring after the application's
    /// availability lookup (for example, because another writer won the race).
    pub(crate) fn duplicate_on_next_write(&self, operation: ProjectRepositoryOperation) {
        self.lock_state().duplicate_on_next_write.insert(operation);
    }

    fn lock_state(&self) -> MutexGuard<'_, FakeRepositoryState> {
        self.state
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner())
    }

    fn begin_operation(
        &self,
        operation: ProjectRepositoryOperation,
    ) -> Result<MutexGuard<'_, FakeRepositoryState>, ProjectRepositoryError> {
        let mut state = self.lock_state();

        if state.failures.remove(&operation) {
            return Err(ProjectRepositoryError::OperationFailed {
                operation,
                message: "injected test failure".to_owned(),
            });
        }

        Ok(state)
    }

    fn take_duplicate_write(
        state: &mut FakeRepositoryState,
        operation: ProjectRepositoryOperation,
    ) -> bool {
        state.duplicate_on_next_write.remove(&operation)
    }

    fn contains_name(
        state: &FakeRepositoryState,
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
impl ProjectRepository for FakeProjectRepository {
    async fn insert(&self, project: &Project) -> Result<(), ProjectRepositoryError> {
        let mut state = self.begin_operation(ProjectRepositoryOperation::Insert)?;

        if Self::take_duplicate_write(&mut state, ProjectRepositoryOperation::Insert) {
            return Err(ProjectRepositoryError::DuplicateName);
        }

        if state.projects.contains_key(project.id()) {
            return Err(ProjectRepositoryError::DuplicateId);
        }

        if Self::contains_name(&state, project.name(), None) {
            return Err(ProjectRepositoryError::DuplicateName);
        }

        state.projects.insert(*project.id(), project.clone());
        Ok(())
    }

    async fn find_by_id(
        &self,
        id: &IdOfProject,
    ) -> Result<Option<Project>, ProjectRepositoryError> {
        let state = self.begin_operation(ProjectRepositoryOperation::FindById)?;
        Ok(state.projects.get(id).cloned())
    }

    async fn find_by_name(
        &self,
        name: &NameOfProject,
    ) -> Result<Option<IdOfProject>, ProjectRepositoryError> {
        let state = self.begin_operation(ProjectRepositoryOperation::FindByName)?;
        let key = name.uniqueness_key();

        Ok(state
            .projects
            .values()
            .find(|project| project.name().uniqueness_key() == key)
            .map(|project| *project.id()))
    }

    async fn find_all(&self) -> Result<Vec<Project>, ProjectRepositoryError> {
        let state = self.begin_operation(ProjectRepositoryOperation::FindAll)?;
        let mut projects: Vec<_> = state.projects.values().cloned().collect();
        projects.sort_by_key(|project| project.name().uniqueness_key());
        Ok(projects)
    }

    async fn update(&self, project: &Project) -> Result<bool, ProjectRepositoryError> {
        let mut state = self.begin_operation(ProjectRepositoryOperation::Update)?;

        if Self::take_duplicate_write(&mut state, ProjectRepositoryOperation::Update) {
            return Err(ProjectRepositoryError::DuplicateName);
        }

        if !state.projects.contains_key(project.id()) {
            return Ok(false);
        }

        if Self::contains_name(&state, project.name(), Some(*project.id())) {
            return Err(ProjectRepositoryError::DuplicateName);
        }

        state.projects.insert(*project.id(), project.clone());
        Ok(true)
    }

    async fn delete(&self, id: &IdOfProject) -> Result<bool, ProjectRepositoryError> {
        let mut state = self.begin_operation(ProjectRepositoryOperation::Delete)?;
        Ok(state.projects.remove(id).is_some())
    }
}
