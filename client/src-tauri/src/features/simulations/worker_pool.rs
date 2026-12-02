//! Bounded, lazy and reusable pool of isolated Ludii JVM worker processes.
//!
//! Each lease represents exclusive use of one process. A worker executes one trial
//! at a time; parallel trial dispatch is owned by the simulation dispatcher.

use std::{
    collections::HashMap,
    env,
    sync::{Arc, Mutex},
    time::Duration,
};

use tokio::sync::{OwnedSemaphorePermit, Semaphore};

use crate::integrations::ludii_simulation::WorkerOfLudiiTrialExecution;

pub const NAME_OF_WORKER_COUNT_ENVIRONMENT_VARIABLE: &str = "VOLVELLE_SIMULATION_WORKER_COUNT";
pub const DEFAULT_COUNT_OF_WORKERS: usize = 2;
pub const MINIMUM_COUNT_OF_WORKERS: usize = 1;
pub const MAXIMUM_COUNT_OF_WORKERS: usize = 8;
const TIMEOUT_OF_WORKER_HEALTH_CHECK: Duration = Duration::from_secs(5);
const TIMEOUT_OF_WORKER_STARTUP_HEALTH_CHECK: Duration = Duration::from_secs(30);

type Worker = Arc<dyn WorkerOfLudiiTrialExecution>;
pub type FactoryOfLudiiTrialWorker =
    dyn Fn() -> Result<Arc<dyn WorkerOfLudiiTrialExecution>, String> + Send + Sync;

#[derive(Clone)]
pub struct PoolOfLudiiSimulationWorkers {
    inner: Arc<InnerOfWorkerPool>,
}

struct InnerOfWorkerPool {
    factory: Arc<FactoryOfLudiiTrialWorker>,
    permits: Arc<Semaphore>,
    state: Mutex<StateOfWorkerPool>,
    capacity: usize,
}

#[derive(Default)]
struct StateOfWorkerPool {
    available: Vec<EntryOfWorker>,
    workers: HashMap<String, Worker>,
    next_worker_number: u64,
    is_shutting_down: bool,
}

struct EntryOfWorker {
    id: String,
    worker: Worker,
}

/// Exclusive access to one worker. Dropping a healthy lease returns its worker to
/// the pool. Retiring a lease shuts down and removes that worker permanently.
pub struct LeaseOfLudiiSimulationWorker {
    pool: Arc<InnerOfWorkerPool>,
    id: String,
    worker: Option<Worker>,
    permit: Option<OwnedSemaphorePermit>,
    is_reusable: bool,
}

impl PoolOfLudiiSimulationWorkers {
    pub fn new(factory: Arc<FactoryOfLudiiTrialWorker>, capacity: usize) -> Self {
        let capacity = capacity.clamp(MINIMUM_COUNT_OF_WORKERS, MAXIMUM_COUNT_OF_WORKERS);
        Self {
            inner: Arc::new(InnerOfWorkerPool {
                factory,
                permits: Arc::new(Semaphore::new(capacity)),
                state: Mutex::new(StateOfWorkerPool::default()),
                capacity,
            }),
        }
    }

    /// Acquires an existing healthy worker or lazily creates a new process.
    /// A worker that fails its health check is retired and replaced before the
    /// lease is returned. The worker factory and health check run off the async
    /// runtime's core threads.
    pub async fn acquire(&self) -> Result<LeaseOfLudiiSimulationWorker, String> {
        let permit = Arc::clone(&self.inner.permits)
            .acquire_owned()
            .await
            .map_err(|_| "The Ludii simulation worker pool is shutting down.".to_owned())?;

        loop {
            let available_worker = {
                let mut state = self
                    .inner
                    .state
                    .lock()
                    .map_err(|_| "The Ludii worker-pool state lock was poisoned.".to_owned())?;
                if state.is_shutting_down {
                    return Err("The Ludii simulation worker pool is shutting down.".to_owned());
                }
                state.available.pop()
            };

            if let Some(entry) = available_worker {
                if let Err(error) =
                    check_worker_health(Arc::clone(&entry.worker), TIMEOUT_OF_WORKER_HEALTH_CHECK)
                        .await
                {
                    tracing::warn!(worker_id = %entry.id, %error, "Retiring an unhealthy Ludii simulation worker");
                    self.remove_and_shutdown_worker(entry);
                    // A dead or unresponsive process must never be handed out again.
                    // Continue with a fresh worker while retaining this pool permit.
                    continue;
                }

                // Shutdown may race with the health check after the worker was
                // removed from the available list. Do not hand out a process that
                // shutdown_all() has already removed and terminated.
                let state = match self.inner.state.lock() {
                    Ok(state) => state,
                    Err(_) => {
                        entry.worker.shutdown();
                        return Err("The Ludii worker-pool state lock was poisoned.".to_owned());
                    }
                };
                if state.is_shutting_down {
                    drop(state);
                    entry.worker.shutdown();
                    return Err("The Ludii simulation worker pool is shutting down.".to_owned());
                }
                if !state.workers.contains_key(&entry.id) {
                    drop(state);
                    entry.worker.shutdown();
                    continue;
                }
                drop(state);

                return Ok(LeaseOfLudiiSimulationWorker {
                    pool: Arc::clone(&self.inner),
                    id: entry.id,
                    worker: Some(entry.worker),
                    permit: Some(permit),
                    is_reusable: true,
                });
            }

            let factory = Arc::clone(&self.inner.factory);
            let worker = tokio::task::spawn_blocking(move || factory())
                .await
                .map_err(|error| format!("The Ludii worker startup task failed: {error}"))??;
            if let Err(error) =
                check_worker_health(Arc::clone(&worker), TIMEOUT_OF_WORKER_STARTUP_HEALTH_CHECK)
                    .await
            {
                worker.shutdown();
                return Err(format!(
                    "The newly started Ludii worker did not pass its health check: {error}"
                ));
            }

            let mut state = self
                .inner
                .state
                .lock()
                .map_err(|_| "The Ludii worker-pool state lock was poisoned.".to_owned())?;
            if state.is_shutting_down {
                drop(state);
                worker.shutdown();
                return Err("The Ludii simulation worker pool is shutting down.".to_owned());
            }

            state.next_worker_number += 1;
            let id = format!("{}-{}", std::process::id(), state.next_worker_number);
            state.workers.insert(id.clone(), Arc::clone(&worker));
            drop(state);
            tracing::info!(worker_id = %id, capacity = self.inner.capacity, "Started a Ludii simulation worker");

            return Ok(LeaseOfLudiiSimulationWorker {
                pool: Arc::clone(&self.inner),
                id,
                worker: Some(worker),
                permit: Some(permit),
                is_reusable: true,
            });
        }
    }

    /// Terminates every process, including workers currently held by leases.
    /// After shutdown, new acquisitions fail and returned leases are discarded.
    pub fn shutdown_all(&self) {
        self.inner.permits.close();
        let workers = {
            let Ok(mut state) = self.inner.state.lock() else {
                return;
            };
            state.is_shutting_down = true;
            state.available.clear();
            state
                .workers
                .drain()
                .map(|(_, worker)| worker)
                .collect::<Vec<_>>()
        };
        for worker in workers {
            worker.shutdown();
        }
        tracing::info!("Shut down all registered Ludii simulation workers");
    }

    pub fn capacity(&self) -> usize {
        self.inner.capacity
    }

    /// Number of pool slots currently reserved by an acquisition or live lease.
    /// A slot remains occupied while a worker is starting, being checked, or leased.
    pub fn count_of_leased_slots(&self) -> usize {
        self.inner
            .capacity
            .saturating_sub(self.inner.permits.available_permits())
    }

    #[cfg(test)]
    fn count_of_workers(&self) -> usize {
        self.inner.state.lock().unwrap().workers.len()
    }

    #[cfg(test)]
    fn count_of_available_workers(&self) -> usize {
        self.inner.state.lock().unwrap().available.len()
    }

    fn remove_and_shutdown_worker(&self, entry: EntryOfWorker) {
        if let Ok(mut state) = self.inner.state.lock() {
            state.workers.remove(&entry.id);
        }
        entry.worker.shutdown();
    }
}

async fn check_worker_health(worker: Worker, timeout: Duration) -> Result<(), String> {
    let health_check = tokio::task::spawn_blocking(move || worker.ping());
    match tokio::time::timeout(timeout, health_check).await {
        Ok(Ok(Ok(()))) => Ok(()),
        Ok(Ok(Err(error))) => Err(error),
        Ok(Err(error)) => Err(format!("The health-check task failed: {error}")),
        Err(_) => Err(format!(
            "The health check timed out after {} seconds.",
            timeout.as_secs()
        )),
    }
}

impl LeaseOfLudiiSimulationWorker {
    pub fn id(&self) -> &str {
        &self.id
    }

    pub fn worker(&self) -> Arc<dyn WorkerOfLudiiTrialExecution> {
        Arc::clone(
            self.worker
                .as_ref()
                .expect("a live worker lease always owns its worker"),
        )
    }

    /// Retires a worker after a transport failure or other evidence that the
    /// process/connection can no longer be trusted.
    pub fn retire(&mut self) {
        self.is_reusable = false;
        if let Some(worker) = self.worker.take() {
            if let Ok(mut state) = self.pool.state.lock() {
                state.workers.remove(&self.id);
                state.available.retain(|entry| entry.id != self.id);
            }
            worker.shutdown();
        }
    }
}

impl Drop for LeaseOfLudiiSimulationWorker {
    fn drop(&mut self) {
        let Some(worker) = self.worker.take() else {
            self.permit.take();
            return;
        };

        let should_shutdown = match self.pool.state.lock() {
            Ok(mut state) => {
                if self.is_reusable
                    && !state.is_shutting_down
                    && state.workers.contains_key(&self.id)
                {
                    state.available.push(EntryOfWorker {
                        id: self.id.clone(),
                        worker: Arc::clone(&worker),
                    });
                    tracing::debug!(worker_id = %self.id, "Returned a healthy Ludii simulation worker to the pool");
                    false
                } else {
                    state.workers.remove(&self.id);
                    true
                }
            }
            Err(_) => true,
        };

        if should_shutdown {
            tracing::debug!(worker_id = %self.id, "Discarding a leased Ludii simulation worker");
            worker.shutdown();
        }
        self.permit.take();
    }
}

pub fn worker_count_from_environment() -> usize {
    match env::var(NAME_OF_WORKER_COUNT_ENVIRONMENT_VARIABLE) {
        Ok(value) => match parse_worker_count(Some(&value)) {
            Ok(count) => count,
            Err(()) => {
                tracing::warn!(
                    variable = NAME_OF_WORKER_COUNT_ENVIRONMENT_VARIABLE,
                    value,
                    default = DEFAULT_COUNT_OF_WORKERS,
                    minimum = MINIMUM_COUNT_OF_WORKERS,
                    maximum = MAXIMUM_COUNT_OF_WORKERS,
                    "Invalid simulation worker count; using the default"
                );
                DEFAULT_COUNT_OF_WORKERS
            }
        },
        Err(env::VarError::NotPresent) => DEFAULT_COUNT_OF_WORKERS,
        Err(error) => {
            tracing::warn!(%error, "Could not read simulation worker count; using the default");
            DEFAULT_COUNT_OF_WORKERS
        }
    }
}

fn parse_worker_count(value: Option<&str>) -> Result<usize, ()> {
    let count = value.ok_or(())?.parse::<usize>().map_err(|_| ())?;
    (MINIMUM_COUNT_OF_WORKERS..=MAXIMUM_COUNT_OF_WORKERS)
        .contains(&count)
        .then_some(count)
        .ok_or(())
}

#[cfg(test)]
mod tests {
    use std::sync::{
        Arc,
        atomic::{AtomicBool, AtomicUsize, Ordering},
    };

    use super::*;
    use crate::integrations::ludii_simulation::{
        RequestToExecuteLudiiTrial, ResponseOfLudiiTrialExecution, ServiceForLudiiTrialExecution,
    };

    struct WorkerForPoolTest {
        is_healthy: AtomicBool,
        count_of_pings: AtomicUsize,
        count_of_shutdown_calls: AtomicUsize,
    }

    impl WorkerForPoolTest {
        fn new() -> Self {
            Self {
                is_healthy: AtomicBool::new(true),
                count_of_pings: AtomicUsize::new(0),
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
        fn ping(&self) -> Result<(), String> {
            self.count_of_pings.fetch_add(1, Ordering::SeqCst);
            self.is_healthy
                .load(Ordering::SeqCst)
                .then_some(())
                .ok_or_else(|| "worker is unhealthy".to_owned())
        }

        fn shutdown(&self) {
            self.count_of_shutdown_calls.fetch_add(1, Ordering::SeqCst);
            self.is_healthy.store(false, Ordering::SeqCst);
        }
    }

    type WorkersForPoolTest = Arc<Mutex<Vec<Arc<WorkerForPoolTest>>>>;
    type FixtureOfWorkerPool = (
        PoolOfLudiiSimulationWorkers,
        Arc<AtomicUsize>,
        WorkersForPoolTest,
    );

    fn pool_with_factory(capacity: usize) -> FixtureOfWorkerPool {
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
            PoolOfLudiiSimulationWorkers::new(factory, capacity),
            count_of_creations,
            workers,
        )
    }

    #[tokio::test]
    async fn workers_start_lazily_and_healthy_workers_are_reused() {
        let (pool, count_of_creations, workers) = pool_with_factory(2);
        assert_eq!(count_of_creations.load(Ordering::SeqCst), 0);

        let first_id;
        {
            let lease = pool.acquire().await.unwrap();
            first_id = lease.id().to_owned();
            assert_eq!(pool.count_of_workers(), 1);
            assert_eq!(pool.count_of_available_workers(), 0);
        }
        assert_eq!(pool.count_of_available_workers(), 1);

        let lease = pool.acquire().await.unwrap();
        assert_eq!(lease.id(), first_id);
        assert_eq!(count_of_creations.load(Ordering::SeqCst), 1);
        drop(lease);
        assert_eq!(
            workers.lock().unwrap()[0]
                .count_of_pings
                .load(Ordering::SeqCst),
            2
        );
        assert_eq!(
            workers.lock().unwrap()[0]
                .count_of_shutdown_calls
                .load(Ordering::SeqCst),
            0
        );
    }

    #[tokio::test]
    async fn a_factory_error_does_not_leak_a_pool_permit() {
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

        assert!(pool.acquire().await.is_err());
        let replacement = pool.acquire().await.unwrap();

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
        let acquisition = tokio::spawn(async move { pool_for_acquisition.acquire().await });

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
    async fn a_failed_health_check_retires_the_process_and_creates_a_replacement() {
        let (pool, count_of_creations, workers) = pool_with_factory(1);
        let first_lease = pool.acquire().await.unwrap();
        let first_id = first_lease.id().to_owned();
        drop(first_lease);
        workers.lock().unwrap()[0]
            .is_healthy
            .store(false, Ordering::SeqCst);

        let replacement = pool.acquire().await.unwrap();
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
    async fn pool_capacity_limits_leases_and_reuses_the_released_worker() {
        let (pool, count_of_creations, _) = pool_with_factory(1);
        let first = pool.acquire().await.unwrap();
        let second_acquisition =
            tokio::time::timeout(Duration::from_millis(50), pool.acquire()).await;
        assert!(second_acquisition.is_err());

        let first_id = first.id().to_owned();
        drop(first);
        let second = pool.acquire().await.unwrap();
        assert_eq!(second.id(), first_id);
        assert_eq!(count_of_creations.load(Ordering::SeqCst), 1);
    }

    #[tokio::test]
    async fn concurrent_leases_use_distinct_workers_and_never_exceed_capacity() {
        let (pool, count_of_creations, _) = pool_with_factory(2);
        let first = pool.acquire().await.unwrap();
        let second = pool.acquire().await.unwrap();
        let first_id = first.id().to_owned();
        let second_id = second.id().to_owned();

        assert_ne!(first_id, second_id);
        assert_eq!(pool.count_of_workers(), 2);
        assert_eq!(count_of_creations.load(Ordering::SeqCst), 2);

        let third_acquisition =
            tokio::time::timeout(Duration::from_millis(50), pool.acquire()).await;
        assert!(third_acquisition.is_err());

        drop(first);
        let third = pool.acquire().await.unwrap();
        assert_eq!(third.id(), first_id);
        assert_eq!(pool.count_of_workers(), 2);
        assert_eq!(count_of_creations.load(Ordering::SeqCst), 2);
    }

    #[tokio::test]
    async fn leased_slot_count_reports_worker_pool_utilization() {
        let (pool, _, _) = pool_with_factory(2);
        assert_eq!(pool.count_of_leased_slots(), 0);

        let first = pool.acquire().await.unwrap();
        assert_eq!(pool.count_of_leased_slots(), 1);

        let second = pool.acquire().await.unwrap();
        assert_eq!(pool.count_of_leased_slots(), 2);

        drop(first);
        assert_eq!(pool.count_of_leased_slots(), 1);

        drop(second);
        assert_eq!(pool.count_of_leased_slots(), 0);
    }

    #[test]
    fn pool_capacity_is_clamped_to_the_supported_range() {
        let factory: Arc<FactoryOfLudiiTrialWorker> = Arc::new(|| {
            let worker: Worker = Arc::new(WorkerForPoolTest::new());
            Ok(worker)
        });

        assert_eq!(
            PoolOfLudiiSimulationWorkers::new(Arc::clone(&factory), 0).capacity(),
            1
        );
        assert_eq!(
            PoolOfLudiiSimulationWorkers::new(factory, usize::MAX).capacity(),
            8
        );
    }

    #[test]
    fn worker_count_configuration_rejects_values_outside_the_supported_range() {
        assert_eq!(parse_worker_count(None), Err(()));
        assert_eq!(parse_worker_count(Some("not-a-number")), Err(()));
        assert_eq!(parse_worker_count(Some("0")), Err(()));
        assert_eq!(parse_worker_count(Some("9")), Err(()));
        assert_eq!(parse_worker_count(Some("1")), Ok(1));
        assert_eq!(parse_worker_count(Some("4")), Ok(4));
        assert_eq!(parse_worker_count(Some("8")), Ok(8));
    }

    #[tokio::test]
    async fn retiring_a_worker_prevents_reuse_and_the_next_acquisition_replaces_it() {
        let (pool, count_of_creations, workers) = pool_with_factory(1);
        let mut first = pool.acquire().await.unwrap();
        first.retire();
        drop(first);

        let replacement = pool.acquire().await.unwrap();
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
        let (pool, count_of_creations, workers) = pool_with_factory(2);
        let first = pool.acquire().await.unwrap();
        let first_worker = first.worker();
        let second = pool.acquire().await.unwrap();
        let second_worker = second.worker();

        assert_ne!(first.id(), second.id());
        assert_eq!(count_of_creations.load(Ordering::SeqCst), 2);
        pool.shutdown_all();
        assert!(first_worker.ping().is_err());
        assert!(second_worker.ping().is_err());
        assert!(pool.acquire().await.is_err());
        let workers = workers.lock().unwrap();
        assert_eq!(workers.len(), 2);
        assert!(
            workers
                .iter()
                .all(|worker| worker.count_of_shutdown_calls.load(Ordering::SeqCst) == 1)
        );
    }
}
