//! One shared Ludii runtime guarded by a single Tokio Semaphore.
//!
//! The semaphore is the sole trial concurrency limit. Each permit shares the same
//! supervised worker process and is released automatically when the trial task ends.

use std::sync::Arc;

use tokio::sync::{OwnedSemaphorePermit, Semaphore};

use crate::integrations::ludii_simulation::WorkerOfLudiiTrialExecution;

type Worker = Arc<dyn WorkerOfLudiiTrialExecution>;

#[derive(Clone)]
pub struct SupervisorOfLudiiRuntime {
    inner: Arc<InnerOfLudiiRuntimeSupervisor>,
}

struct InnerOfLudiiRuntimeSupervisor {
    worker: Worker,
    trial_slots: Arc<Semaphore>,
    execution_slot_capacity: u32,
}

pub struct LeaseOfLudiiRuntime {
    worker: Worker,
    runtime_instance_id: String,
    _permit: OwnedSemaphorePermit,
}

impl SupervisorOfLudiiRuntime {
    pub fn new(worker: Arc<dyn WorkerOfLudiiTrialExecution>, execution_slot_capacity: u32) -> Self {
        // Keep the application's capacity contract as u32 and convert only at Tokio's
        // usize-based semaphore boundary.
        let semaphore_capacity = usize::try_from(execution_slot_capacity)
            .expect("the configured trial-slot capacity must fit in usize");
        Self {
            inner: Arc::new(InnerOfLudiiRuntimeSupervisor {
                worker,
                trial_slots: Arc::new(Semaphore::new(semaphore_capacity)),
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

        let worker = Arc::clone(&self.inner.worker);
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

        Ok(Some(LeaseOfLudiiRuntime {
            worker,
            runtime_instance_id,
            _permit: permit,
        }))
    }

    pub fn execution_slot_capacity(&self) -> u32 {
        self.inner.execution_slot_capacity
    }

    pub fn count_of_leased_trial_slots(&self) -> u32 {
        let available_permits = u32::try_from(self.inner.trial_slots.available_permits())
            .expect("available trial slots cannot exceed their u32 capacity");
        self.inner
            .execution_slot_capacity
            .saturating_sub(available_permits)
    }

    /// Called only after the coordinator has drained and persisted every in-flight
    /// attempt. Closing the semaphore prevents new trial leases before final shutdown.
    pub fn shutdown(&self) {
        self.inner.trial_slots.close();
        self.inner.worker.shutdown();
    }
}

impl LeaseOfLudiiRuntime {
    pub fn id(&self) -> &str {
        &self.runtime_instance_id
    }

    pub fn worker(&self) -> Arc<dyn WorkerOfLudiiTrialExecution> {
        Arc::clone(&self.worker)
    }

    /// A transport failure retires the shared generation, not an individual trial slot.
    /// Every concurrent request on the same peer will observe the closed connection.
    pub fn retire(&self) {
        self.worker.retire();
    }
}

#[cfg(test)]
mod tests {
    use std::sync::{
        Arc,
        atomic::{AtomicUsize, Ordering},
    };

    use crate::integrations::ludii_simulation::{
        GenerationOfLudiiTrialExecution, RequestToExecuteLudiiTrial, ResponseOfLudiiTrialExecution,
        ServiceForLudiiTrialExecution, WorkerOfLudiiTrialExecution,
    };

    use super::SupervisorOfLudiiRuntime;

    struct WorkerForSupervisorTest {
        count_of_shutdown_calls: AtomicUsize,
        next_generation: AtomicUsize,
        failed_generation_acquisitions_remaining: AtomicUsize,
    }

    impl WorkerForSupervisorTest {
        fn new(failed_generation_acquisitions: usize) -> Self {
            Self {
                count_of_shutdown_calls: AtomicUsize::new(0),
                next_generation: AtomicUsize::new(0),
                failed_generation_acquisitions_remaining: AtomicUsize::new(
                    failed_generation_acquisitions,
                ),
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
            if self
                .failed_generation_acquisitions_remaining
                .try_update(Ordering::SeqCst, Ordering::SeqCst, |remaining| {
                    remaining.checked_sub(1)
                })
                .is_ok()
            {
                return Err("fixture startup failure".to_owned());
            }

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

    fn supervisor_with_worker(
        capacity: u32,
        failed_generation_acquisitions: usize,
    ) -> (SupervisorOfLudiiRuntime, Arc<WorkerForSupervisorTest>) {
        let worker = Arc::new(WorkerForSupervisorTest::new(failed_generation_acquisitions));
        let worker_for_supervisor: Arc<dyn WorkerOfLudiiTrialExecution> = worker.clone();
        (
            SupervisorOfLudiiRuntime::new(worker_for_supervisor, capacity),
            worker,
        )
    }

    #[tokio::test]
    async fn one_provided_worker_is_shared_by_all_slots() {
        let (supervisor, _) = supervisor_with_worker(2, 0);

        let first = supervisor.try_acquire().await.unwrap().unwrap();
        let second = supervisor.try_acquire().await.unwrap().unwrap();

        assert_eq!(first.id(), second.id());
        assert_eq!(supervisor.count_of_leased_trial_slots(), 2);
        drop((first, second));
        assert_eq!(supervisor.count_of_leased_trial_slots(), 0);
    }

    #[tokio::test]
    async fn semaphore_permits_are_released_and_reused_at_supported_capacities() {
        for capacity in [8, 12, 16] {
            let (supervisor, _) = supervisor_with_worker(capacity, 0);
            let mut leases = Vec::new();
            for _ in 0..capacity {
                leases.push(
                    supervisor
                        .try_acquire()
                        .await
                        .unwrap()
                        .expect("slot available"),
                );
            }
            assert_eq!(supervisor.count_of_leased_trial_slots(), capacity);
            assert!(supervisor.try_acquire().await.unwrap().is_none());
            drop(leases.pop());
            assert_eq!(supervisor.count_of_leased_trial_slots(), capacity - 1);
            leases.push(
                supervisor
                    .try_acquire()
                    .await
                    .unwrap()
                    .expect("released permit reused"),
            );
            assert_eq!(supervisor.count_of_leased_trial_slots(), capacity);
            drop(leases);
            assert_eq!(supervisor.count_of_leased_trial_slots(), 0);
        }
    }

    #[tokio::test]
    async fn a_generation_startup_error_releases_the_slot_and_can_be_retried() {
        let (supervisor, worker) = supervisor_with_worker(1, 1);

        assert!(supervisor.try_acquire().await.is_err());
        assert_eq!(supervisor.count_of_leased_trial_slots(), 0);
        assert!(supervisor.try_acquire().await.unwrap().is_some());
        assert_eq!(
            worker
                .failed_generation_acquisitions_remaining
                .load(Ordering::SeqCst),
            0
        );
    }

    #[tokio::test]
    async fn retiring_a_lease_retires_the_shared_runtime_generation() {
        let (supervisor, _) = supervisor_with_worker(2, 0);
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
        assert_eq!(second.id(), first_id);
    }

    #[tokio::test]
    async fn shutdown_closes_admission_and_retires_one_runtime_with_8_12_or_16_active_leases() {
        for capacity in [8, 12, 16] {
            let (supervisor, worker) = supervisor_with_worker(capacity, 0);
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

            supervisor.shutdown();
            assert!(supervisor.try_acquire().await.is_err());
            assert_eq!(worker.count_of_shutdown_calls.load(Ordering::SeqCst), 1);

            drop(leases);
            assert_eq!(supervisor.count_of_leased_trial_slots(), 0);
            assert_eq!(
                worker.count_of_shutdown_calls.load(Ordering::SeqCst),
                1,
                "dropping outstanding leases must not shut down the shared runtime twice",
            );
        }
    }

    #[tokio::test]
    async fn shutdown_closes_admission_and_shuts_down_the_single_runtime() {
        let (supervisor, worker) = supervisor_with_worker(2, 0);
        let _lease = supervisor.try_acquire().await.unwrap().unwrap();
        supervisor.shutdown();

        assert!(supervisor.try_acquire().await.is_err());
        assert_eq!(worker.count_of_shutdown_calls.load(Ordering::SeqCst), 1);
    }
}
