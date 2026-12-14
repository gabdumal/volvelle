//! Bounded supervision of reusable Ludii JVM shards and their logical Trial slots.
//!
//! Process permits account for JVM memory/lifecycle. Global and per-process slot permits
//! account for Trial concurrency. An isolated lease occupies an otherwise-idle process
//! exclusively; a shared lease may overlap only with other requests classified as safe by
//! the Rust coordinator and independently validated by the Kotlin adapter.

use std::{
    collections::{HashMap, HashSet},
    sync::{
        Arc, Mutex,
        atomic::{AtomicBool, Ordering},
    },
};

use tokio::sync::{Notify, OwnedSemaphorePermit, Semaphore};

use crate::{
    integrations::ludii_simulation::WorkerOfLudiiTrialExecution,
    shared::domain::ids::IdOfWorkerInstance,
};

type Worker = Arc<dyn WorkerOfLudiiTrialExecution>;
pub type FactoryOfLudiiTrialWorker =
    dyn Fn() -> Result<Arc<dyn WorkerOfLudiiTrialExecution>, String> + Send + Sync;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ModeOfLudiiTrialSlot {
    /// The Simulation's configuration passed the adapter-side concurrent-workload gate.
    Shared,
    /// The Trial must be the only active request in its JVM process.
    Isolated,
}

#[derive(Clone)]
pub struct PoolOfLudiiSimulationWorkers {
    inner: Arc<InnerOfWorkerPool>,
}

struct InnerOfWorkerPool {
    factory: Arc<FactoryOfLudiiTrialWorker>,
    process_permits: Arc<Semaphore>,
    execution_slot_permits: Arc<Semaphore>,
    state: Mutex<StateOfWorkerPool>,
    notification_of_capacity: Notify,
    process_capacity: usize,
    slots_per_process: usize,
    execution_slot_capacity: usize,
}

#[derive(Default)]
struct StateOfWorkerPool {
    workers: HashMap<String, Arc<EntryOfWorker>>,
    is_shutting_down: bool,
}

struct EntryOfWorker {
    id: String,
    worker: Worker,
    execution_slots: Arc<Semaphore>,
    slot_indices_in_use: Mutex<HashSet<u32>>,
    is_exclusive: AtomicBool,
    is_shutdown: AtomicBool,
    /// Retained for the full process-state lifetime, including outstanding Trial leases.
    _process_permit: OwnedSemaphorePermit,
}

/// A logical Trial-slot lease. The process remains registered after this lease is dropped;
/// only the per-process and global execution-slot permits are returned.
pub struct LeaseOfLudiiSimulationWorker {
    pool: Arc<InnerOfWorkerPool>,
    entry: Arc<EntryOfWorker>,
    execution_slot_permit: Option<OwnedSemaphorePermit>,
    global_execution_slot_permit: Option<OwnedSemaphorePermit>,
    mode: ModeOfLudiiTrialSlot,
    slot_index: u32,
}

impl PoolOfLudiiSimulationWorkers {
    /// Compatibility constructor for a process-per-Trial pool (one logical slot per JVM).
    pub fn new(factory: Arc<FactoryOfLudiiTrialWorker>, process_capacity: usize) -> Self {
        Self::new_with_topology(factory, process_capacity, 1, process_capacity)
    }

    /// Creates a process-sharded pool. Process count controls JVM lifecycle/memory admission;
    /// execution-slot capacity controls global Trial concurrency and may be smaller than the
    /// theoretical `process_capacity * slots_per_process` product.
    pub fn new_with_topology(
        factory: Arc<FactoryOfLudiiTrialWorker>,
        process_capacity: usize,
        slots_per_process: usize,
        execution_slot_capacity: usize,
    ) -> Self {
        assert!(
            slots_per_process > 0,
            "each JVM shard must expose at least one slot"
        );
        assert!(
            execution_slot_capacity <= process_capacity.saturating_mul(slots_per_process),
            "global execution-slot capacity cannot exceed the configured shard capacity"
        );
        Self {
            inner: Arc::new(InnerOfWorkerPool {
                factory,
                process_permits: Arc::new(Semaphore::new(process_capacity)),
                execution_slot_permits: Arc::new(Semaphore::new(execution_slot_capacity)),
                state: Mutex::new(StateOfWorkerPool::default()),
                notification_of_capacity: Notify::new(),
                process_capacity,
                slots_per_process,
                execution_slot_capacity,
            }),
        }
    }

    /// Acquires a logical Trial slot, waiting until a healthy shard has capacity.
    pub async fn acquire(
        &self,
        mode: ModeOfLudiiTrialSlot,
    ) -> Result<LeaseOfLudiiSimulationWorker, String> {
        self.acquire_inner(mode, true)
            .await?
            .ok_or_else(|| "The Ludii worker pool did not return an execution slot.".to_owned())
    }

    /// Attempts to acquire a logical Trial slot without waiting for a process shard.
    /// The coordinator uses this while it has completed requests to persist: waiting here
    /// while holding a process-capacity waiter could otherwise prevent those completions
    /// from being processed and their leases from being released.
    pub async fn try_acquire(
        &self,
        mode: ModeOfLudiiTrialSlot,
    ) -> Result<Option<LeaseOfLudiiSimulationWorker>, String> {
        self.acquire_inner(mode, false).await
    }

    async fn acquire_inner(
        &self,
        mode: ModeOfLudiiTrialSlot,
        wait_for_capacity: bool,
    ) -> Result<Option<LeaseOfLudiiSimulationWorker>, String> {
        if self.inner.execution_slot_capacity == 0 || self.inner.process_capacity == 0 {
            return Err(
                "The Ludii simulation worker pool has no admitted execution slots.".to_owned(),
            );
        }

        let global_permit = if wait_for_capacity {
            Arc::clone(&self.inner.execution_slot_permits)
                .acquire_owned()
                .await
                .map_err(|_| "The Ludii simulation worker pool is shutting down.".to_owned())?
        } else {
            match Arc::clone(&self.inner.execution_slot_permits).try_acquire_owned() {
                Ok(permit) => permit,
                Err(_) => {
                    let state =
                        self.inner.state.lock().map_err(|_| {
                            "The Ludii worker-pool state lock was poisoned.".to_owned()
                        })?;
                    return if state.is_shutting_down {
                        Err("The Ludii simulation worker pool is shutting down.".to_owned())
                    } else {
                        Ok(None)
                    };
                }
            }
        };

        loop {
            // Register before inspecting state to avoid losing a release/shutdown notification.
            let notification = self.inner.notification_of_capacity.notified();
            tokio::pin!(notification);
            notification.as_mut().enable();

            let (selected, retired_workers, is_shutting_down) = {
                let mut state = self
                    .inner
                    .state
                    .lock()
                    .map_err(|_| "The Ludii worker-pool state lock was poisoned.".to_owned())?;

                if state.is_shutting_down {
                    (None, Vec::new(), true)
                } else {
                    let dead_worker_ids = state
                        .workers
                        .iter()
                        .filter(|(_, entry)| !entry.worker.is_alive())
                        .map(|(id, _)| id.clone())
                        .collect::<Vec<_>>();
                    let retired_workers = dead_worker_ids
                        .into_iter()
                        .filter_map(|id| state.workers.remove(&id))
                        .collect::<Vec<_>>();

                    let mut selected = None;
                    for entry in state.workers.values() {
                        if let Some((slot_permit, slot_index)) =
                            try_acquire_slot(entry, mode, self.inner.slots_per_process)
                        {
                            selected = Some((Arc::clone(entry), slot_permit, slot_index));
                            break;
                        }
                    }

                    (selected, retired_workers, false)
                }
            };

            let did_retire_workers = !retired_workers.is_empty();
            for entry in &retired_workers {
                shutdown_worker(entry);
                tracing::warn!(worker_id = %entry.id, "Retired an exited Ludii JVM shard");
            }
            drop(retired_workers);
            if did_retire_workers {
                // Dropping the final entry reference returns its process-admission permit.
                self.inner.notification_of_capacity.notify_waiters();
            }

            if is_shutting_down {
                return Err("The Ludii simulation worker pool is shutting down.".to_owned());
            }

            if let Some((entry, execution_slot_permit, slot_index)) = selected {
                return Ok(Some(LeaseOfLudiiSimulationWorker {
                    pool: Arc::clone(&self.inner),
                    entry,
                    execution_slot_permit: Some(execution_slot_permit),
                    global_execution_slot_permit: Some(global_permit),
                    mode,
                    slot_index,
                }));
            }

            let process_permit = self.inner.process_permits.clone().try_acquire_owned().ok();
            if let Some(process_permit) = process_permit {
                let factory = Arc::clone(&self.inner.factory);
                let result = tokio::task::spawn_blocking(move || factory()).await;
                let worker = match result {
                    Ok(Ok(worker)) => worker,
                    Ok(Err(error)) => {
                        drop(process_permit);
                        self.inner.notification_of_capacity.notify_waiters();
                        return Err(error);
                    }
                    Err(error) => {
                        drop(process_permit);
                        self.inner.notification_of_capacity.notify_waiters();
                        return Err(format!("The Ludii worker startup task failed: {error}"));
                    }
                };

                if let Err(error) = check_worker_liveness(&worker) {
                    worker.shutdown();
                    drop(process_permit);
                    self.inner.notification_of_capacity.notify_waiters();
                    return Err(format!(
                        "The newly started Ludii worker is not alive: {error}"
                    ));
                }

                let execution_slots = Arc::new(Semaphore::new(self.inner.slots_per_process));
                let execution_slot_permit = execution_slots
                    .clone()
                    .try_acquire_owned()
                    .expect("a newly created JVM shard has an available execution slot");
                let mut entry = EntryOfWorker {
                    id: String::new(),
                    worker,
                    execution_slots,
                    slot_indices_in_use: Mutex::new(HashSet::from([0])),
                    is_exclusive: AtomicBool::new(mode == ModeOfLudiiTrialSlot::Isolated),
                    is_shutdown: AtomicBool::new(false),
                    _process_permit: process_permit,
                };

                let mut state = match self.inner.state.lock() {
                    Ok(state) => state,
                    Err(_) => {
                        entry.worker.shutdown();
                        self.inner.notification_of_capacity.notify_waiters();
                        return Err("The Ludii worker-pool state lock was poisoned.".to_owned());
                    }
                };
                if state.is_shutting_down {
                    drop(state);
                    entry.worker.shutdown();
                    self.inner.notification_of_capacity.notify_waiters();
                    return Err("The Ludii simulation worker pool is shutting down.".to_owned());
                }

                entry.id = IdOfWorkerInstance::new_v4().to_string();
                let entry = Arc::new(entry);
                let id = entry.id.clone();
                state.workers.insert(id.clone(), Arc::clone(&entry));
                drop(state);
                tracing::info!(
                    worker_id = %id,
                    process_capacity = self.inner.process_capacity,
                    slots_per_process = self.inner.slots_per_process,
                    execution_slot_capacity = self.inner.execution_slot_capacity,
                    "Started a Ludii JVM shard"
                );
                self.inner.notification_of_capacity.notify_waiters();

                return Ok(Some(LeaseOfLudiiSimulationWorker {
                    pool: Arc::clone(&self.inner),
                    entry,
                    execution_slot_permit: Some(execution_slot_permit),
                    global_execution_slot_permit: Some(global_permit),
                    mode,
                    slot_index: 0,
                }));
            }

            if !wait_for_capacity {
                drop(global_permit);
                return Ok(None);
            }

            notification.await;
        }
    }

    /// Terminates every process, including shards currently held by logical Trial leases.
    /// After shutdown, new acquisitions fail and returned leases are discarded.
    pub fn shutdown_all(&self) {
        self.inner.execution_slot_permits.close();
        self.inner.process_permits.close();
        let workers = {
            let Ok(mut state) = self.inner.state.lock() else {
                self.inner.notification_of_capacity.notify_waiters();
                return;
            };
            state.is_shutting_down = true;
            state
                .workers
                .drain()
                .map(|(_, entry)| entry)
                .collect::<Vec<_>>()
        };
        for entry in &workers {
            shutdown_worker(entry);
        }
        drop(workers);
        self.inner.notification_of_capacity.notify_waiters();
        tracing::info!("Shut down all registered Ludii JVM shards");
    }

    /// Maximum number of concurrent Trial leases admitted by the application scheduler.
    pub fn capacity(&self) -> usize {
        self.inner.execution_slot_capacity
    }

    pub fn process_capacity(&self) -> usize {
        self.inner.process_capacity
    }

    pub fn slots_per_process(&self) -> usize {
        self.inner.slots_per_process
    }

    pub fn count_of_processes(&self) -> usize {
        self.inner
            .state
            .lock()
            .map_or(0, |state| state.workers.len())
    }

    /// Counts acquired global execution permits, including startup and acquisitions waiting
    /// for a free shard slot. The scheduler claims a Trial only after acquisition succeeds.
    pub fn count_of_leased_slots(&self) -> usize {
        self.inner
            .execution_slot_capacity
            .saturating_sub(self.inner.execution_slot_permits.available_permits())
    }

    #[cfg(test)]
    fn count_of_workers(&self) -> usize {
        self.count_of_processes()
    }
}

fn try_acquire_slot(
    entry: &Arc<EntryOfWorker>,
    mode: ModeOfLudiiTrialSlot,
    slots_per_process: usize,
) -> Option<(OwnedSemaphorePermit, u32)> {
    if entry.is_exclusive.load(Ordering::Acquire) {
        return None;
    }

    if mode == ModeOfLudiiTrialSlot::Isolated {
        if entry.execution_slots.available_permits() != slots_per_process {
            return None;
        }
        entry.is_exclusive.store(true, Ordering::Release);
    }

    let permit = match Arc::clone(&entry.execution_slots).try_acquire_owned() {
        Ok(permit) => permit,
        Err(_) => {
            if mode == ModeOfLudiiTrialSlot::Isolated {
                entry.is_exclusive.store(false, Ordering::Release);
            }
            return None;
        }
    };
    let mut slot_indices_in_use = match entry.slot_indices_in_use.lock() {
        Ok(slot_indices) => slot_indices,
        Err(_) => {
            drop(permit);
            if mode == ModeOfLudiiTrialSlot::Isolated {
                entry.is_exclusive.store(false, Ordering::Release);
            }
            return None;
        }
    };
    let slot_index = (0..slots_per_process)
        .filter_map(|index| u32::try_from(index).ok())
        .find(|index| !slot_indices_in_use.contains(index));
    let Some(slot_index) = slot_index else {
        drop(permit);
        if mode == ModeOfLudiiTrialSlot::Isolated {
            entry.is_exclusive.store(false, Ordering::Release);
        }
        return None;
    };
    slot_indices_in_use.insert(slot_index);
    Some((permit, slot_index))
}

fn check_worker_liveness(worker: &Worker) -> Result<(), String> {
    if worker.is_alive() {
        Ok(())
    } else {
        Err("The worker process has exited or its event stream has closed.".to_owned())
    }
}

fn shutdown_worker(entry: &EntryOfWorker) {
    if !entry.is_shutdown.swap(true, Ordering::AcqRel) {
        entry.worker.shutdown();
    }
}

impl LeaseOfLudiiSimulationWorker {
    pub fn id(&self) -> &str {
        &self.entry.id
    }

    pub fn worker(&self) -> Worker {
        Arc::clone(&self.entry.worker)
    }

    pub fn slot_index(&self) -> u32 {
        self.slot_index
    }

    /// Retires the entire JVM shard after a transport failure. Other Trial leases on the
    /// same shard observe the closed connection and are independently persisted as failed.
    pub fn retire(&mut self) {
        let should_shutdown = if let Ok(mut state) = self.pool.state.lock() {
            state.workers.remove(&self.entry.id);
            true
        } else {
            true
        };
        if should_shutdown {
            shutdown_worker(&self.entry);
        }
        self.pool.notification_of_capacity.notify_waiters();
    }
}

impl Drop for LeaseOfLudiiSimulationWorker {
    fn drop(&mut self) {
        // Serialize exclusivity-state changes with acquisitions. A released isolated slot
        // becomes shareable only after its actual semaphore permit has been returned.
        if let Ok(_state) = self.pool.state.lock() {
            if let Ok(mut slot_indices_in_use) = self.entry.slot_indices_in_use.lock() {
                slot_indices_in_use.remove(&self.slot_index);
            }
            self.execution_slot_permit.take();
            if self.mode == ModeOfLudiiTrialSlot::Isolated {
                self.entry.is_exclusive.store(false, Ordering::Release);
            }
            self.global_execution_slot_permit.take();
        } else {
            if let Ok(mut slot_indices_in_use) = self.entry.slot_indices_in_use.lock() {
                slot_indices_in_use.remove(&self.slot_index);
            }
            self.execution_slot_permit.take();
            self.global_execution_slot_permit.take();
        }
        self.pool.notification_of_capacity.notify_waiters();
    }
}

#[cfg(test)]
mod tests {
    use std::{
        sync::{
            Arc, Mutex,
            atomic::{AtomicBool, AtomicUsize, Ordering},
        },
        time::Duration,
    };

    use super::*;
    use crate::integrations::ludii_simulation::{
        RequestToExecuteLudiiTrial, ResponseOfLudiiTrialExecution, ServiceForLudiiTrialExecution,
    };

    struct WorkerForPoolTest {
        is_alive: AtomicBool,
        count_of_liveness_checks: AtomicUsize,
        count_of_shutdown_calls: AtomicUsize,
    }

    impl WorkerForPoolTest {
        fn new() -> Self {
            Self {
                is_alive: AtomicBool::new(true),
                count_of_liveness_checks: AtomicUsize::new(0),
                count_of_shutdown_calls: AtomicUsize::new(0),
            }
        }
    }

    impl ServiceForLudiiTrialExecution for WorkerForPoolTest {
        fn execute_trial(
            &self,
            _request: &RequestToExecuteLudiiTrial,
        ) -> Result<ResponseOfLudiiTrialExecution, String> {
            Err("trial execution is not used by pool tests".to_owned())
        }
    }

    impl WorkerOfLudiiTrialExecution for WorkerForPoolTest {
        fn is_alive(&self) -> bool {
            self.count_of_liveness_checks.fetch_add(1, Ordering::SeqCst);
            self.is_alive.load(Ordering::SeqCst)
        }

        fn shutdown(&self) {
            self.count_of_shutdown_calls.fetch_add(1, Ordering::SeqCst);
            self.is_alive.store(false, Ordering::SeqCst);
        }
    }

    type WorkersForPoolTest = Arc<Mutex<Vec<Arc<WorkerForPoolTest>>>>;
    type FixtureOfWorkerPool = (
        PoolOfLudiiSimulationWorkers,
        Arc<AtomicUsize>,
        WorkersForPoolTest,
    );

    fn pool_with_factory(capacity: usize) -> FixtureOfWorkerPool {
        pool_with_topology(capacity, 1, capacity)
    }

    fn pool_with_topology(
        process_capacity: usize,
        slots_per_process: usize,
        execution_slot_capacity: usize,
    ) -> FixtureOfWorkerPool {
        let count_of_creations = Arc::new(AtomicUsize::new(0));
        let workers = Arc::new(Mutex::new(Vec::new()));
        let count_for_factory = Arc::clone(&count_of_creations);
        let workers_for_factory = Arc::clone(&workers);
        let factory: Arc<FactoryOfLudiiTrialWorker> = Arc::new(move || {
            count_for_factory.fetch_add(1, Ordering::SeqCst);
            let worker = Arc::new(WorkerForPoolTest::new());
            workers_for_factory
                .lock()
                .unwrap()
                .push(Arc::clone(&worker));
            let worker: Worker = worker;
            Ok(worker)
        });
        (
            PoolOfLudiiSimulationWorkers::new_with_topology(
                factory,
                process_capacity,
                slots_per_process,
                execution_slot_capacity,
            ),
            count_of_creations,
            workers,
        )
    }

    #[tokio::test]
    async fn workers_start_lazily_and_live_workers_are_reused() {
        let (pool, count_of_creations, workers) = pool_with_factory(2);
        assert_eq!(count_of_creations.load(Ordering::SeqCst), 0);

        let first_id;
        {
            let lease = pool.acquire(ModeOfLudiiTrialSlot::Shared).await.unwrap();
            first_id = lease.id().to_owned();
            assert_eq!(pool.count_of_workers(), 1);
        }

        let lease = pool.acquire(ModeOfLudiiTrialSlot::Shared).await.unwrap();
        assert_eq!(lease.id(), first_id);
        assert_eq!(count_of_creations.load(Ordering::SeqCst), 1);
        drop(lease);
        assert!(
            workers.lock().unwrap()[0]
                .count_of_liveness_checks
                .load(Ordering::SeqCst)
                >= 2
        );
        assert_eq!(
            workers.lock().unwrap()[0]
                .count_of_shutdown_calls
                .load(Ordering::SeqCst),
            0
        );
    }

    #[tokio::test]
    async fn a_factory_error_does_not_leak_a_process_or_execution_slot_permit() {
        let count_of_attempts = Arc::new(AtomicUsize::new(0));
        let count_for_factory = Arc::clone(&count_of_attempts);
        let factory: Arc<FactoryOfLudiiTrialWorker> = Arc::new(move || {
            let attempt = count_for_factory.fetch_add(1, Ordering::SeqCst);
            if attempt == 0 {
                return Err("fixture startup failure".to_owned());
            }
            let worker: Worker = Arc::new(WorkerForPoolTest::new());
            Ok(worker)
        });
        let pool = PoolOfLudiiSimulationWorkers::new(factory, 1);

        assert!(pool.acquire(ModeOfLudiiTrialSlot::Shared).await.is_err());
        let replacement = pool.acquire(ModeOfLudiiTrialSlot::Shared).await.unwrap();

        assert_eq!(count_of_attempts.load(Ordering::SeqCst), 2);
        assert_eq!(pool.count_of_workers(), 1);
        drop(replacement);
    }

    #[tokio::test]
    async fn shutdown_during_worker_startup_terminates_the_unregistered_process() {
        let (startup_started_sender, startup_started_receiver) = std::sync::mpsc::channel();
        let (allow_startup_sender, allow_startup_receiver) = std::sync::mpsc::channel();
        let allow_startup_receiver = Mutex::new(allow_startup_receiver);
        let created_workers = Arc::new(Mutex::new(Vec::<Arc<WorkerForPoolTest>>::new()));
        let created_workers_for_factory = Arc::clone(&created_workers);
        let factory: Arc<FactoryOfLudiiTrialWorker> = Arc::new(move || {
            startup_started_sender
                .send(())
                .map_err(|error| error.to_string())?;
            allow_startup_receiver
                .lock()
                .map_err(|error| error.to_string())?
                .recv()
                .map_err(|error| error.to_string())?;
            let worker = Arc::new(WorkerForPoolTest::new());
            created_workers_for_factory
                .lock()
                .unwrap()
                .push(Arc::clone(&worker));
            let worker: Worker = worker;
            Ok(worker)
        });
        let pool = PoolOfLudiiSimulationWorkers::new(factory, 1);
        let pool_for_acquisition = pool.clone();
        let acquisition = tokio::spawn(async move {
            pool_for_acquisition
                .acquire(ModeOfLudiiTrialSlot::Shared)
                .await
        });

        tokio::task::spawn_blocking(move || startup_started_receiver.recv())
            .await
            .unwrap()
            .unwrap();
        pool.shutdown_all();
        allow_startup_sender.send(()).unwrap();

        let result = tokio::time::timeout(Duration::from_secs(2), acquisition)
            .await
            .expect("worker acquisition did not finish after pool shutdown")
            .unwrap();
        assert!(result.is_err());
        let workers = created_workers.lock().unwrap();
        assert_eq!(workers.len(), 1);
        assert_eq!(workers[0].count_of_shutdown_calls.load(Ordering::SeqCst), 1);
    }

    #[tokio::test]
    async fn a_failed_liveness_check_retires_the_process_and_creates_a_replacement() {
        let (pool, count_of_creations, workers) = pool_with_factory(1);
        let first_lease = pool.acquire(ModeOfLudiiTrialSlot::Shared).await.unwrap();
        let first_id = first_lease.id().to_owned();
        drop(first_lease);
        workers.lock().unwrap()[0]
            .is_alive
            .store(false, Ordering::SeqCst);

        let replacement = pool.acquire(ModeOfLudiiTrialSlot::Shared).await.unwrap();
        assert_ne!(replacement.id(), first_id);
        assert_eq!(count_of_creations.load(Ordering::SeqCst), 2);
        assert_eq!(
            workers.lock().unwrap()[0]
                .count_of_shutdown_calls
                .load(Ordering::SeqCst),
            1
        );
    }

    #[tokio::test]
    async fn global_slot_capacity_limits_leases_and_reuses_released_slots() {
        let (pool, count_of_creations, _) = pool_with_factory(1);
        let first = pool.acquire(ModeOfLudiiTrialSlot::Shared).await.unwrap();
        let second_acquisition = tokio::time::timeout(
            Duration::from_millis(50),
            pool.acquire(ModeOfLudiiTrialSlot::Shared),
        )
        .await;
        assert!(second_acquisition.is_err());

        let first_id = first.id().to_owned();
        drop(first);
        let second = pool.acquire(ModeOfLudiiTrialSlot::Shared).await.unwrap();
        assert_eq!(second.id(), first_id);
        assert_eq!(count_of_creations.load(Ordering::SeqCst), 1);
    }

    #[tokio::test]
    async fn shared_leases_use_distinct_slots_in_one_jvm_shard() {
        let (pool, count_of_creations, _) = pool_with_topology(2, 2, 4);
        let first = pool.acquire(ModeOfLudiiTrialSlot::Shared).await.unwrap();
        let second = pool.acquire(ModeOfLudiiTrialSlot::Shared).await.unwrap();

        assert_eq!(first.id(), second.id());
        assert!(Arc::ptr_eq(&first.worker(), &second.worker()));
        assert_eq!(pool.count_of_processes(), 1);
        assert_eq!(pool.count_of_leased_slots(), 2);
        assert_eq!(count_of_creations.load(Ordering::SeqCst), 1);

        let third = pool.acquire(ModeOfLudiiTrialSlot::Shared).await.unwrap();
        assert_ne!(third.id(), first.id());
        assert_eq!(pool.count_of_processes(), 2);
        assert_eq!(pool.capacity(), 4);
    }

    #[tokio::test]
    async fn slot_indices_are_reused_without_colliding_when_leases_finish_out_of_order() {
        let (pool, _, _) = pool_with_topology(1, 2, 2);
        let first = pool.acquire(ModeOfLudiiTrialSlot::Shared).await.unwrap();
        let second = pool.acquire(ModeOfLudiiTrialSlot::Shared).await.unwrap();
        assert_eq!(first.slot_index(), 0);
        assert_eq!(second.slot_index(), 1);

        drop(first);
        let third = pool.acquire(ModeOfLudiiTrialSlot::Shared).await.unwrap();
        assert_eq!(third.slot_index(), 0);

        drop(second);
        let fourth = pool.acquire(ModeOfLudiiTrialSlot::Shared).await.unwrap();
        assert_eq!(fourth.slot_index(), 1);
        assert_eq!(third.id(), fourth.id());
    }

    #[tokio::test]
    async fn isolated_leases_exclude_other_trials_from_the_same_jvm_shard() {
        let (pool, _, _) = pool_with_topology(1, 2, 2);
        let isolated = pool.acquire(ModeOfLudiiTrialSlot::Isolated).await.unwrap();
        let concurrent_acquisition = tokio::time::timeout(
            Duration::from_millis(50),
            pool.acquire(ModeOfLudiiTrialSlot::Shared),
        )
        .await;
        assert!(concurrent_acquisition.is_err());

        drop(isolated);
        let first_shared = pool.acquire(ModeOfLudiiTrialSlot::Shared).await.unwrap();
        let second_shared = pool.acquire(ModeOfLudiiTrialSlot::Shared).await.unwrap();
        assert_eq!(first_shared.id(), second_shared.id());
    }

    #[tokio::test]
    async fn isolated_lease_never_joins_a_partially_occupied_shared_shard() {
        let (pool, count_of_creations, _) = pool_with_topology(1, 2, 2);
        let shared = pool.acquire(ModeOfLudiiTrialSlot::Shared).await.unwrap();
        let shared_worker_id = shared.id().to_owned();

        let isolated_while_shared_is_active = pool
            .try_acquire(ModeOfLudiiTrialSlot::Isolated)
            .await
            .unwrap();
        assert!(isolated_while_shared_is_active.is_none());
        assert_eq!(pool.count_of_processes(), 1);
        assert_eq!(count_of_creations.load(Ordering::SeqCst), 1);

        drop(shared);
        let isolated_after_shared_drains = pool
            .try_acquire(ModeOfLudiiTrialSlot::Isolated)
            .await
            .unwrap()
            .expect("an idle shard should admit an isolated Trial");
        assert_eq!(isolated_after_shared_drains.id(), shared_worker_id);
        assert_eq!(pool.count_of_leased_slots(), 1);
    }

    #[tokio::test]
    async fn isolated_workload_uses_a_separate_shard_when_shared_slots_are_busy() {
        let (pool, count_of_creations, _) = pool_with_topology(2, 2, 4);
        let first_shared = pool.acquire(ModeOfLudiiTrialSlot::Shared).await.unwrap();
        let second_shared = pool.acquire(ModeOfLudiiTrialSlot::Shared).await.unwrap();
        assert_eq!(first_shared.id(), second_shared.id());

        let isolated = pool
            .try_acquire(ModeOfLudiiTrialSlot::Isolated)
            .await
            .unwrap()
            .expect("the second JVM shard should admit an isolated Trial");
        assert_ne!(isolated.id(), first_shared.id());
        assert_eq!(pool.count_of_processes(), 2);
        assert_eq!(count_of_creations.load(Ordering::SeqCst), 2);

        // Both processes are occupied: one by two shared Trials, the other by an
        // exclusive Trial. The coordinator must receive `None`, not wait while holding
        // a global slot that would prevent it from persisting completed work.
        let unavailable = pool
            .try_acquire(ModeOfLudiiTrialSlot::Shared)
            .await
            .unwrap();
        assert!(unavailable.is_none());
        assert_eq!(pool.count_of_leased_slots(), 3);

        let isolated_worker_id = isolated.id().to_owned();
        drop(isolated);
        let replacement_shared = pool
            .try_acquire(ModeOfLudiiTrialSlot::Shared)
            .await
            .unwrap()
            .expect("the released isolated shard should become shareable again");
        assert_eq!(replacement_shared.id(), isolated_worker_id);
        assert_eq!(pool.count_of_leased_slots(), 3);

        drop(replacement_shared);
        drop(first_shared);
        drop(second_shared);
    }

    #[tokio::test]
    async fn failed_process_with_multiple_leases_is_replaced_only_after_all_leases_drop() {
        let (pool, count_of_creations, workers) = pool_with_topology(1, 2, 2);
        let mut first = pool.acquire(ModeOfLudiiTrialSlot::Shared).await.unwrap();
        let second = pool.acquire(ModeOfLudiiTrialSlot::Shared).await.unwrap();
        first.retire();

        assert_eq!(pool.count_of_processes(), 0);
        assert_eq!(count_of_creations.load(Ordering::SeqCst), 1);
        assert!(!second.worker().is_alive());

        drop(first);
        // The second lease still owns the process's admission reservation. With only
        // one process permit, a replacement is not admitted until that lease is gone.
        let replacement_waits = pool
            .try_acquire(ModeOfLudiiTrialSlot::Shared)
            .await
            .unwrap();
        assert!(replacement_waits.is_none());
        drop(second);

        let replacement = pool
            .try_acquire(ModeOfLudiiTrialSlot::Shared)
            .await
            .unwrap()
            .expect("the retired shard's process reservation should be released");
        assert_eq!(count_of_creations.load(Ordering::SeqCst), 2);
        assert_eq!(pool.count_of_processes(), 1);
        assert!(replacement.worker().is_alive());
        assert_eq!(
            workers.lock().unwrap()[0]
                .count_of_shutdown_calls
                .load(Ordering::SeqCst),
            1
        );
    }

    #[tokio::test]
    async fn one_failed_lease_retires_every_logical_slot_of_its_jvm_process() {
        let (pool, count_of_creations, workers) = pool_with_topology(1, 2, 2);
        let mut first = pool.acquire(ModeOfLudiiTrialSlot::Shared).await.unwrap();
        let second = pool.acquire(ModeOfLudiiTrialSlot::Shared).await.unwrap();
        let worker_of_second = second.worker();
        first.retire();
        assert!(!worker_of_second.is_alive());
        assert_eq!(
            workers.lock().unwrap()[0]
                .count_of_shutdown_calls
                .load(Ordering::SeqCst),
            1,
            "retiring one lease must shut down its entire JVM shard exactly once",
        );
        drop(first);
        drop(second);

        let replacement = pool.acquire(ModeOfLudiiTrialSlot::Shared).await.unwrap();
        assert_eq!(count_of_creations.load(Ordering::SeqCst), 2);
        assert_eq!(pool.count_of_processes(), 1);
        assert!(replacement.worker().is_alive());
    }

    #[tokio::test]
    async fn leased_slot_count_reports_global_trial_utilization() {
        let (pool, _, _) = pool_with_topology(2, 2, 3);
        assert_eq!(pool.count_of_leased_slots(), 0);

        let first = pool.acquire(ModeOfLudiiTrialSlot::Shared).await.unwrap();
        assert_eq!(pool.count_of_leased_slots(), 1);
        let second = pool.acquire(ModeOfLudiiTrialSlot::Shared).await.unwrap();
        assert_eq!(pool.count_of_leased_slots(), 2);
        drop(first);
        assert_eq!(pool.count_of_leased_slots(), 1);
        drop(second);
        assert_eq!(pool.count_of_leased_slots(), 0);
    }

    #[tokio::test]
    async fn a_zero_capacity_pool_rejects_acquisition_without_starting_a_worker() {
        let count_of_creations = Arc::new(AtomicUsize::new(0));
        let count_for_factory = Arc::clone(&count_of_creations);
        let factory: Arc<FactoryOfLudiiTrialWorker> = Arc::new(move || {
            count_for_factory.fetch_add(1, Ordering::SeqCst);
            let worker: Worker = Arc::new(WorkerForPoolTest::new());
            Ok(worker)
        });
        let pool = PoolOfLudiiSimulationWorkers::new(factory, 0);

        assert_eq!(pool.capacity(), 0);
        assert!(pool.acquire(ModeOfLudiiTrialSlot::Shared).await.is_err());
        assert_eq!(count_of_creations.load(Ordering::SeqCst), 0);
    }

    #[test]
    fn topology_limits_global_capacity_independently_from_process_capacity() {
        let factory: Arc<FactoryOfLudiiTrialWorker> = Arc::new(|| {
            let worker: Worker = Arc::new(WorkerForPoolTest::new());
            Ok(worker)
        });
        let pool = PoolOfLudiiSimulationWorkers::new_with_topology(factory, 4, 2, 3);

        assert_eq!(pool.process_capacity(), 4);
        assert_eq!(pool.slots_per_process(), 2);
        assert_eq!(pool.capacity(), 3);
    }

    #[tokio::test]
    async fn retiring_a_worker_prevents_reuse_and_the_next_acquisition_replaces_it() {
        let (pool, count_of_creations, workers) = pool_with_factory(1);
        let mut first = pool.acquire(ModeOfLudiiTrialSlot::Shared).await.unwrap();
        first.retire();
        drop(first);

        let replacement = pool.acquire(ModeOfLudiiTrialSlot::Shared).await.unwrap();
        assert_eq!(count_of_creations.load(Ordering::SeqCst), 2);
        assert_eq!(
            workers.lock().unwrap()[0]
                .count_of_shutdown_calls
                .load(Ordering::SeqCst),
            1
        );
        drop(replacement);
    }

    #[tokio::test]
    async fn shutdown_terminates_idle_and_leased_workers_and_rejects_new_acquisitions() {
        let (pool, count_of_creations, workers) = pool_with_topology(2, 2, 4);
        let first = pool.acquire(ModeOfLudiiTrialSlot::Shared).await.unwrap();
        let first_worker = first.worker();
        let second = pool.acquire(ModeOfLudiiTrialSlot::Shared).await.unwrap();
        let second_worker = second.worker();

        assert_eq!(first.id(), second.id());
        assert_eq!(count_of_creations.load(Ordering::SeqCst), 1);
        pool.shutdown_all();
        assert!(!first_worker.is_alive());
        assert!(!second_worker.is_alive());
        assert!(pool.acquire(ModeOfLudiiTrialSlot::Shared).await.is_err());
        let workers = workers.lock().unwrap();
        assert_eq!(workers.len(), 1);
        assert!(
            workers
                .iter()
                .all(|worker| { worker.count_of_shutdown_calls.load(Ordering::SeqCst) == 1 })
        );
    }
}
