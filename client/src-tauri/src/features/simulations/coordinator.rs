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
    shared::domain::ids::{IdOfProject, IdOfSimulation, IdOfVariant},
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

fn message_of_operation(error: ErrorOfSimulationOperation) -> String {
    error.to_string()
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
}

mod dispatch;
mod lifecycle;
mod scheduler;

#[cfg(test)]
mod tests;
