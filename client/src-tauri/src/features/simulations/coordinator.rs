use std::{
    collections::HashMap,
    sync::{
        Arc,
        atomic::{AtomicBool, Ordering},
    },
    time::Duration,
};

use sqlx::SqlitePool;
use tauri::AppHandle;
use tokio::sync::{Mutex, Notify, watch};

use crate::{
    integrations::{
        ludii::RuntimeOfLudii,
        ludii_simulation::{
            AgentForTrial, OutcomeOfLudiiTrialExecution, RequestToExecuteLudiiTrial,
            WorkerOfLudiiTrialExecution, execute_ludii_trial_on_blocking_pool,
        },
    },
    shared::domain::ids::{IdOfProject, IdOfSimulation},
};

use super::{
    model::{
        ConfigurationOfSimulation, EventOfSimulationLifecycle, MappingOfPlayerToAgent,
        PurposeOfTrialSeed, StatusOfSimulation, StatusOfTrial, Trial, derive_seed_of_trial,
    },
    operations::{self, ErrorOfSimulationOperation},
    persistence::ErrorOfSimulationPersistence,
    worker_pool::{
        FactoryOfLudiiTrialWorker, PoolOfLudiiSimulationWorkers, worker_count_from_environment,
    },
};

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum DirectiveOfSimulationWorker {
    Continue,
    Pause,
    Stop,
    Cancel,
}

struct ControlOfSimulationWorker {
    sender: watch::Sender<DirectiveOfSimulationWorker>,
    workers: HashMap<String, Arc<dyn WorkerOfLudiiTrialExecution>>,
}

struct ControlOfSimulationScheduler {
    notification_of_work: Notify,
    notification_of_shutdown: Notify,
    notification_of_simulation_control_change: Notify,
    is_started: AtomicBool,
    is_shutting_down: AtomicBool,
    task_of_scheduler: std::sync::Mutex<Option<tauri::async_runtime::JoinHandle<()>>>,
}

impl ControlOfSimulationScheduler {
    fn new() -> Self {
        Self {
            notification_of_work: Notify::new(),
            notification_of_shutdown: Notify::new(),
            notification_of_simulation_control_change: Notify::new(),
            is_started: AtomicBool::new(false),
            is_shutting_down: AtomicBool::new(false),
            task_of_scheduler: std::sync::Mutex::new(None),
        }
    }
}

/// Rust-owned global scheduler. Exactly one simulation owns the persistent
/// execution lease. The active simulation fills the reusable worker pool with
/// independently claimed trials; each worker owns at most one trial at a time.
#[derive(Clone)]
pub struct CoordinatorOfSimulations {
    database: SqlitePool,
    worker_pool: PoolOfLudiiSimulationWorkers,
    controls: Arc<Mutex<HashMap<String, ControlOfSimulationWorker>>>,
    scheduler: Arc<ControlOfSimulationScheduler>,
}

impl CoordinatorOfSimulations {
    pub fn new(application: AppHandle, database: SqlitePool) -> Self {
        let worker_factory: Arc<FactoryOfLudiiTrialWorker> = Arc::new(move || {
            RuntimeOfLudii::start_simulation_worker(&application)
                .map(|worker| Arc::new(worker) as Arc<dyn WorkerOfLudiiTrialExecution>)
        });
        Self::with_worker_pool_capacity(database, worker_factory, worker_count_from_environment())
    }

    #[cfg(test)]
    fn with_worker_factory(
        database: SqlitePool,
        worker_factory: Arc<FactoryOfLudiiTrialWorker>,
    ) -> Self {
        // Keep lifecycle-focused fixtures deterministic and sequential. The dedicated
        // parallel-dispatch test opts into a multi-worker pool explicitly.
        Self::with_worker_pool_capacity(database, worker_factory, 1)
    }

    fn with_worker_pool_capacity(
        database: SqlitePool,
        worker_factory: Arc<FactoryOfLudiiTrialWorker>,
        worker_capacity: usize,
    ) -> Self {
        Self {
            database,
            worker_pool: PoolOfLudiiSimulationWorkers::new(worker_factory, worker_capacity),
            controls: Arc::new(Mutex::new(HashMap::new())),
            scheduler: Arc::new(ControlOfSimulationScheduler::new()),
        }
    }

    /// Starts the one application-wide scheduler. Calling this more than once is safe.
    pub fn start_scheduler(&self) {
        // Serialize startup with shutdown so the application cannot spawn a new
        // scheduler after shutdown has already taken its task handle.
        let Ok(mut task_of_scheduler) = self.scheduler.task_of_scheduler.lock() else {
            tracing::error!("Could not lock the simulation scheduler task handle");
            return;
        };
        if self.scheduler.is_shutting_down.load(Ordering::Acquire)
            || self
                .scheduler
                .is_started
                .compare_exchange(false, true, Ordering::AcqRel, Ordering::Acquire)
                .is_err()
        {
            return;
        }

        let coordinator = self.clone();
        *task_of_scheduler = Some(tauri::async_runtime::spawn(async move {
            coordinator.run_scheduler().await;
        }));
    }

    /// Wakes the scheduler after a queue-changing operation, such as creation,
    /// resume, stop or cancellation. Notifications are coalesced safely because
    /// the scheduler always re-reads the persistent queue before waiting.
    pub fn notify_queue_changed(&self) {
        self.scheduler.notification_of_work.notify_one();
    }

    /// Returns worker-pool occupancy for live queue monitoring. Occupied slots
    /// include worker startup and health checks as well as active trial leases.
    pub fn worker_pool_occupancy(&self) -> (u32, u32) {
        (
            self.worker_pool.count_of_leased_slots() as u32,
            self.worker_pool.capacity() as u32,
        )
    }

    async fn run_scheduler(&self) {
        loop {
            // Register before reading SQLite so a queue notification arriving during
            // the query cannot be lost between the empty result and the wait.
            let notification = self.scheduler.notification_of_work.notified();
            tokio::pin!(notification);

            if self.scheduler.is_shutting_down.load(Ordering::Acquire) {
                return;
            }

            match operations::activate_next_queued_simulation(&self.database).await {
                Ok(Some(id)) => {
                    if self.scheduler.is_shutting_down.load(Ordering::Acquire) {
                        let _ = operations::transition_simulation(
                            &self.database,
                            id,
                            EventOfSimulationLifecycle::RequestCancel,
                            None,
                        )
                        .await;
                        let _ = operations::transition_simulation(
                            &self.database,
                            id,
                            EventOfSimulationLifecycle::FinishCancel,
                            None,
                        )
                        .await;
                        return;
                    }

                    let (sender, receiver) = watch::channel(DirectiveOfSimulationWorker::Continue);
                    self.controls.lock().await.insert(
                        id.to_string(),
                        ControlOfSimulationWorker {
                            sender: sender.clone(),
                            workers: HashMap::new(),
                        },
                    );
                    // Shutdown may race with activation/control registration. Check
                    // again after publishing the control so shutdown_all either sees
                    // this simulation or this scheduler cancels it before execution.
                    if self.scheduler.is_shutting_down.load(Ordering::Acquire) {
                        let _ = operations::transition_simulation(
                            &self.database,
                            id,
                            EventOfSimulationLifecycle::RequestCancel,
                            None,
                        )
                        .await;
                        let _ = sender.send(DirectiveOfSimulationWorker::Cancel);
                    }
                    self.run(id, receiver).await;
                }
                Ok(None) => {
                    tokio::select! {
                        _ = &mut notification => {},
                        _ = self.scheduler.notification_of_shutdown.notified() => return,
                    }
                }
                Err(error) => {
                    tracing::error!(%error, "Could not activate the next queued simulation");
                    tokio::select! {
                        _ = tokio::time::sleep(Duration::from_secs(1)) => {},
                        _ = self.scheduler.notification_of_work.notified() => {},
                        _ = self.scheduler.notification_of_shutdown.notified() => return,
                    }
                }
            }
        }
    }

    pub async fn pause(&self, id: IdOfSimulation) -> Result<(), String> {
        operations::transition_simulation(
            &self.database,
            id,
            EventOfSimulationLifecycle::RequestPause,
            None,
        )
        .await
        .map_err(message_of_operation)?;
        self.signal_if_present(id, DirectiveOfSimulationWorker::Pause, false)
            .await
    }

    pub async fn resume(&self, id: IdOfSimulation) -> Result<(), String> {
        let simulation = operations::get_simulation(&self.database, id)
            .await
            .map_err(message_of_operation)?;
        if simulation.status() != StatusOfSimulation::Paused {
            return Err("Only a paused simulation can be resumed.".to_owned());
        }

        // Resume is a new queue entry, not a continuation holding the active slot.
        // The lifecycle trigger appends it to the FIFO tail.
        operations::transition_simulation(
            &self.database,
            id,
            EventOfSimulationLifecycle::Resume,
            None,
        )
        .await
        .map_err(message_of_operation)?;
        self.notify_queue_changed();
        Ok(())
    }

    pub async fn stop(&self, id: IdOfSimulation) -> Result<(), String> {
        operations::transition_simulation(
            &self.database,
            id,
            EventOfSimulationLifecycle::RequestStop,
            None,
        )
        .await
        .map_err(message_of_operation)?;

        self.signal_if_present(id, DirectiveOfSimulationWorker::Stop, false)
            .await?;
        self.notify_queue_changed();
        Ok(())
    }

    pub async fn cancel(&self, id: IdOfSimulation) -> Result<(), String> {
        operations::transition_simulation(
            &self.database,
            id,
            EventOfSimulationLifecycle::RequestCancel,
            None,
        )
        .await
        .map_err(message_of_operation)?;

        self.signal_if_present(id, DirectiveOfSimulationWorker::Cancel, true)
            .await?;
        self.notify_queue_changed();
        Ok(())
    }

    /// Cancels a simulation when necessary and waits until its workers have
    /// released their control entry. Deletion must never race a live trial worker.
    pub async fn cancel_and_wait_for_completion(&self, id: IdOfSimulation) -> Result<(), String> {
        loop {
            let simulation = match operations::get_simulation(&self.database, id).await {
                Ok(simulation) => simulation,
                Err(ErrorOfSimulationOperation::Persistence(
                    ErrorOfSimulationPersistence::SimulationNotFound,
                )) => {
                    self.signal_if_present(id, DirectiveOfSimulationWorker::Cancel, true)
                        .await?;
                    self.notify_queue_changed();
                    break;
                }
                Err(error) => return Err(message_of_operation(error)),
            };

            match simulation.status() {
                StatusOfSimulation::Queued
                | StatusOfSimulation::Running
                | StatusOfSimulation::Pausing
                | StatusOfSimulation::Paused
                | StatusOfSimulation::Stopping => {
                    let status_before_transition = simulation.status();
                    if let Err(message) = self.cancel(id).await {
                        let latest = match operations::get_simulation(&self.database, id).await {
                            Ok(simulation) => simulation,
                            Err(ErrorOfSimulationOperation::Persistence(
                                ErrorOfSimulationPersistence::SimulationNotFound,
                            )) => {
                                self.signal_if_present(
                                    id,
                                    DirectiveOfSimulationWorker::Cancel,
                                    true,
                                )
                                .await?;
                                self.notify_queue_changed();
                                break;
                            }
                            Err(error) => return Err(message_of_operation(error)),
                        };
                        if latest.status() == status_before_transition {
                            return Err(message);
                        }
                    } else {
                        break;
                    }
                }
                StatusOfSimulation::Cancelling => {
                    self.signal_if_present(id, DirectiveOfSimulationWorker::Cancel, true)
                        .await?;
                    self.notify_queue_changed();
                    break;
                }
                StatusOfSimulation::Completed
                | StatusOfSimulation::Stopped
                | StatusOfSimulation::Cancelled
                | StatusOfSimulation::Failed => break,
            }
        }

        loop {
            let notification = self
                .scheduler
                .notification_of_simulation_control_change
                .notified();
            tokio::pin!(notification);
            notification.as_mut().enable();

            let simulation = match operations::get_simulation(&self.database, id).await {
                Ok(simulation) => Some(simulation),
                Err(ErrorOfSimulationOperation::Persistence(
                    ErrorOfSimulationPersistence::SimulationNotFound,
                )) => None,
                Err(error) => return Err(message_of_operation(error)),
            };
            let has_control = self.controls.lock().await.contains_key(&id.to_string());
            let is_ready_for_deletion = match simulation.as_ref() {
                Some(simulation) => simulation.status().is_terminal() && !has_control,
                None => !has_control,
            };

            if is_ready_for_deletion {
                return Ok(());
            }

            notification.await;
        }
    }

    /// Cancels every simulation belonging to a project and waits until all
    /// associated worker controls have been released before project persistence
    /// removes the simulations and their parent resources.
    pub async fn cancel_and_wait_for_simulations_of_project(
        &self,
        id_of_project: IdOfProject,
    ) -> Result<(), String> {
        let ids = operations::list_ids_of_simulations_of_project(&self.database, id_of_project)
            .await
            .map_err(message_of_operation)?;

        for id_of_simulation in ids {
            self.cancel_and_wait_for_completion(id_of_simulation)
                .await?;
        }

        Ok(())
    }

    /// A JVM worker cannot survive application restart. Recover interrupted active
    /// Trials explicitly instead of leaving a simulation permanently Running.
    pub async fn recover_interrupted(&self) -> Result<(), String> {
        let rows = sqlx::query_as::<_, (String, String)>(
            "SELECT id, status FROM simulations WHERE status IN ('running', 'pausing', 'stopping', 'cancelling')",
        )
        .fetch_all(&self.database)
        .await
        .map_err(|error| error.to_string())?;

        for (id_text, stored_status) in rows {
            let id = id_text
                .parse::<IdOfSimulation>()
                .map_err(|error| error.to_string())?;
            let trials = operations::list_trials_of_simulation(&self.database, id)
                .await
                .map_err(message_of_operation)?;
            for trial in trials
                .into_iter()
                .filter(|trial| trial.status() == StatusOfTrial::Running)
            {
                // A force-cancel is an intentional terminal outcome. Other active
                // trials were interrupted by process loss and must not be retried.
                let status_of_trial = if stored_status == "cancelling" {
                    StatusOfTrial::Cancelled
                } else {
                    StatusOfTrial::Failed
                };
                operations::finish_trial(
                    &self.database,
                    id,
                    trial.number(),
                    status_of_trial,
                    None,
                    Some("Volvelle closed before the active trial finished.".to_owned()),
                )
                .await
                .map_err(message_of_operation)?;
            }

            // Honor an already-persisted stop request across an application crash.
            // An interrupted run/pause is a failed experiment; an interrupted stop
            // completes as stopped, and an interrupted cancel completes as cancelled.
            let event = match stored_status.as_str() {
                "stopping" => EventOfSimulationLifecycle::FinishStop,
                "cancelling" => EventOfSimulationLifecycle::FinishCancel,
                _ => EventOfSimulationLifecycle::Fail,
            };
            operations::transition_simulation(
                &self.database,
                id,
                event,
                Some("Execution was interrupted because Volvelle closed.".to_owned()),
            )
            .await
            .map_err(message_of_operation)?;
        }
        Ok(())
    }

    pub async fn shutdown_all(&self) {
        self.scheduler
            .is_shutting_down
            .store(true, Ordering::Release);
        self.scheduler.notification_of_shutdown.notify_one();
        self.scheduler.notification_of_work.notify_waiters();

        // Persist cancellation intent before killing child processes. If the app exits
        // before the coordinator can record the interrupted trial, startup recovery
        // can still distinguish an intentional force-cancel from an unexpected crash.
        let active = {
            let controls = self.controls.lock().await;
            controls
                .iter()
                .filter_map(|(id, control)| {
                    Some((
                        id.parse::<IdOfSimulation>().ok()?,
                        control.sender.clone(),
                        control.workers.values().cloned().collect::<Vec<_>>(),
                    ))
                })
                .collect::<Vec<_>>()
        };

        for (id, sender, workers) in active {
            if let Ok(simulation) = operations::get_simulation(&self.database, id).await
                && matches!(
                    simulation.status(),
                    StatusOfSimulation::Running
                        | StatusOfSimulation::Pausing
                        | StatusOfSimulation::Stopping
                )
            {
                // Application exit is a forceful cancellation of the active
                // simulation. Persist the intent before terminating JVM processes
                // so startup recovery can distinguish this from an unexpected crash.
                let _ = operations::transition_simulation(
                    &self.database,
                    id,
                    EventOfSimulationLifecycle::RequestCancel,
                    None,
                )
                .await;
            }
            let _ = sender.send(DirectiveOfSimulationWorker::Cancel);
            for worker in workers {
                worker.shutdown();
            }
        }
        // Close idle workers too. Leased tasks will observe their process exit,
        // persist cancellation for their trials, and release their leases.
        self.worker_pool.shutdown_all();

        let task_of_scheduler = self
            .scheduler
            .task_of_scheduler
            .lock()
            .ok()
            .and_then(|mut handle| handle.take());
        if let Some(mut task) = task_of_scheduler {
            match tokio::time::timeout(Duration::from_secs(15), &mut task).await {
                Ok(Ok(())) => {}
                Ok(Err(error)) => {
                    tracing::error!(%error, "The simulation scheduler task failed during shutdown");
                }
                Err(_) => {
                    tracing::error!(
                        "Simulation scheduler shutdown timed out; aborting and relying on startup recovery"
                    );
                    task.abort();
                    let _ = task.await;
                }
            }
        }
    }

    async fn signal_if_present(
        &self,
        id: IdOfSimulation,
        directive: DirectiveOfSimulationWorker,
        terminate_workers: bool,
    ) -> Result<(), String> {
        let workers = {
            let controls = self.controls.lock().await;
            controls.get(&id.to_string()).map(|control| {
                let _ = control.sender.send(directive);
                if terminate_workers {
                    control.workers.values().cloned().collect::<Vec<_>>()
                } else {
                    Vec::new()
                }
            })
        };
        if let Some(workers) = workers {
            for worker in workers {
                worker.shutdown();
            }
        }
        Ok(())
    }

    async fn add_worker(
        &self,
        id: IdOfSimulation,
        id_of_worker: &str,
        worker: Arc<dyn WorkerOfLudiiTrialExecution>,
    ) {
        let key = id.to_string();
        if let Some(control) = self.controls.lock().await.get_mut(&key) {
            control.workers.insert(id_of_worker.to_owned(), worker);
        } else {
            worker.shutdown();
        }
    }

    async fn remove_worker(&self, id: IdOfSimulation, id_of_worker: &str) {
        if let Some(control) = self.controls.lock().await.get_mut(&id.to_string()) {
            control.workers.remove(id_of_worker);
        }
    }

    async fn remove_control(&self, id: IdOfSimulation) {
        self.controls.lock().await.remove(&id.to_string());
        self.scheduler
            .notification_of_simulation_control_change
            .notify_waiters();
    }

    async fn run(
        &self,
        id: IdOfSimulation,
        mut receiver: watch::Receiver<DirectiveOfSimulationWorker>,
    ) {
        if !self.wait_at_trial_boundary(id, &mut receiver).await {
            self.remove_control(id).await;
            return;
        }

        let simulation = match operations::get_simulation(&self.database, id).await {
            Ok(simulation) => simulation,
            Err(error) => {
                self.fail_simulation(id, message_of_operation(error)).await;
                self.remove_control(id).await;
                return;
            }
        };
        let configuration = simulation.configuration().clone();
        let mut executions = tokio::task::JoinSet::new();
        let mut dispatch_enabled = true;
        let mut no_pending_trials = false;
        let mut failure_message: Option<String> = None;

        loop {
            // Fill every free worker slot before waiting for a result. Each task owns
            // its worker lease, so the worker is returned to the pool only after its
            // trial response has been persisted by this coordinator.
            while dispatch_enabled && executions.len() < self.worker_pool.capacity() {
                if !self.is_dispatch_allowed(id, &receiver).await {
                    dispatch_enabled = false;
                    break;
                }
                match operations::has_pending_trial(&self.database, id).await {
                    Ok(true) => {}
                    Ok(false) => {
                        no_pending_trials = true;
                        dispatch_enabled = false;
                        break;
                    }
                    Err(error) => {
                        failure_message = Some(message_of_operation(error));
                        dispatch_enabled = false;
                        break;
                    }
                }

                let lease = match self.worker_pool.acquire().await {
                    Ok(lease) => lease,
                    Err(error) => {
                        if self.is_dispatch_allowed(id, &receiver).await {
                            failure_message = Some(error);
                        }
                        dispatch_enabled = false;
                        break;
                    }
                };
                let id_of_worker = lease.id().to_owned();
                let worker = lease.worker();
                // Register the process before claiming a trial. A cancellation racing
                // with the claim must be able to terminate this worker too.
                self.add_worker(id, &id_of_worker, Arc::clone(&worker))
                    .await;

                // Worker startup can take time. Recheck the lifecycle after acquiring
                // and registering the process so pause/stop/cancel does not claim work.
                if !self.is_dispatch_allowed(id, &receiver).await {
                    self.remove_worker(id, &id_of_worker).await;
                    drop(lease);
                    dispatch_enabled = false;
                    break;
                }

                let trial =
                    match operations::claim_next_pending_trial(&self.database, id, &id_of_worker)
                        .await
                    {
                        Ok(Some(trial)) => trial,
                        Ok(None) => {
                            self.remove_worker(id, &id_of_worker).await;
                            drop(lease);
                            no_pending_trials = true;
                            dispatch_enabled = false;
                            break;
                        }
                        Err(error) => {
                            self.remove_worker(id, &id_of_worker).await;
                            drop(lease);
                            if self.is_dispatch_allowed(id, &receiver).await {
                                failure_message = Some(message_of_operation(error));
                            }
                            dispatch_enabled = false;
                            break;
                        }
                    };

                let request = request_of_trial(id, &configuration, &trial);
                executions.spawn(async move {
                    let response =
                        execute_ludii_trial_on_blocking_pool(Arc::clone(&worker), request).await;
                    (trial.number(), id_of_worker, response, lease)
                });
            }

            if executions.is_empty() {
                break;
            }

            tokio::select! {
                joined = executions.join_next() => {
                    match joined {
                        Some(Ok((number_of_trial, id_of_worker, response, mut lease))) => {
                            self.remove_worker(id, &id_of_worker).await;
                            let is_cancelling = operations::get_simulation(&self.database, id)
                                .await
                                .is_ok_and(|simulation| {
                                    simulation.status() == StatusOfSimulation::Cancelling
                                });
                            if is_cancelling {
                                // A successful late response does not make a process
                                // reusable after force-cancellation terminated it.
                                lease.retire();
                            }
                            match response {
                                Ok(response) => match response.outcome {
                                    OutcomeOfLudiiTrialExecution::Completed { result } => {
                                        if let Err(error) = operations::finish_trial(
                                            &self.database,
                                            id,
                                            number_of_trial,
                                            StatusOfTrial::Completed,
                                            Some(result),
                                            None,
                                        ).await {
                                            failure_message
                                                .get_or_insert_with(|| message_of_operation(error));
                                        }
                                    }
                                    OutcomeOfLudiiTrialExecution::Truncated { result } => {
                                        if let Err(error) = operations::finish_trial(
                                            &self.database,
                                            id,
                                            number_of_trial,
                                            StatusOfTrial::Truncated,
                                            Some(result),
                                            None,
                                        ).await {
                                            failure_message
                                                .get_or_insert_with(|| message_of_operation(error));
                                        }
                                    }
                                    OutcomeOfLudiiTrialExecution::Failed { message_of_failure } => {
                                        let status_of_trial = if is_cancelling {
                                            StatusOfTrial::Cancelled
                                        } else {
                                            StatusOfTrial::Failed
                                        };
                                        if let Err(error) = operations::finish_trial(
                                            &self.database,
                                            id,
                                            number_of_trial,
                                            status_of_trial,
                                            None,
                                            Some(message_of_failure.clone()),
                                        ).await {
                                            failure_message
                                                .get_or_insert_with(|| message_of_operation(error));
                                        } else if !is_cancelling {
                                            failure_message.get_or_insert(message_of_failure);
                                        }
                                    }
                                },
                                Err(error) => {
                                    lease.retire();
                                    let message = error.to_string();
                                    let is_cancelling = operations::get_simulation(
                                        &self.database,
                                        id,
                                    )
                                    .await
                                    .is_ok_and(|simulation| {
                                        simulation.status() == StatusOfSimulation::Cancelling
                                    });
                                    let (status, failure) = if is_cancelling {
                                        (StatusOfTrial::Cancelled, None)
                                    } else {
                                        (StatusOfTrial::Failed, Some(message.clone()))
                                    };
                                    if let Err(persistence_error) = operations::finish_trial(
                                        &self.database,
                                        id,
                                        number_of_trial,
                                        status,
                                        None,
                                        failure,
                                    ).await {
                                        failure_message.get_or_insert_with(|| {
                                            message_of_operation(persistence_error)
                                        });
                                    } else if !is_cancelling {
                                        failure_message.get_or_insert(message);
                                    }
                                }
                            }
                            drop(lease);
                        }
                        Some(Err(error)) => {
                            // A task panic is unexpected. Stop claiming new trials and
                            // resolve any still-running records after other tasks drain.
                            failure_message.get_or_insert_with(|| {
                                format!("A trial execution task terminated unexpectedly: {error}")
                            });
                            dispatch_enabled = false;
                        }
                        None => break,
                    }
                }
                changed = receiver.changed() => {
                    if changed.is_err()
                        || *receiver.borrow() != DirectiveOfSimulationWorker::Continue
                    {
                        // Existing trials are drained below. No new work is claimed
                        // after a lifecycle directive has been observed.
                        dispatch_enabled = false;
                    }
                }
            }

            if failure_message.is_some() {
                dispatch_enabled = false;
            }
        }

        // A task panic or persistence failure can leave a running row without a
        // returned result. Resolve all such rows before finalizing the parent. A
        // cancellation/stop intent takes precedence over a concurrent worker error.
        let status_of_simulation = operations::get_simulation(&self.database, id)
            .await
            .map(|simulation| simulation.status());
        if status_of_simulation
            .as_ref()
            .is_ok_and(|status| *status == StatusOfSimulation::Cancelling)
        {
            self.finish_running_trials(
                id,
                StatusOfTrial::Cancelled,
                "The trial was interrupted by simulation cancellation.",
            )
            .await;
            self.finish_cancel(id).await;
        } else if status_of_simulation
            .as_ref()
            .is_ok_and(|status| *status == StatusOfSimulation::Stopping)
        {
            self.finish_running_trials(
                id,
                StatusOfTrial::Failed,
                "The trial was interrupted while stopping the simulation.",
            )
            .await;
            self.finish_stop(id).await;
        } else if let Some(message) = failure_message {
            self.finish_running_trials(id, StatusOfTrial::Failed, &message)
                .await;
            self.fail_simulation(id, message).await;
        } else if !self.wait_at_trial_boundary(id, &mut receiver).await {
            // Pause, stop and cancel are acknowledged only after every active trial
            // has drained. The global scheduler can safely activate its FIFO head.
        } else if no_pending_trials {
            if let Err(error) = operations::transition_simulation(
                &self.database,
                id,
                EventOfSimulationLifecycle::Complete,
                None,
            )
            .await
            {
                self.fail_simulation(id, message_of_operation(error)).await;
            }
        } else {
            self.fail_simulation(
                id,
                "Trial dispatch ended before all requested trials were claimed.".to_owned(),
            )
            .await;
        }

        self.remove_control(id).await;
    }

    async fn is_dispatch_allowed(
        &self,
        id: IdOfSimulation,
        receiver: &watch::Receiver<DirectiveOfSimulationWorker>,
    ) -> bool {
        if *receiver.borrow() != DirectiveOfSimulationWorker::Continue {
            return false;
        }
        operations::get_simulation(&self.database, id)
            .await
            .is_ok_and(|simulation| simulation.status() == StatusOfSimulation::Running)
    }

    /// Acknowledges lifecycle directives only at trial boundaries. A pause drains
    /// the current simulation run and returns control to the global queue scheduler;
    /// resume will enqueue it at the FIFO tail and may reuse a healthy pooled worker.
    async fn wait_at_trial_boundary(
        &self,
        id: IdOfSimulation,
        receiver: &mut watch::Receiver<DirectiveOfSimulationWorker>,
    ) -> bool {
        let directive = *receiver.borrow_and_update();
        let status = match operations::get_simulation(&self.database, id).await {
            Ok(simulation) => simulation.status(),
            Err(error) => {
                self.fail_simulation(id, message_of_operation(error)).await;
                return false;
            }
        };

        match status {
            StatusOfSimulation::Cancelling => {
                self.finish_cancel(id).await;
                false
            }
            StatusOfSimulation::Stopping => {
                self.finish_stop(id).await;
                false
            }
            StatusOfSimulation::Pausing => {
                if operations::transition_simulation(
                    &self.database,
                    id,
                    EventOfSimulationLifecycle::AcknowledgePause,
                    None,
                )
                .await
                .is_err()
                {
                    self.fail_simulation(id, "Could not acknowledge simulation pause.".to_owned())
                        .await;
                }
                false
            }
            StatusOfSimulation::Running => match directive {
                DirectiveOfSimulationWorker::Continue => true,
                DirectiveOfSimulationWorker::Pause => {
                    self.fail_simulation(
                        id,
                        "Pause was requested without a persisted pausing state.".to_owned(),
                    )
                    .await;
                    false
                }
                DirectiveOfSimulationWorker::Stop => {
                    self.finish_stop(id).await;
                    false
                }
                DirectiveOfSimulationWorker::Cancel => {
                    self.finish_cancel(id).await;
                    false
                }
            },
            _ => false,
        }
    }

    async fn finish_running_trials(
        &self,
        id: IdOfSimulation,
        status: StatusOfTrial,
        message: &str,
    ) {
        match operations::list_trials_of_simulation(&self.database, id).await {
            Ok(trials) => {
                for trial in trials
                    .into_iter()
                    .filter(|trial| trial.status() == StatusOfTrial::Running)
                {
                    if let Err(error) = operations::finish_trial(
                        &self.database,
                        id,
                        trial.number(),
                        status,
                        None,
                        Some(message.to_owned()),
                    )
                    .await
                    {
                        tracing::error!(
                            simulation_id = %id,
                            trial_number = trial.number(),
                            %error,
                            "Could not resolve an interrupted running trial"
                        );
                    }
                }
            }
            Err(error) => tracing::error!(
                simulation_id = %id,
                %error,
                "Could not load trials while resolving interrupted execution"
            ),
        }
    }

    async fn finish_stop(&self, id: IdOfSimulation) {
        self.finish_requested_terminal_state(id).await;
    }

    async fn finish_cancel(&self, id: IdOfSimulation) {
        self.finish_requested_terminal_state(id).await;
    }

    /// Finalizes whichever user-requested terminal transition is currently
    /// persisted. A stop and cancel can race while active trials are draining;
    /// always reload state after a failed optimistic transition so the later
    /// committed intent is not stranded behind the global execution lease.
    async fn finish_requested_terminal_state(&self, id: IdOfSimulation) {
        const MAXIMUM_ATTEMPTS: usize = 3;
        for _ in 0..MAXIMUM_ATTEMPTS {
            let simulation = match operations::get_simulation(&self.database, id).await {
                Ok(simulation) => simulation,
                Err(error) => {
                    tracing::error!(
                        simulation_id = %id,
                        %error,
                        "Could not load simulation while finalizing its lifecycle"
                    );
                    return;
                }
            };
            let event = match simulation.status() {
                StatusOfSimulation::Stopping => EventOfSimulationLifecycle::FinishStop,
                StatusOfSimulation::Cancelling => EventOfSimulationLifecycle::FinishCancel,
                _ => return,
            };
            match operations::transition_simulation(&self.database, id, event, None).await {
                Ok(_) => return,
                Err(error) => {
                    // RequestStop/RequestCancel may have won the race after the
                    // status read. Reload and finalize the now-current intent.
                    tracing::debug!(
                        simulation_id = %id,
                        %error,
                        "Retrying terminal finalization after a concurrent lifecycle change"
                    );
                }
            }
        }
        tracing::error!(
            simulation_id = %id,
            "Could not finalize the requested stop/cancel state after concurrent lifecycle changes"
        );
    }

    async fn fail_simulation(&self, id: IdOfSimulation, message: String) {
        const MAXIMUM_ATTEMPTS: usize = 3;
        for _ in 0..MAXIMUM_ATTEMPTS {
            let simulation = match operations::get_simulation(&self.database, id).await {
                Ok(simulation) => simulation,
                Err(error) => {
                    tracing::error!(
                        simulation_id = %id,
                        %error,
                        "Could not load simulation while recording execution failure"
                    );
                    return;
                }
            };
            match simulation.status() {
                StatusOfSimulation::Cancelling | StatusOfSimulation::Stopping => {
                    self.finish_requested_terminal_state(id).await;
                    return;
                }
                status if status.is_terminal() => return,
                _ => {}
            }
            match operations::transition_simulation(
                &self.database,
                id,
                EventOfSimulationLifecycle::Fail,
                Some(message.clone()),
            )
            .await
            {
                Ok(_) => return,
                Err(error) => {
                    // A stop or cancel request can commit after the status read.
                    // Re-read before choosing the terminal transition so explicit
                    // user intent takes precedence over a concurrent worker failure.
                    tracing::debug!(
                        simulation_id = %id,
                        %error,
                        "Retrying failure finalization after a concurrent lifecycle change"
                    );
                }
            }
        }
        tracing::error!(
            simulation_id = %id,
            "Could not finalize failed simulation after concurrent lifecycle changes"
        );
    }
}

fn request_of_trial(
    id_of_simulation: IdOfSimulation,
    configuration: &ConfigurationOfSimulation,
    trial: &Trial,
) -> RequestToExecuteLudiiTrial {
    let assignments = configuration
        .assignments
        .iter()
        .map(|assignment| AgentForTrial {
            number_of_player: assignment.number_of_player,
            slot_of_agent: assignment.slot_of_agent,
            registered_agent_name: assignment.registered_agent_name.clone(),
            configuration: assignment.configuration.clone(),
            seed: derive_seed_of_trial(
                configuration.master_seed,
                trial.number(),
                PurposeOfTrialSeed::Agent {
                    slot_of_agent: assignment.slot_of_agent,
                },
            ),
        })
        .collect();
    let count_of_players = configuration
        .variant
        .metadata_of_game
        .count_of_players
        .unwrap_or_default()
        .max(0) as u32;

    RequestToExecuteLudiiTrial {
        id_of_simulation,
        id_of_trial: *trial.id(),
        number_of_trial: trial.number(),
        expected_ludii_version: configuration.version_of_ludii.clone(),
        expected_java_version: configuration.version_of_java.clone(),
        content_of_source: configuration.variant.content_of_source.clone(),
        settings_of_options: configuration.variant.options_in_effect.clone(),
        seed_of_game: derive_seed_of_trial(
            configuration.master_seed,
            trial.number(),
            PurposeOfTrialSeed::Game,
        ),
        seed_of_playout: derive_seed_of_trial(
            configuration.master_seed,
            trial.number(),
            PurposeOfTrialSeed::Playout,
        ),
        max_turns_per_player: configuration.max_turns_per_player,
        mappings_of_players_to_agents_at_initialization: (1..=count_of_players)
            .map(|number_of_player| MappingOfPlayerToAgent {
                number_of_player,
                slot_of_agent: number_of_player,
            })
            .collect(),
        assignments,
    }
}

fn message_of_operation(error: ErrorOfSimulationOperation) -> String {
    error.to_string()
}

#[cfg(test)]
mod tests {
    use std::{
        collections::{BTreeMap, HashMap},
        sync::{
            Arc, Condvar, Mutex,
            atomic::{AtomicUsize, Ordering},
        },
        time::Duration,
    };

    use sqlx::SqlitePool;
    use tempfile::{TempDir, tempdir};
    use tokio::sync::{Notify, watch};

    use crate::{
        features::simulations::{
            model::{
                AssessmentOfRandomSource, ConfigurationOfAgent, EventOfSimulationLifecycle,
                MappingOfPlayerToAgent, RankOfPlayer, ResultOfTrial, SeedabilityOfRandomSource,
                StatusOfSimulation, StatusOfTrial, TerminationReasonOfTrial, TimingOfAgent,
                TurnsOfPlayer, VERSION_OF_LUDII_TRIAL_SERIALIZATION,
            },
            operations::{
                self, AssessmentOfExecutionEnvironment, AssignmentRequestedByUser,
                RequestToCreateSimulation,
            },
        },
        infrastructure::database::connect_database,
        integrations::ludii_simulation::{
            OutcomeOfLudiiTrialExecution, RequestToExecuteLudiiTrial,
            ResponseOfLudiiTrialExecution, ServiceForLudiiTrialExecution,
            WorkerOfLudiiTrialExecution,
        },
        shared::domain::ids::{IdOfProject, IdOfPrototype, IdOfSimulation, IdOfVariant},
    };

    use super::{
        ControlOfSimulationWorker, CoordinatorOfSimulations, DirectiveOfSimulationWorker,
        FactoryOfLudiiTrialWorker,
    };

    #[derive(Debug, Clone, Copy, PartialEq, Eq)]
    enum BehaviorOfTestWorker {
        Complete,
        FailFirstTrial,
        TransportFailure,
        GateFirstTrial,
        ReturnFailureOnShutdown,
        ReturnCompletedOnShutdown,
        ReturnFailureAfterRelease,
    }

    #[derive(Default)]
    struct GateOfTestWorker {
        released: bool,
        terminated: bool,
    }

    struct WorkerForCoordinatorTest {
        behavior: BehaviorOfTestWorker,
        count_of_calls: AtomicUsize,
        gate: Mutex<GateOfTestWorker>,
        condition: Condvar,
        notification_of_start: Notify,
    }

    impl WorkerForCoordinatorTest {
        fn new(behavior: BehaviorOfTestWorker) -> Self {
            Self {
                behavior,
                count_of_calls: AtomicUsize::new(0),
                gate: Mutex::new(GateOfTestWorker::default()),
                condition: Condvar::new(),
                notification_of_start: Notify::new(),
            }
        }

        async fn wait_for_call(&self, expected_count: usize) {
            tokio::time::timeout(Duration::from_secs(5), async {
                while self.count_of_calls.load(Ordering::SeqCst) < expected_count {
                    self.notification_of_start.notified().await;
                }
            })
            .await
            .expect("the coordinator did not dispatch the expected trial");
        }

        fn release(&self) {
            let mut gate = self.gate.lock().unwrap();
            gate.released = true;
            self.condition.notify_all();
        }

        fn wait_for_release_or_shutdown(&self) -> Result<(), String> {
            let mut gate = self.gate.lock().unwrap();
            while !gate.released && !gate.terminated {
                gate = self.condition.wait(gate).unwrap();
            }
            if gate.terminated {
                Err("The dedicated worker was terminated.".to_owned())
            } else {
                Ok(())
            }
        }

        fn wait_for_shutdown(&self) {
            let mut gate = self.gate.lock().unwrap();
            while !gate.terminated {
                gate = self.condition.wait(gate).unwrap();
            }
        }
    }

    impl ServiceForLudiiTrialExecution for WorkerForCoordinatorTest {
        fn execute_trial(
            &self,
            _request: &RequestToExecuteLudiiTrial,
        ) -> Result<ResponseOfLudiiTrialExecution, String> {
            let number_of_call = self.count_of_calls.fetch_add(1, Ordering::SeqCst) + 1;
            self.notification_of_start.notify_one();

            if self.behavior == BehaviorOfTestWorker::GateFirstTrial && number_of_call == 1 {
                self.wait_for_release_or_shutdown()?;
            }
            if self.behavior == BehaviorOfTestWorker::ReturnFailureOnShutdown && number_of_call == 1
            {
                self.wait_for_shutdown();
                return Ok(ResponseOfLudiiTrialExecution {
                    outcome: OutcomeOfLudiiTrialExecution::Failed {
                        message_of_failure: "Agent failure during cancellation.".to_owned(),
                    },
                });
            }
            if self.behavior == BehaviorOfTestWorker::ReturnCompletedOnShutdown
                && number_of_call == 1
            {
                self.wait_for_shutdown();
                return Ok(ResponseOfLudiiTrialExecution {
                    outcome: OutcomeOfLudiiTrialExecution::Completed {
                        result: completed_result(),
                    },
                });
            }
            if self.behavior == BehaviorOfTestWorker::ReturnFailureAfterRelease
                && number_of_call == 1
            {
                self.wait_for_release_or_shutdown()?;
                return Ok(ResponseOfLudiiTrialExecution {
                    outcome: OutcomeOfLudiiTrialExecution::Failed {
                        message_of_failure: "The trial failed after a stop request.".to_owned(),
                    },
                });
            }
            if self.behavior == BehaviorOfTestWorker::TransportFailure {
                return Err("The JSON-RPC request timed out or the worker exited.".to_owned());
            }

            let outcome = match self.behavior {
                BehaviorOfTestWorker::FailFirstTrial if number_of_call == 1 => {
                    OutcomeOfLudiiTrialExecution::Failed {
                        message_of_failure: "fixture worker failure".to_owned(),
                    }
                }
                BehaviorOfTestWorker::Complete
                | BehaviorOfTestWorker::FailFirstTrial
                | BehaviorOfTestWorker::TransportFailure
                | BehaviorOfTestWorker::GateFirstTrial
                | BehaviorOfTestWorker::ReturnFailureOnShutdown
                | BehaviorOfTestWorker::ReturnCompletedOnShutdown
                | BehaviorOfTestWorker::ReturnFailureAfterRelease => {
                    OutcomeOfLudiiTrialExecution::Completed {
                        result: completed_result(),
                    }
                }
            };
            Ok(ResponseOfLudiiTrialExecution { outcome })
        }
    }

    impl WorkerOfLudiiTrialExecution for WorkerForCoordinatorTest {
        fn ping(&self) -> Result<(), String> {
            if self.gate.lock().unwrap().terminated {
                Err("The test worker was terminated.".to_owned())
            } else {
                Ok(())
            }
        }

        fn shutdown(&self) {
            let mut gate = self.gate.lock().unwrap();
            gate.terminated = true;
            self.condition.notify_all();
        }
    }

    fn completed_result() -> ResultOfTrial {
        ResultOfTrial {
            termination_reason: TerminationReasonOfTrial::GameEnded,
            number_of_winning_player: Some(1),
            ranking: vec![
                RankOfPlayer {
                    number_of_player: 1,
                    rank: 1.0,
                },
                RankOfPlayer {
                    number_of_player: 2,
                    rank: 2.0,
                },
            ],
            end_type: Some("Decision".to_owned()),
            count_of_setup_moves: 0,
            count_of_playout_moves: 7,
            mappings_of_players_to_agents_at_initialization: vec![
                MappingOfPlayerToAgent {
                    number_of_player: 1,
                    slot_of_agent: 1,
                },
                MappingOfPlayerToAgent {
                    number_of_player: 2,
                    slot_of_agent: 2,
                },
            ],
            mappings_of_players_to_agents_at_completion: vec![
                MappingOfPlayerToAgent {
                    number_of_player: 1,
                    slot_of_agent: 1,
                },
                MappingOfPlayerToAgent {
                    number_of_player: 2,
                    slot_of_agent: 2,
                },
            ],
            timings_of_agents: vec![
                TimingOfAgent {
                    slot_of_agent: 1,
                    count_of_decisions: 4,
                    total_thinking_time_in_milliseconds: 3,
                },
                TimingOfAgent {
                    slot_of_agent: 2,
                    count_of_decisions: 3,
                    total_thinking_time_in_milliseconds: 2,
                },
            ],
            turns_of_players: vec![
                TurnsOfPlayer {
                    number_of_player: 1,
                    count_of_turns: 4,
                },
                TurnsOfPlayer {
                    number_of_player: 2,
                    count_of_turns: 3,
                },
            ],
            duration_in_milliseconds: 25,
            version_of_move_serialization: VERSION_OF_LUDII_TRIAL_SERIALIZATION,
            serialized_moves: vec!["move-1".to_owned()],
        }
    }

    async fn database_with_variant() -> (TempDir, SqlitePool, IdOfVariant) {
        let directory = tempdir().unwrap();
        let database = connect_database(directory.path().join("volvelle.sqlite3"))
            .await
            .unwrap();
        let id_of_prototype = IdOfPrototype::new_v4().to_string();
        let id_of_variant = IdOfVariant::new_v4();

        sqlx::query(
            "INSERT INTO projects (id, name, key_of_name, notes) VALUES ('00000000-0000-4000-8000-000000000001', 'Project', 'project', '')",
        )
        .execute(&database)
        .await
        .unwrap();
        sqlx::query(
            "INSERT INTO prototypes (id, id_of_project, name, key_of_name, notes, name_of_source_file, content) VALUES (?, '00000000-0000-4000-8000-000000000001', 'Prototype', 'prototype', '', 'game.lud', '(game \"test\")')",
        )
        .bind(&id_of_prototype)
        .execute(&database)
        .await
        .unwrap();
        sqlx::query(
            "INSERT INTO catalogues_of_variants_of_prototype (id_of_prototype, json_of_inspection, count_of_candidates, count_of_successful_candidates, count_of_failed_candidates, version_of_fingerprint_algorithm) VALUES (?, '{}', 1, 1, 0, 1)",
        )
        .bind(&id_of_prototype)
        .execute(&database)
        .await
        .unwrap();
        sqlx::query(
            "INSERT INTO variants_of_prototype (id, id_of_prototype, name, key_of_name, notes, fingerprint, version_of_fingerprint, json_of_options_in_effect, json_of_primary_origin, json_of_metadata_of_game) VALUES (?, ?, NULL, NULL, '', 'variant-fingerprint', 1, '[]', '{\"kind\":\"defaultGame\"}', '{\"name\":\"Tic-Tac-Toe\",\"countOfPlayers\":2,\"countOfBoardSites\":9}')",
        )
        .bind(id_of_variant.to_string())
        .bind(&id_of_prototype)
        .execute(&database)
        .await
        .unwrap();

        (directory, database, id_of_variant)
    }

    async fn create_queued_simulation(
        database: &SqlitePool,
        id_of_variant: IdOfVariant,
    ) -> IdOfSimulation {
        create_queued_simulation_with_trial_count(database, id_of_variant, 3).await
    }

    async fn create_queued_simulation_with_trial_count(
        database: &SqlitePool,
        id_of_variant: IdOfVariant,
        count_of_trials_requested: u32,
    ) -> IdOfSimulation {
        let assessment = AssessmentOfExecutionEnvironment {
            version_of_ludii: "1.3.14".to_owned(),
            version_of_java: "25.0.5".to_owned(),
            assessment_of_game_randomness: AssessmentOfRandomSource {
                seedability: SeedabilityOfRandomSource::Guaranteed,
                details: vec![],
            },
            assessments_of_agents: BTreeMap::from([(
                "Random".to_owned(),
                AssessmentOfRandomSource {
                    seedability: SeedabilityOfRandomSource::NotGuaranteed,
                    details: vec!["Built-in agent RNG is not guaranteed".to_owned()],
                },
            )]),
        };
        let simulation = operations::create_simulation(
            database,
            RequestToCreateSimulation {
                id_of_variant,
                name: "Coordinator test".to_owned(),
                notes: String::new(),
                count_of_trials_requested,
                max_turns_per_player: Some(100),
                assignments: (1..=2)
                    .map(|number_of_player| AssignmentRequestedByUser {
                        number_of_player,
                        registered_agent_name: "Random".to_owned(),
                        configuration: ConfigurationOfAgent::default(),
                    })
                    .collect(),
            },
            assessment,
        )
        .await
        .unwrap();
        *simulation.id()
    }

    fn coordinator_with_worker(
        database: SqlitePool,
        worker: Arc<WorkerForCoordinatorTest>,
    ) -> CoordinatorOfSimulations {
        let factory: Arc<FactoryOfLudiiTrialWorker> = Arc::new(move || {
            let worker: Arc<dyn WorkerOfLudiiTrialExecution> = worker.clone();
            Ok(worker)
        });
        CoordinatorOfSimulations::with_worker_factory(database, factory)
    }

    async fn wait_for_status(
        database: &SqlitePool,
        id: IdOfSimulation,
        expected_status: StatusOfSimulation,
    ) {
        tokio::time::timeout(Duration::from_secs(5), async {
            loop {
                let simulation = operations::get_simulation(database, id).await.unwrap();
                if simulation.status() == expected_status {
                    return;
                }
                if simulation.status().is_terminal() {
                    panic!(
                        "Simulation reached terminal state {:?} instead of {:?}; failure: {:?}",
                        simulation.status(),
                        expected_status,
                        simulation.message_of_failure(),
                    );
                }
                tokio::time::sleep(Duration::from_millis(10)).await;
            }
        })
        .await
        .expect("Simulation did not reach its expected lifecycle state");
    }

    #[tokio::test]
    async fn scheduler_wakes_when_a_simulation_is_created_after_the_queue_was_idle() {
        let (_directory, database, id_of_variant) = database_with_variant().await;
        let worker = Arc::new(WorkerForCoordinatorTest::new(
            BehaviorOfTestWorker::Complete,
        ));
        let coordinator = coordinator_with_worker(database.clone(), Arc::clone(&worker));

        coordinator.start_scheduler();
        let id_of_simulation = create_queued_simulation(&database, id_of_variant).await;
        coordinator.notify_queue_changed();

        wait_for_status(&database, id_of_simulation, StatusOfSimulation::Completed).await;
        assert_eq!(worker.count_of_calls.load(Ordering::SeqCst), 3);
    }

    #[tokio::test]
    async fn cancels_and_waits_for_every_simulation_nested_under_a_project() {
        let (_directory, database, id_of_variant) = database_with_variant().await;
        let id_of_project = "00000000-0000-4000-8000-000000000001"
            .parse::<IdOfProject>()
            .unwrap();
        let first = create_queued_simulation(&database, id_of_variant).await;
        let second = create_queued_simulation(&database, id_of_variant).await;
        let worker = Arc::new(WorkerForCoordinatorTest::new(
            BehaviorOfTestWorker::Complete,
        ));
        let coordinator = coordinator_with_worker(database.clone(), worker);

        coordinator
            .cancel_and_wait_for_simulations_of_project(id_of_project)
            .await
            .unwrap();

        for id_of_simulation in [first, second] {
            let simulation = operations::get_simulation(&database, id_of_simulation)
                .await
                .unwrap();
            assert_eq!(simulation.status(), StatusOfSimulation::Cancelled);
        }
        assert!(
            operations::list_queued_simulations(&database)
                .await
                .unwrap()
                .is_empty()
        );
    }

    #[tokio::test]
    async fn signals_and_waits_for_control_release_when_simulation_was_already_deleted() {
        let (_directory, database, id_of_variant) = database_with_variant().await;
        let id_of_simulation = create_queued_simulation(&database, id_of_variant).await;
        operations::transition_simulation(
            &database,
            id_of_simulation,
            EventOfSimulationLifecycle::RequestCancel,
            None,
        )
        .await
        .unwrap();
        operations::delete_simulation(&database, id_of_simulation)
            .await
            .unwrap();

        let coordinator = coordinator_with_worker(
            database,
            Arc::new(WorkerForCoordinatorTest::new(
                BehaviorOfTestWorker::Complete,
            )),
        );
        let (sender, mut receiver) = watch::channel(DirectiveOfSimulationWorker::Continue);
        coordinator.controls.lock().await.insert(
            id_of_simulation.to_string(),
            ControlOfSimulationWorker {
                sender,
                workers: HashMap::new(),
            },
        );

        let coordinator_for_removal = coordinator.clone();
        let task_of_removal = tokio::spawn(async move {
            receiver.changed().await.unwrap();
            coordinator_for_removal
                .remove_control(id_of_simulation)
                .await;
        });

        coordinator
            .cancel_and_wait_for_completion(id_of_simulation)
            .await
            .unwrap();
        task_of_removal.await.unwrap();
        assert!(
            !coordinator
                .controls
                .lock()
                .await
                .contains_key(&id_of_simulation.to_string())
        );
    }

    #[tokio::test]
    async fn queued_simulation_can_be_cancelled_and_waited_for_before_deletion() {
        let (_directory, database, id_of_variant) = database_with_variant().await;
        let id_of_simulation = create_queued_simulation(&database, id_of_variant).await;
        let worker = Arc::new(WorkerForCoordinatorTest::new(
            BehaviorOfTestWorker::Complete,
        ));
        let coordinator = coordinator_with_worker(database.clone(), worker);

        coordinator
            .cancel_and_wait_for_completion(id_of_simulation)
            .await
            .unwrap();

        let simulation = operations::get_simulation(&database, id_of_simulation)
            .await
            .unwrap();
        assert_eq!(simulation.status(), StatusOfSimulation::Cancelled);
        assert_eq!(
            operations::list_queued_simulations(&database)
                .await
                .unwrap()
                .len(),
            0
        );
        operations::delete_simulation(&database, id_of_simulation)
            .await
            .unwrap();
        assert!(
            operations::get_simulation(&database, id_of_simulation)
                .await
                .is_err()
        );
    }

    #[tokio::test]
    async fn deleting_a_paused_simulation_signals_its_existing_control_before_waiting() {
        let (_directory, database, id_of_variant) = database_with_variant().await;
        let id_of_simulation = create_queued_simulation(&database, id_of_variant).await;
        operations::transition_simulation(
            &database,
            id_of_simulation,
            EventOfSimulationLifecycle::Start,
            None,
        )
        .await
        .unwrap();
        operations::transition_simulation(
            &database,
            id_of_simulation,
            EventOfSimulationLifecycle::RequestPause,
            None,
        )
        .await
        .unwrap();
        operations::transition_simulation(
            &database,
            id_of_simulation,
            EventOfSimulationLifecycle::AcknowledgePause,
            None,
        )
        .await
        .unwrap();

        let coordinator = coordinator_with_worker(
            database.clone(),
            Arc::new(WorkerForCoordinatorTest::new(
                BehaviorOfTestWorker::Complete,
            )),
        );
        let (sender, mut receiver) = watch::channel(DirectiveOfSimulationWorker::Continue);
        coordinator.controls.lock().await.insert(
            id_of_simulation.to_string(),
            ControlOfSimulationWorker {
                sender,
                workers: HashMap::new(),
            },
        );

        let coordinator_for_removal = coordinator.clone();
        tokio::spawn(async move {
            receiver.changed().await.unwrap();
            coordinator_for_removal
                .remove_control(id_of_simulation)
                .await;
        });

        coordinator
            .cancel_and_wait_for_completion(id_of_simulation)
            .await
            .unwrap();

        let simulation = operations::get_simulation(&database, id_of_simulation)
            .await
            .unwrap();
        assert_eq!(simulation.status(), StatusOfSimulation::Cancelled);
    }

    #[tokio::test]
    async fn scheduler_runs_trials_sequentially_and_persists_each_result_and_summary() {
        let (_directory, database, id_of_variant) = database_with_variant().await;
        let id_of_simulation = create_queued_simulation(&database, id_of_variant).await;
        let worker = Arc::new(WorkerForCoordinatorTest::new(
            BehaviorOfTestWorker::Complete,
        ));
        let coordinator = coordinator_with_worker(database.clone(), Arc::clone(&worker));

        coordinator.start_scheduler();
        wait_for_status(&database, id_of_simulation, StatusOfSimulation::Completed).await;

        let trials = operations::list_trials_of_simulation(&database, id_of_simulation)
            .await
            .unwrap();
        let summary = operations::get_simulation_summary(&database, id_of_simulation)
            .await
            .unwrap();
        assert_eq!(worker.count_of_calls.load(Ordering::SeqCst), 3);
        assert!(
            trials
                .iter()
                .all(|trial| trial.status() == StatusOfTrial::Completed)
        );
        let id_of_worker = trials[0].worker_id().unwrap();
        assert!(
            trials
                .iter()
                .all(|trial| trial.worker_id() == Some(id_of_worker))
        );
        assert!(trials.iter().all(|trial| trial.result().is_some()));
        assert_eq!(summary.count_of_completed_trials, 3);
        assert_eq!(summary.count_of_pending_trials, 0);
    }

    #[tokio::test]
    async fn dispatcher_runs_trials_on_distinct_workers_and_replenishes_freed_capacity() {
        let (_directory, database, id_of_variant) = database_with_variant().await;
        let id_of_simulation = create_queued_simulation(&database, id_of_variant).await;
        let workers = Arc::new(Mutex::new(Vec::<Arc<WorkerForCoordinatorTest>>::new()));
        let workers_for_factory = Arc::clone(&workers);
        let factory: Arc<FactoryOfLudiiTrialWorker> = Arc::new(move || {
            let worker = Arc::new(WorkerForCoordinatorTest::new(
                BehaviorOfTestWorker::GateFirstTrial,
            ));
            workers_for_factory
                .lock()
                .unwrap()
                .push(Arc::clone(&worker));
            let worker: Arc<dyn WorkerOfLudiiTrialExecution> = worker;
            Ok(worker)
        });
        let coordinator =
            CoordinatorOfSimulations::with_worker_pool_capacity(database.clone(), factory, 2);

        coordinator.start_scheduler();
        tokio::time::timeout(Duration::from_secs(5), async {
            loop {
                if workers.lock().unwrap().len() == 2 {
                    break;
                }
                tokio::task::yield_now().await;
            }
        })
        .await
        .expect("the dispatcher did not acquire two distinct workers");

        let (first_worker, second_worker) = {
            let workers = workers.lock().unwrap();
            (Arc::clone(&workers[0]), Arc::clone(&workers[1]))
        };
        first_worker.wait_for_call(1).await;
        second_worker.wait_for_call(1).await;

        let trials_while_both_workers_are_blocked =
            operations::list_trials_of_simulation(&database, id_of_simulation)
                .await
                .unwrap();
        assert_eq!(
            trials_while_both_workers_are_blocked
                .iter()
                .filter(|trial| trial.status() == StatusOfTrial::Running)
                .count(),
            2,
            "two trial requests must be in flight concurrently",
        );
        assert_eq!(
            trials_while_both_workers_are_blocked
                .iter()
                .filter(|trial| trial.status() == StatusOfTrial::Pending)
                .count(),
            1,
        );
        let first_worker_id = trials_while_both_workers_are_blocked[0]
            .worker_id()
            .unwrap()
            .to_owned();
        let second_worker_id = trials_while_both_workers_are_blocked[1]
            .worker_id()
            .unwrap()
            .to_owned();
        assert_ne!(first_worker_id, second_worker_id);

        // Complete trial 2 first. The dispatcher should immediately reuse the freed
        // second worker for trial 3 while trial 1 remains blocked on worker 1.
        second_worker.release();
        tokio::time::timeout(Duration::from_secs(5), async {
            loop {
                let trials = operations::list_trials_of_simulation(&database, id_of_simulation)
                    .await
                    .unwrap();
                if trials[1].status() == StatusOfTrial::Completed {
                    assert_eq!(trials[0].status(), StatusOfTrial::Running);
                    break;
                }
                tokio::task::yield_now().await;
            }
        })
        .await
        .expect("trial 2 did not complete before trial 1");
        second_worker.wait_for_call(2).await;

        first_worker.release();
        wait_for_status(&database, id_of_simulation, StatusOfSimulation::Completed).await;

        let trials = operations::list_trials_of_simulation(&database, id_of_simulation)
            .await
            .unwrap();
        assert!(
            trials
                .iter()
                .all(|trial| trial.status() == StatusOfTrial::Completed)
        );
        assert_eq!(trials[2].worker_id(), Some(second_worker_id.as_str()));
        assert_eq!(
            first_worker.count_of_calls.load(Ordering::SeqCst)
                + second_worker.count_of_calls.load(Ordering::SeqCst),
            3,
        );
        assert_eq!(first_worker.count_of_calls.load(Ordering::SeqCst), 1);
        assert_eq!(second_worker.count_of_calls.load(Ordering::SeqCst), 2);
    }

    #[tokio::test]
    async fn pause_drains_every_in_flight_trial_before_releasing_the_simulation_lease() {
        let (_directory, database, id_of_variant) = database_with_variant().await;
        let id_of_simulation = create_queued_simulation(&database, id_of_variant).await;
        let workers = Arc::new(Mutex::new(Vec::<Arc<WorkerForCoordinatorTest>>::new()));
        let workers_for_factory = Arc::clone(&workers);
        let factory: Arc<FactoryOfLudiiTrialWorker> = Arc::new(move || {
            let worker = Arc::new(WorkerForCoordinatorTest::new(
                BehaviorOfTestWorker::GateFirstTrial,
            ));
            workers_for_factory
                .lock()
                .unwrap()
                .push(Arc::clone(&worker));
            let worker: Arc<dyn WorkerOfLudiiTrialExecution> = worker;
            Ok(worker)
        });
        let coordinator =
            CoordinatorOfSimulations::with_worker_pool_capacity(database.clone(), factory, 2);

        coordinator.start_scheduler();
        tokio::time::timeout(Duration::from_secs(5), async {
            loop {
                if workers.lock().unwrap().len() == 2 {
                    break;
                }
                tokio::task::yield_now().await;
            }
        })
        .await
        .expect("two workers were not started");
        let (first_worker, second_worker) = {
            let workers = workers.lock().unwrap();
            (Arc::clone(&workers[0]), Arc::clone(&workers[1]))
        };
        first_worker.wait_for_call(1).await;
        second_worker.wait_for_call(1).await;

        coordinator.pause(id_of_simulation).await.unwrap();
        wait_for_status(&database, id_of_simulation, StatusOfSimulation::Pausing).await;
        assert_eq!(
            operations::get_simulation_queue_status(&database)
                .await
                .unwrap()
                .id_of_active_simulation,
            Some(id_of_simulation),
            "the execution lease must remain held while in-flight trials drain",
        );

        second_worker.release();
        tokio::time::timeout(Duration::from_secs(5), async {
            loop {
                let trials = operations::list_trials_of_simulation(&database, id_of_simulation)
                    .await
                    .unwrap();
                if trials[1].status() == StatusOfTrial::Completed {
                    assert_eq!(trials[0].status(), StatusOfTrial::Running);
                    break;
                }
                tokio::task::yield_now().await;
            }
        })
        .await
        .expect("the second trial did not finish while the first remained active");
        assert_eq!(
            operations::get_simulation(&database, id_of_simulation)
                .await
                .unwrap()
                .status(),
            StatusOfSimulation::Pausing,
        );

        first_worker.release();
        wait_for_status(&database, id_of_simulation, StatusOfSimulation::Paused).await;
        let trials = operations::list_trials_of_simulation(&database, id_of_simulation)
            .await
            .unwrap();
        assert_eq!(trials[0].status(), StatusOfTrial::Completed);
        assert_eq!(trials[1].status(), StatusOfTrial::Completed);
        assert_eq!(trials[2].status(), StatusOfTrial::Pending);
        assert_eq!(
            operations::get_simulation_queue_status(&database)
                .await
                .unwrap()
                .id_of_active_simulation,
            None,
        );
    }

    #[tokio::test]
    async fn cancel_terminates_all_workers_with_in_flight_trials() {
        let (_directory, database, id_of_variant) = database_with_variant().await;
        let id_of_simulation = create_queued_simulation(&database, id_of_variant).await;
        let workers = Arc::new(Mutex::new(Vec::<Arc<WorkerForCoordinatorTest>>::new()));
        let workers_for_factory = Arc::clone(&workers);
        let factory: Arc<FactoryOfLudiiTrialWorker> = Arc::new(move || {
            let worker = Arc::new(WorkerForCoordinatorTest::new(
                BehaviorOfTestWorker::GateFirstTrial,
            ));
            workers_for_factory
                .lock()
                .unwrap()
                .push(Arc::clone(&worker));
            let worker: Arc<dyn WorkerOfLudiiTrialExecution> = worker;
            Ok(worker)
        });
        let coordinator =
            CoordinatorOfSimulations::with_worker_pool_capacity(database.clone(), factory, 2);

        coordinator.start_scheduler();
        tokio::time::timeout(Duration::from_secs(5), async {
            loop {
                if workers.lock().unwrap().len() == 2 {
                    break;
                }
                tokio::task::yield_now().await;
            }
        })
        .await
        .expect("two workers were not started");
        let (first_worker, second_worker) = {
            let workers = workers.lock().unwrap();
            (Arc::clone(&workers[0]), Arc::clone(&workers[1]))
        };
        first_worker.wait_for_call(1).await;
        second_worker.wait_for_call(1).await;

        coordinator.cancel(id_of_simulation).await.unwrap();
        wait_for_status(&database, id_of_simulation, StatusOfSimulation::Cancelled).await;

        let trials = operations::list_trials_of_simulation(&database, id_of_simulation)
            .await
            .unwrap();
        assert_eq!(trials[0].status(), StatusOfTrial::Cancelled);
        assert_eq!(trials[1].status(), StatusOfTrial::Cancelled);
        assert_eq!(trials[2].status(), StatusOfTrial::Skipped);
        assert!(first_worker.ping().is_err());
        assert!(second_worker.ping().is_err());
    }

    #[tokio::test]
    async fn stop_drains_every_in_flight_trial_before_skipping_pending_trials() {
        let (_directory, database, id_of_variant) = database_with_variant().await;
        let id_of_simulation = create_queued_simulation(&database, id_of_variant).await;
        let workers = Arc::new(Mutex::new(Vec::<Arc<WorkerForCoordinatorTest>>::new()));
        let workers_for_factory = Arc::clone(&workers);
        let factory: Arc<FactoryOfLudiiTrialWorker> = Arc::new(move || {
            let worker = Arc::new(WorkerForCoordinatorTest::new(
                BehaviorOfTestWorker::GateFirstTrial,
            ));
            workers_for_factory
                .lock()
                .unwrap()
                .push(Arc::clone(&worker));
            let worker: Arc<dyn WorkerOfLudiiTrialExecution> = worker;
            Ok(worker)
        });
        let coordinator =
            CoordinatorOfSimulations::with_worker_pool_capacity(database.clone(), factory, 2);

        coordinator.start_scheduler();
        tokio::time::timeout(Duration::from_secs(5), async {
            loop {
                if workers.lock().unwrap().len() == 2 {
                    break;
                }
                tokio::task::yield_now().await;
            }
        })
        .await
        .expect("two workers were not started");
        let (first_worker, second_worker) = {
            let workers = workers.lock().unwrap();
            (Arc::clone(&workers[0]), Arc::clone(&workers[1]))
        };
        first_worker.wait_for_call(1).await;
        second_worker.wait_for_call(1).await;

        coordinator.stop(id_of_simulation).await.unwrap();
        wait_for_status(&database, id_of_simulation, StatusOfSimulation::Stopping).await;
        assert_eq!(
            operations::get_simulation_queue_status(&database)
                .await
                .unwrap()
                .id_of_active_simulation,
            Some(id_of_simulation),
            "the execution lease must remain held while active trials drain",
        );

        second_worker.release();
        tokio::time::timeout(Duration::from_secs(5), async {
            loop {
                let trials = operations::list_trials_of_simulation(&database, id_of_simulation)
                    .await
                    .unwrap();
                if trials[1].status() == StatusOfTrial::Completed {
                    assert_eq!(trials[0].status(), StatusOfTrial::Running);
                    assert_eq!(trials[2].status(), StatusOfTrial::Pending);
                    break;
                }
                tokio::task::yield_now().await;
            }
        })
        .await
        .expect("the second trial did not finish while the first remained active");
        assert_eq!(
            operations::get_simulation(&database, id_of_simulation)
                .await
                .unwrap()
                .status(),
            StatusOfSimulation::Stopping,
        );

        first_worker.release();
        wait_for_status(&database, id_of_simulation, StatusOfSimulation::Stopped).await;
        let trials = operations::list_trials_of_simulation(&database, id_of_simulation)
            .await
            .unwrap();
        assert_eq!(trials[0].status(), StatusOfTrial::Completed);
        assert_eq!(trials[1].status(), StatusOfTrial::Completed);
        assert_eq!(trials[2].status(), StatusOfTrial::Skipped);
        assert_eq!(
            operations::get_simulation_queue_status(&database)
                .await
                .unwrap()
                .id_of_active_simulation,
            None,
        );
    }

    #[tokio::test]
    async fn a_failed_trial_stops_dispatch_but_drains_and_preserves_other_active_results() {
        let (_directory, database, id_of_variant) = database_with_variant().await;
        let id_of_simulation = create_queued_simulation(&database, id_of_variant).await;
        let workers = Arc::new(Mutex::new(Vec::<Arc<WorkerForCoordinatorTest>>::new()));
        let workers_for_factory = Arc::clone(&workers);
        let count_of_created_workers = Arc::new(AtomicUsize::new(0));
        let count_for_factory = Arc::clone(&count_of_created_workers);
        let factory: Arc<FactoryOfLudiiTrialWorker> = Arc::new(move || {
            let worker_number = count_for_factory.fetch_add(1, Ordering::SeqCst);
            let behavior = if worker_number == 0 {
                BehaviorOfTestWorker::FailFirstTrial
            } else {
                BehaviorOfTestWorker::GateFirstTrial
            };
            let worker = Arc::new(WorkerForCoordinatorTest::new(behavior));
            workers_for_factory
                .lock()
                .unwrap()
                .push(Arc::clone(&worker));
            let worker: Arc<dyn WorkerOfLudiiTrialExecution> = worker;
            Ok(worker)
        });
        let coordinator =
            CoordinatorOfSimulations::with_worker_pool_capacity(database.clone(), factory, 2);

        coordinator.start_scheduler();
        tokio::time::timeout(Duration::from_secs(5), async {
            loop {
                if workers.lock().unwrap().len() == 2 {
                    break;
                }
                tokio::task::yield_now().await;
            }
        })
        .await
        .expect("two workers were not started");
        let (failing_worker, draining_worker) = {
            let workers = workers.lock().unwrap();
            (Arc::clone(&workers[0]), Arc::clone(&workers[1]))
        };
        failing_worker.wait_for_call(1).await;
        draining_worker.wait_for_call(1).await;

        tokio::time::timeout(Duration::from_secs(5), async {
            loop {
                let trials = operations::list_trials_of_simulation(&database, id_of_simulation)
                    .await
                    .unwrap();
                if trials[0].status() == StatusOfTrial::Failed {
                    assert_eq!(trials[1].status(), StatusOfTrial::Running);
                    assert_eq!(trials[2].status(), StatusOfTrial::Pending);
                    assert_eq!(
                        operations::get_simulation(&database, id_of_simulation)
                            .await
                            .unwrap()
                            .status(),
                        StatusOfSimulation::Running,
                        "the simulation must wait for other already-running trials to drain",
                    );
                    break;
                }
                tokio::task::yield_now().await;
            }
        })
        .await
        .expect("the first trial did not fail while the second remained active");

        draining_worker.release();
        wait_for_status(&database, id_of_simulation, StatusOfSimulation::Failed).await;
        let trials = operations::list_trials_of_simulation(&database, id_of_simulation)
            .await
            .unwrap();
        assert_eq!(trials[0].status(), StatusOfTrial::Failed);
        assert_eq!(trials[1].status(), StatusOfTrial::Completed);
        assert!(
            trials[1].result().is_some(),
            "the drained result must be preserved"
        );
        assert_eq!(trials[2].status(), StatusOfTrial::Skipped);
    }

    #[tokio::test]
    async fn cancelling_a_simulation_does_not_terminate_idle_pool_workers() {
        let (_directory, database, id_of_variant) = database_with_variant().await;
        let id_of_simulation =
            create_queued_simulation_with_trial_count(&database, id_of_variant, 1).await;
        let workers = Arc::new(Mutex::new(Vec::<Arc<WorkerForCoordinatorTest>>::new()));
        let workers_for_factory = Arc::clone(&workers);
        let factory: Arc<FactoryOfLudiiTrialWorker> = Arc::new(move || {
            let worker = Arc::new(WorkerForCoordinatorTest::new(
                BehaviorOfTestWorker::GateFirstTrial,
            ));
            workers_for_factory
                .lock()
                .unwrap()
                .push(Arc::clone(&worker));
            let worker: Arc<dyn WorkerOfLudiiTrialExecution> = worker;
            Ok(worker)
        });
        let coordinator =
            CoordinatorOfSimulations::with_worker_pool_capacity(database.clone(), factory, 3);

        // Prewarm all workers and return them idle. This simulation needs only one,
        // so cancellation must leave the two unused processes healthy.
        let mut leases = Vec::new();
        for _ in 0..3 {
            leases.push(coordinator.worker_pool.acquire().await.unwrap());
        }
        assert_eq!(workers.lock().unwrap().len(), 3);
        drop(leases);

        coordinator.start_scheduler();
        tokio::time::timeout(Duration::from_secs(5), async {
            loop {
                if workers
                    .lock()
                    .unwrap()
                    .iter()
                    .any(|worker| worker.count_of_calls.load(Ordering::SeqCst) == 1)
                {
                    break;
                }
                tokio::task::yield_now().await;
            }
        })
        .await
        .expect("the simulation did not acquire a worker");
        let active_index = workers
            .lock()
            .unwrap()
            .iter()
            .position(|worker| worker.count_of_calls.load(Ordering::SeqCst) == 1)
            .unwrap();

        coordinator.cancel(id_of_simulation).await.unwrap();
        wait_for_status(&database, id_of_simulation, StatusOfSimulation::Cancelled).await;

        let workers = workers.lock().unwrap();
        assert!(workers[active_index].ping().is_err());
        assert!(
            workers
                .iter()
                .enumerate()
                .filter(|(index, _)| *index != active_index)
                .all(|(_, worker)| worker.ping().is_ok())
        );
    }

    #[tokio::test]
    async fn a_stop_request_wins_over_a_failure_returned_by_an_active_trial() {
        let (_directory, database, id_of_variant) = database_with_variant().await;
        let id_of_simulation = create_queued_simulation(&database, id_of_variant).await;
        let worker = Arc::new(WorkerForCoordinatorTest::new(
            BehaviorOfTestWorker::ReturnFailureAfterRelease,
        ));
        let coordinator = coordinator_with_worker(database.clone(), Arc::clone(&worker));

        coordinator.start_scheduler();
        worker.wait_for_call(1).await;
        coordinator.stop(id_of_simulation).await.unwrap();
        wait_for_status(&database, id_of_simulation, StatusOfSimulation::Stopping).await;
        worker.release();
        wait_for_status(&database, id_of_simulation, StatusOfSimulation::Stopped).await;

        let trials = operations::list_trials_of_simulation(&database, id_of_simulation)
            .await
            .unwrap();
        assert_eq!(trials[0].status(), StatusOfTrial::Failed);
        assert!(
            trials[1..]
                .iter()
                .all(|trial| trial.status() == StatusOfTrial::Skipped)
        );
    }

    #[tokio::test]
    async fn cancellation_can_escalate_a_stop_while_trials_are_draining() {
        let (_directory, database, id_of_variant) = database_with_variant().await;
        let id_of_simulation = create_queued_simulation(&database, id_of_variant).await;
        let worker = Arc::new(WorkerForCoordinatorTest::new(
            BehaviorOfTestWorker::ReturnCompletedOnShutdown,
        ));
        let coordinator = coordinator_with_worker(database.clone(), Arc::clone(&worker));

        coordinator.start_scheduler();
        worker.wait_for_call(1).await;
        coordinator.stop(id_of_simulation).await.unwrap();
        wait_for_status(&database, id_of_simulation, StatusOfSimulation::Stopping).await;
        coordinator.cancel(id_of_simulation).await.unwrap();
        wait_for_status(&database, id_of_simulation, StatusOfSimulation::Cancelled).await;

        let trials = operations::list_trials_of_simulation(&database, id_of_simulation)
            .await
            .unwrap();
        assert_eq!(trials[0].status(), StatusOfTrial::Cancelled);
        assert!(trials[0].result().is_none());
        assert_eq!(trials[1].status(), StatusOfTrial::Skipped);
        assert_eq!(trials[2].status(), StatusOfTrial::Skipped);
        assert!(worker.ping().is_err());
    }

    #[tokio::test]
    async fn cancellation_wins_over_an_agent_failure_returned_during_worker_shutdown() {
        let (_directory, database, id_of_variant) = database_with_variant().await;
        let id_of_simulation = create_queued_simulation(&database, id_of_variant).await;
        let worker = Arc::new(WorkerForCoordinatorTest::new(
            BehaviorOfTestWorker::ReturnFailureOnShutdown,
        ));
        let coordinator = coordinator_with_worker(database.clone(), Arc::clone(&worker));

        coordinator.start_scheduler();
        worker.wait_for_call(1).await;
        coordinator.cancel(id_of_simulation).await.unwrap();
        wait_for_status(&database, id_of_simulation, StatusOfSimulation::Cancelled).await;

        let trials = operations::list_trials_of_simulation(&database, id_of_simulation)
            .await
            .unwrap();
        assert_eq!(trials[0].status(), StatusOfTrial::Cancelled);
        assert!(trials[0].result().is_none());
        assert!(
            trials[1..]
                .iter()
                .all(|trial| trial.status() == StatusOfTrial::Skipped)
        );
    }

    #[tokio::test]
    async fn cancellation_wins_over_a_completed_result_returned_during_worker_shutdown() {
        let (_directory, database, id_of_variant) = database_with_variant().await;
        let id_of_simulation = create_queued_simulation(&database, id_of_variant).await;
        let worker = Arc::new(WorkerForCoordinatorTest::new(
            BehaviorOfTestWorker::ReturnCompletedOnShutdown,
        ));
        let coordinator = coordinator_with_worker(database.clone(), Arc::clone(&worker));

        coordinator.start_scheduler();
        worker.wait_for_call(1).await;
        coordinator.cancel(id_of_simulation).await.unwrap();
        wait_for_status(&database, id_of_simulation, StatusOfSimulation::Cancelled).await;

        let trials = operations::list_trials_of_simulation(&database, id_of_simulation)
            .await
            .unwrap();
        assert_eq!(trials[0].status(), StatusOfTrial::Cancelled);
        assert!(trials[0].result().is_none());
        assert!(
            worker.ping().is_err(),
            "a worker terminated by cancellation must be retired"
        );
        assert!(
            trials[1..]
                .iter()
                .all(|trial| trial.status() == StatusOfTrial::Skipped)
        );
    }

    #[tokio::test]
    async fn a_paused_simulation_does_not_block_the_next_simulation_from_running() {
        let (_directory, database, id_of_variant) = database_with_variant().await;
        let id_of_first_simulation = create_queued_simulation(&database, id_of_variant).await;
        let id_of_second_simulation = create_queued_simulation(&database, id_of_variant).await;
        let workers = Arc::new(Mutex::new(Vec::<Arc<WorkerForCoordinatorTest>>::new()));
        let workers_for_factory = Arc::clone(&workers);
        let factory: Arc<FactoryOfLudiiTrialWorker> = Arc::new(move || {
            let behavior = if workers_for_factory.lock().unwrap().is_empty() {
                BehaviorOfTestWorker::GateFirstTrial
            } else {
                BehaviorOfTestWorker::Complete
            };
            let worker = Arc::new(WorkerForCoordinatorTest::new(behavior));
            workers_for_factory
                .lock()
                .unwrap()
                .push(Arc::clone(&worker));
            let worker: Arc<dyn WorkerOfLudiiTrialExecution> = worker;
            Ok(worker)
        });
        let coordinator = CoordinatorOfSimulations::with_worker_factory(database.clone(), factory);

        coordinator.start_scheduler();
        tokio::time::timeout(Duration::from_secs(5), async {
            loop {
                if !workers.lock().unwrap().is_empty() {
                    break;
                }
                tokio::task::yield_now().await;
            }
        })
        .await
        .expect("the first simulation worker was not created");
        let first_worker = Arc::clone(&workers.lock().unwrap()[0]);
        first_worker.wait_for_call(1).await;
        coordinator.pause(id_of_first_simulation).await.unwrap();
        first_worker.release();
        wait_for_status(
            &database,
            id_of_first_simulation,
            StatusOfSimulation::Paused,
        )
        .await;

        first_worker.wait_for_call(4).await;
        wait_for_status(
            &database,
            id_of_second_simulation,
            StatusOfSimulation::Completed,
        )
        .await;
        assert_eq!(
            operations::get_simulation(&database, id_of_first_simulation)
                .await
                .unwrap()
                .status(),
            StatusOfSimulation::Paused,
        );

        coordinator.resume(id_of_first_simulation).await.unwrap();
        wait_for_status(
            &database,
            id_of_first_simulation,
            StatusOfSimulation::Completed,
        )
        .await;
        let workers = workers.lock().unwrap();
        assert_eq!(
            workers.len(),
            1,
            "healthy workers are reused across simulations"
        );
        assert_eq!(workers[0].count_of_calls.load(Ordering::SeqCst), 6);
    }

    #[tokio::test]
    async fn only_one_simulation_runs_at_a_time_and_the_scheduler_activates_fifo_successors() {
        let (_directory, database, id_of_variant) = database_with_variant().await;
        let id_of_first_simulation = create_queued_simulation(&database, id_of_variant).await;
        let id_of_second_simulation = create_queued_simulation(&database, id_of_variant).await;
        let workers = Arc::new(Mutex::new(Vec::<Arc<WorkerForCoordinatorTest>>::new()));
        let workers_for_factory = Arc::clone(&workers);
        let factory: Arc<FactoryOfLudiiTrialWorker> = Arc::new(move || {
            let behavior = if workers_for_factory.lock().unwrap().is_empty() {
                BehaviorOfTestWorker::GateFirstTrial
            } else {
                BehaviorOfTestWorker::Complete
            };
            let worker = Arc::new(WorkerForCoordinatorTest::new(behavior));
            workers_for_factory
                .lock()
                .unwrap()
                .push(Arc::clone(&worker));
            let worker: Arc<dyn WorkerOfLudiiTrialExecution> = worker;
            Ok(worker)
        });
        let coordinator = CoordinatorOfSimulations::with_worker_factory(database.clone(), factory);

        coordinator.start_scheduler();
        tokio::time::timeout(Duration::from_secs(5), async {
            while workers.lock().unwrap().is_empty() {
                tokio::task::yield_now().await;
            }
        })
        .await
        .expect("the first simulation worker was not created");
        let first_worker = Arc::clone(&workers.lock().unwrap()[0]);
        first_worker.wait_for_call(1).await;

        let first = operations::get_simulation(&database, id_of_first_simulation)
            .await
            .unwrap();
        let second = operations::get_simulation(&database, id_of_second_simulation)
            .await
            .unwrap();
        assert_eq!(first.status(), StatusOfSimulation::Running);
        assert_eq!(second.status(), StatusOfSimulation::Queued);

        first_worker.release();
        wait_for_status(
            &database,
            id_of_first_simulation,
            StatusOfSimulation::Completed,
        )
        .await;
        wait_for_status(
            &database,
            id_of_second_simulation,
            StatusOfSimulation::Completed,
        )
        .await;

        {
            let workers = workers.lock().unwrap();
            assert_eq!(workers.len(), 1);
            assert_eq!(workers[0].count_of_calls.load(Ordering::SeqCst), 6);
        }
        let queue_status = operations::get_simulation_queue_status(&database)
            .await
            .unwrap();
        assert_eq!(queue_status.id_of_active_simulation, None);
        assert_eq!(queue_status.count_of_queued_simulations, 0);
    }

    #[tokio::test]
    async fn pause_takes_effect_between_trials_and_resume_continues_pending_trials() {
        let (_directory, database, id_of_variant) = database_with_variant().await;
        let id_of_simulation = create_queued_simulation(&database, id_of_variant).await;
        let workers = Arc::new(Mutex::new(Vec::<Arc<WorkerForCoordinatorTest>>::new()));
        let workers_for_factory = Arc::clone(&workers);
        let factory: Arc<FactoryOfLudiiTrialWorker> = Arc::new(move || {
            let behavior = if workers_for_factory.lock().unwrap().is_empty() {
                BehaviorOfTestWorker::GateFirstTrial
            } else {
                BehaviorOfTestWorker::Complete
            };
            let worker = Arc::new(WorkerForCoordinatorTest::new(behavior));
            workers_for_factory
                .lock()
                .unwrap()
                .push(Arc::clone(&worker));
            let worker: Arc<dyn WorkerOfLudiiTrialExecution> = worker;
            Ok(worker)
        });
        let coordinator = CoordinatorOfSimulations::with_worker_factory(database.clone(), factory);

        coordinator.start_scheduler();
        tokio::time::timeout(Duration::from_secs(5), async {
            while workers.lock().unwrap().is_empty() {
                tokio::task::yield_now().await;
            }
        })
        .await
        .expect("the simulation worker was not created");
        let first_worker = Arc::clone(&workers.lock().unwrap()[0]);
        first_worker.wait_for_call(1).await;
        coordinator.pause(id_of_simulation).await.unwrap();
        first_worker.release();
        wait_for_status(&database, id_of_simulation, StatusOfSimulation::Paused).await;

        let paused_trials = operations::list_trials_of_simulation(&database, id_of_simulation)
            .await
            .unwrap();
        assert_eq!(paused_trials[0].status(), StatusOfTrial::Completed);
        assert!(
            paused_trials[1..]
                .iter()
                .all(|trial| trial.status() == StatusOfTrial::Pending)
        );
        assert_eq!(first_worker.count_of_calls.load(Ordering::SeqCst), 1);

        coordinator.resume(id_of_simulation).await.unwrap();
        wait_for_status(&database, id_of_simulation, StatusOfSimulation::Completed).await;
        let workers = workers.lock().unwrap();
        assert_eq!(workers.len(), 1);
        assert_eq!(workers[0].count_of_calls.load(Ordering::SeqCst), 3);
    }

    #[tokio::test]
    async fn stop_waits_for_the_active_trial_then_skips_the_remaining_trials() {
        let (_directory, database, id_of_variant) = database_with_variant().await;
        let id_of_simulation = create_queued_simulation(&database, id_of_variant).await;
        let worker = Arc::new(WorkerForCoordinatorTest::new(
            BehaviorOfTestWorker::GateFirstTrial,
        ));
        let coordinator = coordinator_with_worker(database.clone(), Arc::clone(&worker));

        coordinator.start_scheduler();
        worker.wait_for_call(1).await;
        coordinator.stop(id_of_simulation).await.unwrap();
        wait_for_status(&database, id_of_simulation, StatusOfSimulation::Stopping).await;
        worker.release();
        wait_for_status(&database, id_of_simulation, StatusOfSimulation::Stopped).await;

        let trials = operations::list_trials_of_simulation(&database, id_of_simulation)
            .await
            .unwrap();
        assert_eq!(worker.count_of_calls.load(Ordering::SeqCst), 1);
        assert_eq!(trials[0].status(), StatusOfTrial::Completed);
        assert!(
            trials[1..]
                .iter()
                .all(|trial| trial.status() == StatusOfTrial::Skipped)
        );
    }

    #[tokio::test]
    async fn cancel_terminates_the_active_worker_and_marks_only_the_active_trial_cancelled() {
        let (_directory, database, id_of_variant) = database_with_variant().await;
        let id_of_simulation = create_queued_simulation(&database, id_of_variant).await;
        let worker = Arc::new(WorkerForCoordinatorTest::new(
            BehaviorOfTestWorker::GateFirstTrial,
        ));
        let coordinator = coordinator_with_worker(database.clone(), Arc::clone(&worker));

        coordinator.start_scheduler();
        worker.wait_for_call(1).await;
        coordinator.cancel(id_of_simulation).await.unwrap();
        wait_for_status(&database, id_of_simulation, StatusOfSimulation::Cancelled).await;

        let trials = operations::list_trials_of_simulation(&database, id_of_simulation)
            .await
            .unwrap();
        assert_eq!(trials[0].status(), StatusOfTrial::Cancelled);
        assert!(trials[0].result().is_none());
        assert!(
            trials[1..]
                .iter()
                .all(|trial| trial.status() == StatusOfTrial::Skipped)
        );
    }

    #[tokio::test]
    async fn application_shutdown_joins_scheduler_after_cancelling_active_trials() {
        let (_directory, database, id_of_variant) = database_with_variant().await;
        let id_of_simulation = create_queued_simulation(&database, id_of_variant).await;
        let id_of_queued_simulation = create_queued_simulation(&database, id_of_variant).await;
        let workers = Arc::new(Mutex::new(Vec::<Arc<WorkerForCoordinatorTest>>::new()));
        let workers_for_factory = Arc::clone(&workers);
        let factory: Arc<FactoryOfLudiiTrialWorker> = Arc::new(move || {
            let worker = Arc::new(WorkerForCoordinatorTest::new(
                BehaviorOfTestWorker::GateFirstTrial,
            ));
            workers_for_factory
                .lock()
                .unwrap()
                .push(Arc::clone(&worker));
            let worker: Arc<dyn WorkerOfLudiiTrialExecution> = worker;
            Ok(worker)
        });
        let coordinator =
            CoordinatorOfSimulations::with_worker_pool_capacity(database.clone(), factory, 2);

        coordinator.start_scheduler();
        tokio::time::timeout(Duration::from_secs(5), async {
            loop {
                if workers.lock().unwrap().len() == 2 {
                    break;
                }
                tokio::task::yield_now().await;
            }
        })
        .await
        .expect("two workers were not started");
        let active_workers = workers.lock().unwrap().clone();
        for worker in &active_workers {
            worker.wait_for_call(1).await;
        }

        coordinator.shutdown_all().await;

        // shutdown_all must join the scheduler after all worker requests have
        // returned and all trial/simulation states have been persisted.
        let simulation = operations::get_simulation(&database, id_of_simulation)
            .await
            .unwrap();
        assert_eq!(simulation.status(), StatusOfSimulation::Cancelled);
        let trials = operations::list_trials_of_simulation(&database, id_of_simulation)
            .await
            .unwrap();
        assert_eq!(trials[0].status(), StatusOfTrial::Cancelled);
        assert_eq!(trials[1].status(), StatusOfTrial::Cancelled);
        assert_eq!(trials[2].status(), StatusOfTrial::Skipped);
        assert!(active_workers.iter().all(|worker| worker.ping().is_err()));
        assert_eq!(
            operations::get_simulation(&database, id_of_queued_simulation)
                .await
                .unwrap()
                .status(),
            StatusOfSimulation::Queued,
            "application shutdown must preserve simulations that never acquired the execution lease",
        );
        let queue_status = operations::get_simulation_queue_status(&database)
            .await
            .unwrap();
        assert_eq!(queue_status.id_of_active_simulation, None);
        assert_eq!(queue_status.count_of_queued_simulations, 1);
    }

    #[tokio::test]
    async fn worker_execution_failure_fails_the_simulation_and_skips_pending_trials() {
        let (_directory, database, id_of_variant) = database_with_variant().await;
        let id_of_simulation = create_queued_simulation(&database, id_of_variant).await;
        let worker = Arc::new(WorkerForCoordinatorTest::new(
            BehaviorOfTestWorker::FailFirstTrial,
        ));
        let coordinator = coordinator_with_worker(database.clone(), Arc::clone(&worker));

        coordinator.start_scheduler();
        wait_for_status(&database, id_of_simulation, StatusOfSimulation::Failed).await;

        let trials = operations::list_trials_of_simulation(&database, id_of_simulation)
            .await
            .unwrap();
        assert_eq!(trials[0].status(), StatusOfTrial::Failed);
        assert!(
            trials[1..]
                .iter()
                .all(|trial| trial.status() == StatusOfTrial::Skipped)
        );
    }

    #[tokio::test]
    async fn worker_transport_failure_fails_the_active_trial_and_skips_pending_trials() {
        let (_directory, database, id_of_variant) = database_with_variant().await;
        let id_of_simulation = create_queued_simulation(&database, id_of_variant).await;
        let worker = Arc::new(WorkerForCoordinatorTest::new(
            BehaviorOfTestWorker::TransportFailure,
        ));
        let coordinator = coordinator_with_worker(database.clone(), Arc::clone(&worker));

        coordinator.start_scheduler();
        wait_for_status(&database, id_of_simulation, StatusOfSimulation::Failed).await;

        let trials = operations::list_trials_of_simulation(&database, id_of_simulation)
            .await
            .unwrap();
        assert_eq!(worker.count_of_calls.load(Ordering::SeqCst), 1);
        assert_eq!(trials[0].status(), StatusOfTrial::Failed);
        assert!(
            trials[1..]
                .iter()
                .all(|trial| trial.status() == StatusOfTrial::Skipped)
        );
    }

    #[tokio::test]
    async fn a_transport_failed_worker_is_retired_and_replaced_for_the_next_queued_simulation() {
        let (_directory, database, id_of_variant) = database_with_variant().await;
        let id_of_first_simulation = create_queued_simulation(&database, id_of_variant).await;
        let id_of_second_simulation = create_queued_simulation(&database, id_of_variant).await;
        let workers = Arc::new(Mutex::new(Vec::<Arc<WorkerForCoordinatorTest>>::new()));
        let workers_for_factory = Arc::clone(&workers);
        let count_of_created_workers = Arc::new(AtomicUsize::new(0));
        let count_for_factory = Arc::clone(&count_of_created_workers);
        let factory: Arc<FactoryOfLudiiTrialWorker> = Arc::new(move || {
            let index = count_for_factory.fetch_add(1, Ordering::SeqCst);
            let behavior = if index == 0 {
                BehaviorOfTestWorker::TransportFailure
            } else {
                BehaviorOfTestWorker::Complete
            };
            let worker = Arc::new(WorkerForCoordinatorTest::new(behavior));
            workers_for_factory
                .lock()
                .unwrap()
                .push(Arc::clone(&worker));
            let worker: Arc<dyn WorkerOfLudiiTrialExecution> = worker;
            Ok(worker)
        });
        let coordinator = CoordinatorOfSimulations::with_worker_factory(database.clone(), factory);

        coordinator.start_scheduler();
        wait_for_status(
            &database,
            id_of_first_simulation,
            StatusOfSimulation::Failed,
        )
        .await;
        wait_for_status(
            &database,
            id_of_second_simulation,
            StatusOfSimulation::Completed,
        )
        .await;

        assert_eq!(count_of_created_workers.load(Ordering::SeqCst), 2);
        let workers = workers.lock().unwrap();
        assert_eq!(workers.len(), 2);
        assert_eq!(workers[0].count_of_calls.load(Ordering::SeqCst), 1);
        assert_eq!(workers[1].count_of_calls.load(Ordering::SeqCst), 3);
        assert!(
            workers[0].ping().is_err(),
            "the failed worker must remain retired"
        );
        assert!(
            workers[1].ping().is_ok(),
            "the replacement worker remains healthy"
        );
    }

    #[tokio::test]
    async fn worker_startup_failure_fails_the_simulation_without_running_a_trial() {
        let (_directory, database, id_of_variant) = database_with_variant().await;
        let id_of_simulation = create_queued_simulation(&database, id_of_variant).await;
        let factory: Arc<FactoryOfLudiiTrialWorker> =
            Arc::new(|| Err("Java runtime unavailable".to_owned()));
        let coordinator = CoordinatorOfSimulations::with_worker_factory(database.clone(), factory);

        coordinator.start_scheduler();
        wait_for_status(&database, id_of_simulation, StatusOfSimulation::Failed).await;

        let trials = operations::list_trials_of_simulation(&database, id_of_simulation)
            .await
            .unwrap();
        assert!(
            trials
                .iter()
                .all(|trial| trial.status() == StatusOfTrial::Skipped)
        );
    }

    #[tokio::test]
    async fn a_failed_simulation_releases_the_lease_and_the_scheduler_runs_the_next_queued_simulation()
     {
        let (_directory, database, id_of_variant) = database_with_variant().await;
        let id_of_first_simulation = create_queued_simulation(&database, id_of_variant).await;
        let id_of_second_simulation = create_queued_simulation(&database, id_of_variant).await;
        let workers = Arc::new(Mutex::new(Vec::<Arc<WorkerForCoordinatorTest>>::new()));
        let workers_for_factory = Arc::clone(&workers);
        let count_of_created_workers = Arc::new(AtomicUsize::new(0));
        let count_for_factory = Arc::clone(&count_of_created_workers);
        let factory: Arc<FactoryOfLudiiTrialWorker> = Arc::new(move || {
            let index = count_for_factory.fetch_add(1, Ordering::SeqCst);
            let behavior = if index == 0 {
                BehaviorOfTestWorker::FailFirstTrial
            } else {
                BehaviorOfTestWorker::Complete
            };
            let worker = Arc::new(WorkerForCoordinatorTest::new(behavior));
            workers_for_factory
                .lock()
                .unwrap()
                .push(Arc::clone(&worker));
            let worker: Arc<dyn WorkerOfLudiiTrialExecution> = worker;
            Ok(worker)
        });
        let coordinator = CoordinatorOfSimulations::with_worker_factory(database.clone(), factory);

        coordinator.start_scheduler();
        wait_for_status(
            &database,
            id_of_first_simulation,
            StatusOfSimulation::Failed,
        )
        .await;
        wait_for_status(
            &database,
            id_of_second_simulation,
            StatusOfSimulation::Completed,
        )
        .await;

        assert_eq!(count_of_created_workers.load(Ordering::SeqCst), 1);
        assert_eq!(
            workers.lock().unwrap()[0]
                .count_of_calls
                .load(Ordering::SeqCst),
            4
        );
        let queue_status = operations::get_simulation_queue_status(&database)
            .await
            .unwrap();
        assert_eq!(queue_status.id_of_active_simulation, None);
        assert_eq!(queue_status.count_of_queued_simulations, 0);
    }

    #[tokio::test]
    async fn startup_recovery_releases_an_interrupted_lease_before_the_scheduler_resumes_the_queue()
    {
        let (_directory, database, id_of_variant) = database_with_variant().await;
        let id_of_interrupted_simulation = create_queued_simulation(&database, id_of_variant).await;
        let id_of_queued_simulation = create_queued_simulation(&database, id_of_variant).await;
        operations::transition_simulation(
            &database,
            id_of_interrupted_simulation,
            EventOfSimulationLifecycle::Start,
            None,
        )
        .await
        .unwrap();
        operations::start_trial(&database, id_of_interrupted_simulation, 1, None)
            .await
            .unwrap();

        let worker = Arc::new(WorkerForCoordinatorTest::new(
            BehaviorOfTestWorker::Complete,
        ));
        let coordinator = coordinator_with_worker(database.clone(), worker);
        coordinator.recover_interrupted().await.unwrap();
        coordinator.start_scheduler();

        wait_for_status(
            &database,
            id_of_interrupted_simulation,
            StatusOfSimulation::Failed,
        )
        .await;
        wait_for_status(
            &database,
            id_of_queued_simulation,
            StatusOfSimulation::Completed,
        )
        .await;

        let queue_status = operations::get_simulation_queue_status(&database)
            .await
            .unwrap();
        assert_eq!(queue_status.id_of_active_simulation, None);
        assert_eq!(queue_status.count_of_queued_simulations, 0);
    }

    #[tokio::test]
    async fn startup_recovery_honors_an_interrupted_stop_request() {
        let (_directory, database, id_of_variant) = database_with_variant().await;
        let id_of_simulation = create_queued_simulation(&database, id_of_variant).await;
        operations::transition_simulation(
            &database,
            id_of_simulation,
            EventOfSimulationLifecycle::Start,
            None,
        )
        .await
        .unwrap();
        operations::start_trial(&database, id_of_simulation, 1, Some("interrupted-worker-1"))
            .await
            .unwrap();
        operations::start_trial(&database, id_of_simulation, 2, Some("interrupted-worker-2"))
            .await
            .unwrap();
        operations::transition_simulation(
            &database,
            id_of_simulation,
            EventOfSimulationLifecycle::RequestStop,
            None,
        )
        .await
        .unwrap();
        let factory: Arc<FactoryOfLudiiTrialWorker> =
            Arc::new(|| Err("unused test worker factory".to_owned()));
        let coordinator = CoordinatorOfSimulations::with_worker_factory(database.clone(), factory);

        coordinator.recover_interrupted().await.unwrap();

        let simulation = operations::get_simulation(&database, id_of_simulation)
            .await
            .unwrap();
        let trials = operations::list_trials_of_simulation(&database, id_of_simulation)
            .await
            .unwrap();
        assert_eq!(simulation.status(), StatusOfSimulation::Stopped);
        assert_eq!(trials[0].status(), StatusOfTrial::Failed);
        assert_eq!(trials[0].worker_id(), Some("interrupted-worker-1"));
        assert_eq!(trials[1].status(), StatusOfTrial::Failed);
        assert_eq!(trials[1].worker_id(), Some("interrupted-worker-2"));
        assert_eq!(trials[2].status(), StatusOfTrial::Skipped);
        assert_eq!(
            operations::get_simulation_queue_status(&database)
                .await
                .unwrap()
                .id_of_active_simulation,
            None,
        );
    }

    #[tokio::test]
    async fn startup_recovery_marks_interrupted_execution_failed_and_skips_pending_trials() {
        let (_directory, database, id_of_variant) = database_with_variant().await;
        let id_of_simulation = create_queued_simulation(&database, id_of_variant).await;
        operations::transition_simulation(
            &database,
            id_of_simulation,
            EventOfSimulationLifecycle::Start,
            None,
        )
        .await
        .unwrap();
        operations::start_trial(&database, id_of_simulation, 1, Some("interrupted-worker-1"))
            .await
            .unwrap();
        operations::start_trial(&database, id_of_simulation, 2, Some("interrupted-worker-2"))
            .await
            .unwrap();
        let factory: Arc<FactoryOfLudiiTrialWorker> =
            Arc::new(|| Err("unused test worker factory".to_owned()));
        let coordinator = CoordinatorOfSimulations::with_worker_factory(database.clone(), factory);

        coordinator.recover_interrupted().await.unwrap();

        let simulation = operations::get_simulation(&database, id_of_simulation)
            .await
            .unwrap();
        let trials = operations::list_trials_of_simulation(&database, id_of_simulation)
            .await
            .unwrap();
        assert_eq!(simulation.status(), StatusOfSimulation::Failed);
        assert_eq!(trials[0].status(), StatusOfTrial::Failed);
        assert_eq!(trials[0].worker_id(), Some("interrupted-worker-1"));
        assert_eq!(trials[1].status(), StatusOfTrial::Failed);
        assert_eq!(trials[1].worker_id(), Some("interrupted-worker-2"));
        assert_eq!(trials[2].status(), StatusOfTrial::Skipped);
    }

    #[tokio::test]
    async fn startup_recovery_fails_an_interrupted_pause_without_retrying_active_trials() {
        let (_directory, database, id_of_variant) = database_with_variant().await;
        let id_of_simulation = create_queued_simulation(&database, id_of_variant).await;
        operations::transition_simulation(
            &database,
            id_of_simulation,
            EventOfSimulationLifecycle::Start,
            None,
        )
        .await
        .unwrap();
        operations::start_trial(&database, id_of_simulation, 1, Some("interrupted-worker-1"))
            .await
            .unwrap();
        operations::start_trial(&database, id_of_simulation, 2, Some("interrupted-worker-2"))
            .await
            .unwrap();
        operations::transition_simulation(
            &database,
            id_of_simulation,
            EventOfSimulationLifecycle::RequestPause,
            None,
        )
        .await
        .unwrap();
        let factory: Arc<FactoryOfLudiiTrialWorker> =
            Arc::new(|| Err("unused test worker factory".to_owned()));
        let coordinator = CoordinatorOfSimulations::with_worker_factory(database.clone(), factory);

        coordinator.recover_interrupted().await.unwrap();

        let simulation = operations::get_simulation(&database, id_of_simulation)
            .await
            .unwrap();
        let trials = operations::list_trials_of_simulation(&database, id_of_simulation)
            .await
            .unwrap();
        assert_eq!(simulation.status(), StatusOfSimulation::Failed);
        assert_eq!(trials[0].status(), StatusOfTrial::Failed);
        assert_eq!(trials[1].status(), StatusOfTrial::Failed);
        assert_eq!(trials[2].status(), StatusOfTrial::Skipped);
    }

    #[tokio::test]
    async fn startup_recovery_finishes_a_persisted_cancellation() {
        let (_directory, database, id_of_variant) = database_with_variant().await;
        let id_of_simulation = create_queued_simulation(&database, id_of_variant).await;
        operations::transition_simulation(
            &database,
            id_of_simulation,
            EventOfSimulationLifecycle::Start,
            None,
        )
        .await
        .unwrap();
        operations::start_trial(&database, id_of_simulation, 1, Some("interrupted-worker-1"))
            .await
            .unwrap();
        operations::start_trial(&database, id_of_simulation, 2, Some("interrupted-worker-2"))
            .await
            .unwrap();
        operations::transition_simulation(
            &database,
            id_of_simulation,
            EventOfSimulationLifecycle::RequestCancel,
            None,
        )
        .await
        .unwrap();
        let factory: Arc<FactoryOfLudiiTrialWorker> =
            Arc::new(|| Err("unused test worker factory".to_owned()));
        let coordinator = CoordinatorOfSimulations::with_worker_factory(database.clone(), factory);

        coordinator.recover_interrupted().await.unwrap();

        let simulation = operations::get_simulation(&database, id_of_simulation)
            .await
            .unwrap();
        let trials = operations::list_trials_of_simulation(&database, id_of_simulation)
            .await
            .unwrap();
        assert_eq!(simulation.status(), StatusOfSimulation::Cancelled);
        assert_eq!(trials[0].status(), StatusOfTrial::Cancelled);
        assert_eq!(trials[0].worker_id(), Some("interrupted-worker-1"));
        assert_eq!(trials[1].status(), StatusOfTrial::Cancelled);
        assert_eq!(trials[1].worker_id(), Some("interrupted-worker-2"));
        assert_eq!(trials[2].status(), StatusOfTrial::Skipped);
    }
}
