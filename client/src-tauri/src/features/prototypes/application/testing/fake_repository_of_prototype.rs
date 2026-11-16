use std::{
    collections::HashMap,
    sync::{Mutex, MutexGuard},
};

use async_trait::async_trait;

use crate::{
    features::{
        projects::domain::IdOfProject,
        prototypes::{
            application::ports::{
                RepositoryErrorOfPrototype, RepositoryOfPrototype, RepositoryOperationOfPrototype,
            },
            domain::{IdOfPrototype, NameOfPrototype, Prototype},
        },
    },
    shared::application::testing::FakeRepositoryControl,
};

#[derive(Default)]
struct StateOfFakeRepositoryOfPrototype {
    prototypes_by_id: HashMap<IdOfPrototype, Prototype>,
}

#[derive(Default)]
pub(crate) struct FakeRepositoryOfPrototype {
    state: Mutex<StateOfFakeRepositoryOfPrototype>,
    control: FakeRepositoryControl,
}

impl FakeRepositoryOfPrototype {
    pub(crate) fn new() -> Self {
        Self::default()
    }

    pub(crate) fn fail_next_operation(&self, operation: RepositoryOperationOfPrototype) {
        self.control.fail_next_operation(operation);
    }

    pub(crate) fn duplicate_name_on_next_write(&self, operation: RepositoryOperationOfPrototype) {
        self.control.duplicate_name_on_next_write(operation);
    }

    fn lock_state(&self) -> MutexGuard<'_, StateOfFakeRepositoryOfPrototype> {
        self.state
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner())
    }

    fn begin_operation(
        &self,
        operation: RepositoryOperationOfPrototype,
    ) -> Result<MutexGuard<'_, StateOfFakeRepositoryOfPrototype>, RepositoryErrorOfPrototype> {
        if self.control.take_operation_failure(operation) {
            return Err(RepositoryErrorOfPrototype::OperationFailed {
                operation,
                message: "Injected test failure.".to_owned(),
            });
        }

        Ok(self.lock_state())
    }

    fn contains_name_in_project(
        state: &StateOfFakeRepositoryOfPrototype,
        id_of_project: IdOfProject,
        prototype_name: &NameOfPrototype,
        excluded_id: Option<IdOfPrototype>,
    ) -> bool {
        let canonical_name_key = prototype_name.uniqueness_key();

        state.prototypes_by_id.values().any(|stored_prototype| {
            stored_prototype.id_of_project() == &id_of_project
                && Some(*stored_prototype.id()) != excluded_id
                && stored_prototype.name().uniqueness_key() == canonical_name_key
        })
    }
}

#[async_trait]
impl RepositoryOfPrototype for FakeRepositoryOfPrototype {
    async fn insert(&self, prototype: &Prototype) -> Result<(), RepositoryErrorOfPrototype> {
        let mut state = self.begin_operation(RepositoryOperationOfPrototype::Insert)?;

        if self
            .control
            .take_duplicate_name_conflict(RepositoryOperationOfPrototype::Insert)
        {
            return Err(RepositoryErrorOfPrototype::DuplicateName);
        }

        if state.prototypes_by_id.contains_key(prototype.id()) {
            return Err(RepositoryErrorOfPrototype::DuplicateId);
        }

        if Self::contains_name_in_project(
            &state,
            *prototype.id_of_project(),
            prototype.name(),
            None,
        ) {
            return Err(RepositoryErrorOfPrototype::DuplicateName);
        }

        state
            .prototypes_by_id
            .insert(*prototype.id(), prototype.clone());
        Ok(())
    }

    async fn find_by_id(
        &self,
        id_of_prototype: &IdOfPrototype,
    ) -> Result<Option<Prototype>, RepositoryErrorOfPrototype> {
        let state = self.begin_operation(RepositoryOperationOfPrototype::FindById)?;
        Ok(state.prototypes_by_id.get(id_of_prototype).cloned())
    }

    async fn find_by_name_in_project(
        &self,
        id_of_project: &IdOfProject,
        prototype_name: &NameOfPrototype,
    ) -> Result<Option<IdOfPrototype>, RepositoryErrorOfPrototype> {
        let state = self.begin_operation(RepositoryOperationOfPrototype::FindByNameInParent)?;
        let canonical_name_key = prototype_name.uniqueness_key();

        Ok(state
            .prototypes_by_id
            .values()
            .find(|stored_prototype| {
                stored_prototype.id_of_project() == id_of_project
                    && stored_prototype.name().uniqueness_key() == canonical_name_key
            })
            .map(|stored_prototype| *stored_prototype.id()))
    }

    async fn find_all_in_project(
        &self,
        id_of_project: &IdOfProject,
    ) -> Result<Vec<Prototype>, RepositoryErrorOfPrototype> {
        let state = self.begin_operation(RepositoryOperationOfPrototype::FindAllInParent)?;
        let mut stored_prototypes: Vec<_> = state
            .prototypes_by_id
            .values()
            .filter(|stored_prototype| stored_prototype.id_of_project() == id_of_project)
            .cloned()
            .collect();

        stored_prototypes.sort_by_key(|stored_prototype| stored_prototype.name().uniqueness_key());
        Ok(stored_prototypes)
    }

    async fn update(&self, prototype: &Prototype) -> Result<bool, RepositoryErrorOfPrototype> {
        let mut state = self.begin_operation(RepositoryOperationOfPrototype::Update)?;

        if self
            .control
            .take_duplicate_name_conflict(RepositoryOperationOfPrototype::Update)
        {
            return Err(RepositoryErrorOfPrototype::DuplicateName);
        }

        if !state.prototypes_by_id.contains_key(prototype.id()) {
            return Ok(false);
        }

        if Self::contains_name_in_project(
            &state,
            *prototype.id_of_project(),
            prototype.name(),
            Some(*prototype.id()),
        ) {
            return Err(RepositoryErrorOfPrototype::DuplicateName);
        }

        state
            .prototypes_by_id
            .insert(*prototype.id(), prototype.clone());
        Ok(true)
    }

    async fn delete(
        &self,
        id_of_prototype: &IdOfPrototype,
    ) -> Result<bool, RepositoryErrorOfPrototype> {
        let mut state = self.begin_operation(RepositoryOperationOfPrototype::Delete)?;
        Ok(state.prototypes_by_id.remove(id_of_prototype).is_some())
    }
}

#[cfg(test)]
mod tests {
    use futures_executor::block_on;

    use crate::features::{projects::domain::IdOfProject, prototypes::domain::Prototype};

    use super::FakeRepositoryOfPrototype;
    use crate::features::prototypes::application::ports::{
        RepositoryErrorOfPrototype, RepositoryOfPrototype,
    };

    #[test]
    fn rejects_a_duplicate_canonical_name_in_the_same_project() {
        let repository = FakeRepositoryOfPrototype::new();
        let id_of_project = IdOfProject::new_v4();
        let original_prototype =
            Prototype::create(id_of_project, "Chess", "", "source").expect("valid Prototype");
        let duplicate_prototype =
            Prototype::create(id_of_project, "chess", "", "source").expect("valid Prototype");

        block_on(repository.insert(&original_prototype)).expect("first insert should succeed");

        assert_eq!(
            block_on(repository.insert(&duplicate_prototype)),
            Err(RepositoryErrorOfPrototype::DuplicateName)
        );
    }

    #[test]
    fn allows_the_same_name_in_different_projects() {
        let repository = FakeRepositoryOfPrototype::new();
        let first_prototype = Prototype::create(IdOfProject::new_v4(), "Chess", "", "first source")
            .expect("valid Prototype");
        let second_prototype =
            Prototype::create(IdOfProject::new_v4(), "Chess", "", "second source")
                .expect("valid Prototype");

        block_on(repository.insert(&first_prototype)).expect("first insert should succeed");
        block_on(repository.insert(&second_prototype)).expect("second insert should succeed");

        assert_eq!(
            block_on(repository.find_all_in_project(first_prototype.id_of_project()))
                .expect("first project listing"),
            vec![first_prototype]
        );
        assert_eq!(
            block_on(repository.find_all_in_project(second_prototype.id_of_project()))
                .expect("second project listing"),
            vec![second_prototype]
        );
    }
}
