use std::{
    collections::HashMap,
    sync::{
        Arc,
        atomic::{AtomicBool, Ordering},
    },
};

use sqlx::SqlitePool;
use tokio::sync::{Mutex, Notify, watch};

use crate::{
    infrastructure::database_changes::{
        EventOfSimulationDataChanged, PublisherOfDatabaseChanges, ScopeOfSimulationDataChange,
    },
    integrations::{
        ludii::RuntimeOfLudii,
        ludii_simulation::{
            AgentForTrial, OutcomeOfLudiiTrialExecution, RequestToExecuteLudiiTrial,
            WorkerOfLudiiTrialExecution, execute_ludii_trial_on_blocking_pool_with_duration,
        },
    },
    shared::domain::ids::{IdOfProject, IdOfSimulation, IdOfTrialAttempt, IdOfVariant},
};

use super::{
    model::{
        ConfigurationOfSimulation, EventOfSimulationLifecycle, MappingOfPlayerToAgent,
        ResultOfTrial, StatusOfSimulation, StatusOfTrial, Trial,
    },
    operations::{self, ErrorOfSimulationOperation},
    persistence::ErrorOfSimulationPersistence,
    runtime_supervisor::{FactoryOfLudiiRuntime, SupervisorOfLudiiRuntime},
};

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum DirectiveOfSimulationWorker {
    Continue,
    Pause,
}

struct ControlOfSimulationWorker {
    sender: watch::Sender<DirectiveOfSimulationWorker>,
}

struct ControlOfSimulationScheduler {
    notification_of_work: Notify,
    notification_of_shutdown: Notify,
    notification_of_simulation_control_change: Notify,
    activation_lock: Mutex<()>,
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
            activation_lock: Mutex::new(()),
            is_started: AtomicBool::new(false),
            is_shutting_down: AtomicBool::new(false),
            task_of_scheduler: std::sync::Mutex::new(None),
        }
    }
}

/// Rust-owned scheduler. One Simulation is active at a time; its Trials share the
/// application-wide semaphore and supervised Ludii worker.
#[derive(Clone)]
pub struct CoordinatorOfSimulations {
    database: SqlitePool,
    database_changes: PublisherOfDatabaseChanges,
    runtime_supervisor: SupervisorOfLudiiRuntime,
    controls: Arc<Mutex<HashMap<String, ControlOfSimulationWorker>>>,
    scheduler: Arc<ControlOfSimulationScheduler>,
}

fn message_of_operation(error: ErrorOfSimulationOperation) -> String {
    error.to_string()
}

struct UpdateOfTrialExecution {
    id_of_simulation: IdOfSimulation,
    id_of_attempt: IdOfTrialAttempt,
    number_of_trial: u32,
    status: StatusOfTrial,
    result: Option<ResultOfTrial>,
    message_of_failure: Option<String>,
}

impl CoordinatorOfSimulations {
    pub fn new(
        runtime: RuntimeOfLudii,
        database: SqlitePool,
        database_changes: PublisherOfDatabaseChanges,
        execution_slot_capacity: usize,
    ) -> Self {
        let worker: Arc<dyn WorkerOfLudiiTrialExecution> = Arc::new(runtime);
        let worker_factory: Arc<FactoryOfLudiiRuntime> = Arc::new(move || Ok(Arc::clone(&worker)));
        Self::with_runtime_factory(
            database,
            worker_factory,
            execution_slot_capacity,
            database_changes,
        )
    }

    #[cfg(test)]
    fn with_worker_factory(
        database: SqlitePool,
        worker_factory: Arc<FactoryOfLudiiRuntime>,
    ) -> Self {
        Self::with_trial_slot_capacity(
            database,
            worker_factory,
            1,
            PublisherOfDatabaseChanges::without_application(),
        )
    }

    #[cfg(test)]
    fn with_trial_slot_capacity(
        database: SqlitePool,
        worker_factory: Arc<FactoryOfLudiiRuntime>,
        trial_slot_capacity: usize,
        database_changes: PublisherOfDatabaseChanges,
    ) -> Self {
        Self::with_runtime_factory(
            database,
            worker_factory,
            trial_slot_capacity,
            database_changes,
        )
    }

    fn with_runtime_factory(
        database: SqlitePool,
        runtime_factory: Arc<FactoryOfLudiiRuntime>,
        execution_slot_capacity: usize,
        database_changes: PublisherOfDatabaseChanges,
    ) -> Self {
        Self {
            database,
            database_changes,
            runtime_supervisor: SupervisorOfLudiiRuntime::new(
                runtime_factory,
                execution_slot_capacity,
            ),
            controls: Arc::new(Mutex::new(HashMap::new())),
            scheduler: Arc::new(ControlOfSimulationScheduler::new()),
        }
    }

    /// Concurrency ceiling derived from effective CPU parallelism and the user's
    /// optional lower preference.
    pub fn execution_slot_capacity(&self) -> usize {
        self.runtime_supervisor.execution_slot_capacity()
    }

    pub(super) async fn transition_simulation_and_publish(
        &self,
        id: IdOfSimulation,
        event: EventOfSimulationLifecycle,
        failure_message: Option<String>,
    ) -> Result<super::model::Simulation, ErrorOfSimulationOperation> {
        let result =
            operations::transition_simulation(&self.database, id, event, failure_message).await;
        if let Ok(simulation) = &result {
            let scopes = match event {
                EventOfSimulationLifecycle::Start
                | EventOfSimulationLifecycle::RequestPause
                | EventOfSimulationLifecycle::AcknowledgePause
                | EventOfSimulationLifecycle::Resume => vec![
                    ScopeOfSimulationDataChange::Queue,
                    ScopeOfSimulationDataChange::Simulation,
                ],
                EventOfSimulationLifecycle::Cancel => vec![
                    ScopeOfSimulationDataChange::Simulation,
                    ScopeOfSimulationDataChange::Trials,
                    ScopeOfSimulationDataChange::Summary,
                ],
                EventOfSimulationLifecycle::CancelForTeardown
                | EventOfSimulationLifecycle::Complete
                | EventOfSimulationLifecycle::Fail => vec![
                    ScopeOfSimulationDataChange::Queue,
                    ScopeOfSimulationDataChange::Simulation,
                    ScopeOfSimulationDataChange::Trials,
                    ScopeOfSimulationDataChange::Summary,
                ],
            };
            self.database_changes.publish_simulation_data_after_commit(
                EventOfSimulationDataChanged::new(
                    Some(simulation.id().to_string()),
                    Some(simulation.configuration().variant.id.to_string()),
                    scopes,
                ),
            );
        }
        result
    }

    pub(super) async fn claim_next_pending_trial(
        &self,
        id: IdOfSimulation,
        runtime_instance_id: &str,
    ) -> Result<Option<operations::ClaimOfTrial>, ErrorOfSimulationOperation> {
        operations::claim_next_pending_trial(&self.database, id, runtime_instance_id).await
    }

    async fn finish_trial(
        &self,
        update: UpdateOfTrialExecution,
    ) -> Result<(), ErrorOfSimulationOperation> {
        operations::finish_trial(
            &self.database,
            update.id_of_simulation,
            update.id_of_attempt,
            update.number_of_trial,
            update.status,
            update.result,
            update.message_of_failure,
        )
        .await
    }

    pub(super) async fn interrupt_trial(
        &self,
        id: IdOfSimulation,
        id_of_attempt: IdOfTrialAttempt,
        number_of_trial: u32,
        message_of_failure: &str,
    ) -> Result<(), ErrorOfSimulationOperation> {
        operations::interrupt_trial(
            &self.database,
            id,
            id_of_attempt,
            number_of_trial,
            message_of_failure,
        )
        .await
    }

    pub(super) async fn publish_progress(&self, id: IdOfSimulation) {
        let progress = match operations::get_simulation_progress(&self.database, id).await {
            Ok(progress) => progress,
            Err(error) => {
                tracing::warn!(simulation_id = %id, %error, "Could not read Simulation progress");
                return;
            }
        };
        self.database_changes.publish_simulation_progress(
            crate::infrastructure::database_changes::EventOfSimulationProgress {
                id_of_simulation: id.to_string(),
                status: progress.status,
                count_of_trials_requested: progress.count_of_trials_requested,
                count_of_pending_trials: progress.count_of_pending_trials,
                count_of_running_trials: progress.count_of_running_trials,
                count_of_completed_trials: progress.count_of_completed_trials,
                count_of_truncated_trials: progress.count_of_truncated_trials,
                count_of_cancelled_trials: progress.count_of_cancelled_trials,
                count_of_failed_trials: progress.count_of_failed_trials,
                count_of_skipped_trials: progress.count_of_skipped_trials,
            },
        );
    }

    pub(super) async fn activate_next_queued_simulation_and_publish(
        &self,
    ) -> Result<Option<IdOfSimulation>, ErrorOfSimulationOperation> {
        let result = operations::activate_next_queued_simulation(&self.database).await;
        if let Ok(Some(id_of_simulation)) = &result {
            let id_of_variant = operations::get_simulation(&self.database, *id_of_simulation)
                .await
                .ok()
                .map(|simulation| simulation.configuration().variant.id.to_string());
            self.database_changes.publish_simulation_data_after_commit(
                EventOfSimulationDataChanged::new(
                    Some(id_of_simulation.to_string()),
                    id_of_variant,
                    [
                        ScopeOfSimulationDataChange::Queue,
                        ScopeOfSimulationDataChange::Simulation,
                    ],
                ),
            );
        }
        result
    }
}

mod dispatch;
mod lifecycle;
mod scheduler;

#[cfg(test)]
mod tests;
