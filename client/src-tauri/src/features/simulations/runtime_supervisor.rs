//! One lazily-created Ludii runtime and its application-wide trial-slot leases.
//!
//! The Tokio semaphore is the only trial admission allocator in Rust. Every lease
//! references the same worker and therefore the same child-process generation and
//! JSON-RPC peer. The persistent Simulation FIFO remains the outer scheduling gate.

use std::{
    collections::BTreeSet,
    sync::{Arc, Mutex},
};

use tokio::sync::{OnceCell, OwnedSemaphorePermit, Semaphore};

use crate::integrations::ludii_simulation::WorkerOfLudiiTrialExecution;

type Worker = Arc<dyn WorkerOfLudiiTrialExecution>;
pub type FactoryOfLudiiRuntime = dyn Fn() -> Result<Worker, String> + Send + Sync + 'static;

#[derive(Clone)]
pub struct SupervisorOfLudiiRuntime {
    inner: Arc<InnerOfLudiiRuntimeSupervisor>,
}

struct InnerOfLudiiRuntimeSupervisor {
    factory: Arc<FactoryOfLudiiRuntime>,
    worker: OnceCell<Worker>,
    trial_slots: Arc<Semaphore>,
    slot_indices_in_use: Mutex<BTreeSet<u32>>,
    execution_slot_capacity: usize,
}

pub struct LeaseOfLudiiRuntime {
    inner: Arc<InnerOfLudiiRuntimeSupervisor>,
    worker: Worker,
    runtime_instance_id: String,
    slot_index: u32,
    permit: Option<OwnedSemaphorePermit>,
}

impl SupervisorOfLudiiRuntime {
    pub fn new(factory: Arc<FactoryOfLudiiRuntime>, execution_slot_capacity: usize) -> Self {
        // The Kotlin runtime receives this capacity as a signed Int, while Attempt
        // records persist slot indices as u32. Keep the allocator within both contracts.
        let execution_slot_capacity = execution_slot_capacity.min(i32::MAX as usize);
        Self {
            inner: Arc::new(InnerOfLudiiRuntimeSupervisor {
                factory,
                worker: OnceCell::new(),
                trial_slots: Arc::new(Semaphore::new(execution_slot_capacity)),
                slot_indices_in_use: Mutex::new(BTreeSet::new()),
                execution_slot_capacity,
            }),
        }
    }

    /// Acquires a slot without waiting so the coordinator can persist completed results
    /// before it attempts to fill the next available slot.
    pub async fn try_acquire(&self) -> Result<Option<LeaseOfLudiiRuntime>, String> {
        if self.inner.execution_slot_capacity == 0 {
            return Ok(None);
        }

        let permit = match Arc::clone(&self.inner.trial_slots).try_acquire_owned() {
            Ok(permit) => permit,
            Err(tokio::sync::TryAcquireError::NoPermits) => return Ok(None),
            Err(tokio::sync::TryAcquireError::Closed) => {
                return Err("The Ludii runtime is shutting down.".to_owned());
            }
        };

        let worker = match self.worker().await {
            Ok(worker) => worker,
            Err(error) => {
                drop(permit);
                return Err(error);
            }
        };
        let generation =
            match tokio::task::spawn_blocking(move || worker.acquire_generation()).await {
                Ok(Ok(generation)) => generation,
                Ok(Err(error)) => {
                    drop(permit);
                    return Err(error);
                }
                Err(error) => {
                    drop(permit);
                    return Err(format!("Could not initialize the Ludii runtime: {error}"));
                }
            };
        let runtime_instance_id = generation.runtime_instance_id().to_owned();
        let worker = generation.worker();

        let slot_index = {
            let mut slot_indices =
                self.inner.slot_indices_in_use.lock().map_err(|_| {
                    "The Ludii runtime slot allocator lock was poisoned.".to_owned()
                })?;
            let slot_index = (0..self.inner.execution_slot_capacity)
                .find(|index| !slot_indices.contains(&(*index as u32)))
                .ok_or_else(|| {
                    "The Ludii runtime slot semaphore and slot allocator became inconsistent."
                        .to_owned()
                })? as u32;
            slot_indices.insert(slot_index);
            slot_index
        };

        Ok(Some(LeaseOfLudiiRuntime {
            inner: Arc::clone(&self.inner),
            worker,
            runtime_instance_id,
            slot_index,
            permit: Some(permit),
        }))
    }

    async fn worker(&self) -> Result<Worker, String> {
        self.inner
            .worker
            .get_or_try_init(|| {
                let factory = Arc::clone(&self.inner.factory);
                async move {
                    tokio::task::spawn_blocking(move || factory())
                        .await
                        .map_err(|error| {
                            format!("Could not construct the Ludii runtime supervisor: {error}")
                        })?
                }
            })
            .await
            .cloned()
    }

    pub fn execution_slot_capacity(&self) -> usize {
        self.inner.execution_slot_capacity
    }

    pub fn count_of_leased_trial_slots(&self) -> usize {
        self.inner
            .slot_indices_in_use
            .lock()
            .map(|slots| slots.len())
            .unwrap_or(self.inner.execution_slot_capacity)
    }

    /// Called only after the coordinator has drained and persisted every in-flight
    /// attempt. Closing the semaphore prevents new trial leases before final shutdown.
    pub fn shutdown(&self) {
        self.inner.trial_slots.close();
        if let Some(worker) = self.inner.worker.get() {
            worker.shutdown();
        }
    }
}

impl LeaseOfLudiiRuntime {
    pub fn id(&self) -> &str {
        &self.runtime_instance_id
    }

    pub fn slot_index(&self) -> u32 {
        self.slot_index
    }

    pub fn worker(&self) -> Worker {
        Arc::clone(&self.worker)
    }

    /// A transport failure retires the shared generation, not an individual trial slot.
    /// Every concurrent request on the same peer will observe the closed connection.
    pub fn retire(&self) {
        self.worker.retire();
    }
}

impl Drop for LeaseOfLudiiRuntime {
    fn drop(&mut self) {
        if let Ok(mut slot_indices) = self.inner.slot_indices_in_use.lock() {
            if !slot_indices.remove(&self.slot_index) {
                tracing::error!(
                    runtime_instance_id = %self.runtime_instance_id,
                    slot_index = self.slot_index,
                    "A Ludii runtime slot was released more than once"
                );
            }
        } else {
            tracing::error!("Could not lock the Ludii runtime slot allocator during release");
        }
        // Releasing the owned semaphore permit after removing the slot index makes
        // the index available before another acquisition can observe the permit.
        self.permit.take();
    }
}

#[cfg(test)]
mod tests {
    use std::sync::{
        Arc, Mutex,
        atomic::{AtomicUsize, Ordering},
    };

    use crate::integrations::ludii_simulation::{
        GenerationOfLudiiTrialExecution, RequestToExecuteLudiiTrial, ResponseOfLudiiTrialExecution,
        ServiceForLudiiTrialExecution, WorkerOfLudiiTrialExecution,
    };

    use super::{FactoryOfLudiiRuntime, SupervisorOfLudiiRuntime};

    struct WorkerForSupervisorTest {
        count_of_shutdown_calls: AtomicUsize,
        next_generation: AtomicUsize,
    }

    impl WorkerForSupervisorTest {
        fn new() -> Self {
            Self {
                count_of_shutdown_calls: AtomicUsize::new(0),
                next_generation: AtomicUsize::new(0),
            }
        }

        fn runtime_instance_id(&self) -> String {
            format!(
                "runtime-generation-{}",
                self.next_generation.load(Ordering::SeqCst)
            )
        }
    }

    impl ServiceForLudiiTrialExecution for WorkerForSupervisorTest {
        fn execute_trial(
            &self,
            _request: &RequestToExecuteLudiiTrial,
        ) -> Result<ResponseOfLudiiTrialExecution, String> {
            Err("not used in supervisor tests".to_owned())
        }
    }

    impl WorkerOfLudiiTrialExecution for WorkerForSupervisorTest {
        fn acquire_generation(self: Arc<Self>) -> Result<GenerationOfLudiiTrialExecution, String> {
            let runtime_instance_id = self.runtime_instance_id();
            let generation_worker: Arc<dyn WorkerOfLudiiTrialExecution> =
                Arc::new(WorkerForSupervisorGenerationTest {
                    runtime: Arc::clone(&self),
                    runtime_instance_id: runtime_instance_id.clone(),
                });
            Ok(GenerationOfLudiiTrialExecution::new(
                generation_worker,
                runtime_instance_id,
            ))
        }

        fn is_alive(&self) -> bool {
            true
        }

        fn retire(&self) {
            self.next_generation.fetch_add(1, Ordering::SeqCst);
        }

        fn shutdown(&self) {
            self.count_of_shutdown_calls.fetch_add(1, Ordering::SeqCst);
        }
    }

    struct WorkerForSupervisorGenerationTest {
        runtime: Arc<WorkerForSupervisorTest>,
        runtime_instance_id: String,
    }

    impl ServiceForLudiiTrialExecution for WorkerForSupervisorGenerationTest {
        fn execute_trial(
            &self,
            _request: &RequestToExecuteLudiiTrial,
        ) -> Result<ResponseOfLudiiTrialExecution, String> {
            Err(format!("captured {}", self.runtime_instance_id))
        }
    }

    impl WorkerOfLudiiTrialExecution for WorkerForSupervisorGenerationTest {
        fn acquire_generation(self: Arc<Self>) -> Result<GenerationOfLudiiTrialExecution, String> {
            let runtime_instance_id = self.runtime_instance_id.clone();
            let worker: Arc<dyn WorkerOfLudiiTrialExecution> = self;
            Ok(GenerationOfLudiiTrialExecution::new(
                worker,
                runtime_instance_id,
            ))
        }

        fn is_alive(&self) -> bool {
            true
        }

        fn retire(&self) {
            if self.runtime.runtime_instance_id() == self.runtime_instance_id {
                self.runtime.next_generation.fetch_add(1, Ordering::SeqCst);
            }
        }

        fn shutdown(&self) {
            self.runtime.shutdown();
        }
    }

    type WorkersForSupervisorTest = Arc<Mutex<Vec<Arc<WorkerForSupervisorTest>>>>;

    struct FixtureOfSupervisorTest {
        supervisor: SupervisorOfLudiiRuntime,
        count_of_creations: Arc<AtomicUsize>,
        workers: WorkersForSupervisorTest,
    }

    fn supervisor_with_factory(capacity: usize) -> FixtureOfSupervisorTest {
        let count_of_creations = Arc::new(AtomicUsize::new(0));
        let workers = Arc::new(Mutex::new(Vec::new()));
        let count_for_factory = Arc::clone(&count_of_creations);
        let workers_for_factory = Arc::clone(&workers);
        let factory: Arc<FactoryOfLudiiRuntime> = Arc::new(move || {
            count_for_factory.fetch_add(1, Ordering::SeqCst);
            let worker = Arc::new(WorkerForSupervisorTest::new());
            workers_for_factory
                .lock()
                .unwrap()
                .push(Arc::clone(&worker));
            let worker: Arc<dyn WorkerOfLudiiTrialExecution> = worker;
            Ok(worker)
        });
        FixtureOfSupervisorTest {
            supervisor: SupervisorOfLudiiRuntime::new(factory, capacity),
            count_of_creations,
            workers,
        }
    }

    #[tokio::test]
    async fn one_runtime_is_created_lazily_and_shared_by_all_slots() {
        let FixtureOfSupervisorTest {
            supervisor,
            count_of_creations,
            ..
        } = supervisor_with_factory(2);
        assert_eq!(count_of_creations.load(Ordering::SeqCst), 0);

        let first = supervisor.try_acquire().await.unwrap().unwrap();
        let second = supervisor.try_acquire().await.unwrap().unwrap();

        assert_eq!(count_of_creations.load(Ordering::SeqCst), 1);
        assert_eq!(first.id(), second.id());
        assert_ne!(first.slot_index(), second.slot_index());
        assert_eq!(supervisor.count_of_leased_trial_slots(), 2);
        drop((first, second));
        assert_eq!(supervisor.count_of_leased_trial_slots(), 0);
    }

    #[tokio::test]
    async fn generic_slot_allocator_releases_and_reuses_each_lease_exactly_once_at_8_12_and_16() {
        for capacity in [8, 12, 16] {
            let FixtureOfSupervisorTest { supervisor, .. } = supervisor_with_factory(capacity);
            let mut leases = Vec::new();
            for _ in 0..capacity {
                leases.push(
                    supervisor
                        .try_acquire()
                        .await
                        .unwrap()
                        .expect("every configured slot should be available"),
                );
            }

            let mut slot_indices = leases
                .iter()
                .map(|lease| lease.slot_index())
                .collect::<Vec<_>>();
            slot_indices.sort_unstable();
            assert_eq!(slot_indices, (0..capacity as u32).collect::<Vec<_>>());
            assert_eq!(supervisor.count_of_leased_trial_slots(), capacity);
            assert!(supervisor.try_acquire().await.unwrap().is_none());

            let released_lease = leases.remove(capacity / 2);
            let released_slot_index = released_lease.slot_index();
            drop(released_lease);
            assert_eq!(supervisor.count_of_leased_trial_slots(), capacity - 1);

            let reused_lease = supervisor
                .try_acquire()
                .await
                .unwrap()
                .expect("dropping one lease should return exactly one slot");
            assert_eq!(reused_lease.slot_index(), released_slot_index);
            leases.push(reused_lease);
            assert_eq!(supervisor.count_of_leased_trial_slots(), capacity);

            drop(leases);
            assert_eq!(supervisor.count_of_leased_trial_slots(), 0);
            let mut reacquired_leases = Vec::new();
            for _ in 0..capacity {
                reacquired_leases.push(
                    supervisor
                        .try_acquire()
                        .await
                        .unwrap()
                        .expect("every released slot should be reusable"),
                );
            }
            assert_eq!(supervisor.count_of_leased_trial_slots(), capacity);
            drop(reacquired_leases);
            assert_eq!(supervisor.count_of_leased_trial_slots(), 0);
        }
    }

    #[tokio::test]
    async fn a_factory_error_releases_the_slot_and_can_be_retried() {
        let attempts = Arc::new(AtomicUsize::new(0));
        let attempts_for_factory = Arc::clone(&attempts);
        let factory: Arc<FactoryOfLudiiRuntime> = Arc::new(move || {
            if attempts_for_factory.fetch_add(1, Ordering::SeqCst) == 0 {
                return Err("fixture startup failure".to_owned());
            }
            let worker: Arc<dyn WorkerOfLudiiTrialExecution> =
                Arc::new(WorkerForSupervisorTest::new());
            Ok(worker)
        });
        let supervisor = SupervisorOfLudiiRuntime::new(factory, 1);

        assert!(supervisor.try_acquire().await.is_err());
        assert_eq!(supervisor.count_of_leased_trial_slots(), 0);
        assert!(supervisor.try_acquire().await.unwrap().is_some());
        assert_eq!(attempts.load(Ordering::SeqCst), 2);
    }

    #[tokio::test]
    async fn retiring_a_lease_retires_the_shared_runtime_generation() {
        let FixtureOfSupervisorTest {
            supervisor,
            workers,
            ..
        } = supervisor_with_factory(2);
        let first = supervisor.try_acquire().await.unwrap().unwrap();
        let second = supervisor.try_acquire().await.unwrap().unwrap();
        let first_id = first.id().to_owned();

        first.retire();
        let stale_generation = second.worker().acquire_generation().unwrap();
        // A replacement needs a free logical slot; the other lease intentionally remains
        // pinned to the retired generation so this also verifies generation isolation.
        drop(first);
        let replacement = supervisor.try_acquire().await.unwrap().unwrap();

        assert_eq!(stale_generation.runtime_instance_id(), first_id);
        assert_ne!(replacement.id(), first_id);
        assert_eq!(replacement.id(), "runtime-generation-1");
        assert_eq!(workers.lock().unwrap().len(), 1);
        assert_eq!(second.id(), first_id);
    }

    #[tokio::test]
    async fn shutdown_closes_admission_and_retires_one_runtime_with_8_12_or_16_active_leases() {
        for capacity in [8, 12, 16] {
            let FixtureOfSupervisorTest {
                supervisor,
                workers,
                ..
            } = supervisor_with_factory(capacity);
            let mut leases = Vec::new();
            for _ in 0..capacity {
                leases.push(
                    supervisor
                        .try_acquire()
                        .await
                        .unwrap()
                        .expect("all configured trial slots should be admitted"),
                );
            }
            assert_eq!(supervisor.count_of_leased_trial_slots(), capacity);
            assert_eq!(workers.lock().unwrap().len(), 1);

            supervisor.shutdown();
            assert!(supervisor.try_acquire().await.is_err());
            assert_eq!(
                workers.lock().unwrap()[0]
                    .count_of_shutdown_calls
                    .load(Ordering::SeqCst),
                1
            );

            drop(leases);
            assert_eq!(supervisor.count_of_leased_trial_slots(), 0);
            assert_eq!(
                workers.lock().unwrap()[0]
                    .count_of_shutdown_calls
                    .load(Ordering::SeqCst),
                1,
                "dropping outstanding leases must not shut down the shared runtime twice",
            );
        }
    }

    #[tokio::test]
    async fn shutdown_closes_admission_and_shuts_down_the_single_runtime() {
        let FixtureOfSupervisorTest {
            supervisor,
            workers,
            ..
        } = supervisor_with_factory(2);
        let _lease = supervisor.try_acquire().await.unwrap().unwrap();
        supervisor.shutdown();

        assert!(supervisor.try_acquire().await.is_err());
        assert_eq!(
            workers.lock().unwrap()[0]
                .count_of_shutdown_calls
                .load(Ordering::SeqCst),
            1
        );
    }
}
