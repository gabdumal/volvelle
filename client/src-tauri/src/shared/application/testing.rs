use std::{
    collections::HashSet,
    sync::{Mutex, MutexGuard},
};

use super::RepositoryOperation;

#[derive(Default)]
struct StateOfFakeRepositoryControl {
    operations_to_fail: HashSet<RepositoryOperation>,
    writes_with_duplicate_name_conflict: HashSet<RepositoryOperation>,
}

#[derive(Default)]
pub(crate) struct FakeRepositoryControl {
    state: Mutex<StateOfFakeRepositoryControl>,
}

impl FakeRepositoryControl {
    pub(crate) fn fail_next_operation(&self, operation: RepositoryOperation) {
        self.lock_state().operations_to_fail.insert(operation);
    }

    pub(crate) fn duplicate_name_on_next_write(&self, operation: RepositoryOperation) {
        self.lock_state()
            .writes_with_duplicate_name_conflict
            .insert(operation);
    }

    pub(crate) fn take_operation_failure(&self, operation: RepositoryOperation) -> bool {
        self.lock_state().operations_to_fail.remove(&operation)
    }

    pub(crate) fn take_duplicate_name_conflict(&self, operation: RepositoryOperation) -> bool {
        self.lock_state()
            .writes_with_duplicate_name_conflict
            .remove(&operation)
    }

    fn lock_state(&self) -> MutexGuard<'_, StateOfFakeRepositoryControl> {
        self.state
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner())
    }
}
