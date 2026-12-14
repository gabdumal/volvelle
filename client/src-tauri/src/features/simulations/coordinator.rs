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
    infrastructure::{
        database_changes::{
            EventOfSimulationDataChanged, PublisherOfDatabaseChanges, ScopeOfSimulationDataChange,
        },
        jvm_memory::AdmissionOfJvmProcesses,
    },
    integrations::{
        ludii::RuntimeOfLudii,
        ludii_simulation::{
            AgentForTrial, OutcomeOfLudiiTrialExecution, RequestToExecuteLudiiTrial,
            WorkerOfLudiiTrialExecution, execute_ludii_trial_on_blocking_pool,
        },
    },
    shared::domain::ids::{IdOfProject, IdOfSimulation, IdOfTrialAttempt, IdOfVariant},
};

use super::{
    adaptive_admission::{PolicyOfAdaptiveTrialAdmission, ReasonOfAdaptiveTrialAdmissionChange},
    model::{
        ConfigurationOfSimulation, EventOfSimulationLifecycle, MappingOfPlayerToAgent,
        ResultOfTrial, StatusOfSimulation, StatusOfTrial, Trial, derive_seed_of_trial,
    },
    operations::{self, ErrorOfSimulationOperation},
    persistence::ErrorOfSimulationPersistence,
    worker_pool::{FactoryOfLudiiTrialWorker, PoolOfLudiiSimulationWorkers},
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

/// Rust-owned global scheduler. Exactly one simulation owns the persistent
/// execution lease. The active simulation fills the reusable JVM shard pool with
/// independently claimed Trials; a shard may serve several concurrent logical slots
/// only when both Rust and the Kotlin adapter classify the workload as shareable.
#[derive(Clone)]
pub struct CoordinatorOfSimulations {
    database: SqlitePool,
    database_changes: PublisherOfDatabaseChanges,
    worker_pool: PoolOfLudiiSimulationWorkers,
    controls: Arc<Mutex<HashMap<String, ControlOfSimulationWorker>>>,
    scheduler: Arc<ControlOfSimulationScheduler>,
    memory_admission: Option<AdmissionOfJvmProcesses>,
    adaptive_trial_admission: PolicyOfAdaptiveTrialAdmission,
}

fn message_of_operation(error: ErrorOfSimulationOperation) -> String {
    error.to_string()
}

struct UpdateOfTrialExecution {
    id_of_simulation: IdOfSimulation,
    id_of_variant: Option<IdOfVariant>,
    id_of_attempt: IdOfTrialAttempt,
    number_of_trial: u32,
    status: StatusOfTrial,
    result: Option<ResultOfTrial>,
    message_of_failure: Option<String>,
}

impl CoordinatorOfSimulations {
    pub fn new(
        application: AppHandle,
        database: SqlitePool,
        database_changes: PublisherOfDatabaseChanges,
        process_capacity: usize,
        slots_per_process: usize,
        execution_slot_capacity: usize,
        admission_of_jvm_processes: AdmissionOfJvmProcesses,
    ) -> Self {
        let application_for_worker = application.clone();
        let admission_for_worker = admission_of_jvm_processes.clone();
        let worker_factory: Arc<FactoryOfLudiiTrialWorker> = Arc::new(move || {
            RuntimeOfLudii::start_simulation_worker(
                &application_for_worker,
                admission_for_worker.clone(),
            )
            .map(|worker| Arc::new(worker) as Arc<dyn WorkerOfLudiiTrialExecution>)
        });
        Self::with_worker_pool_topology(
            database,
            worker_factory,
            process_capacity,
            slots_per_process,
            execution_slot_capacity,
            database_changes,
            Some(admission_of_jvm_processes),
        )
    }

    #[cfg(test)]
    fn with_worker_factory(
        database: SqlitePool,
        worker_factory: Arc<FactoryOfLudiiTrialWorker>,
    ) -> Self {
        // Keep lifecycle-focused fixtures deterministic and sequential. The dedicated
        // parallel-dispatch test opts into a multi-worker pool explicitly.
        Self::with_trial_slot_capacity(
            database,
            worker_factory,
            1,
            PublisherOfDatabaseChanges::without_application(),
            None,
        )
    }

    #[cfg(test)]
    fn with_trial_slot_capacity(
        database: SqlitePool,
        worker_factory: Arc<FactoryOfLudiiTrialWorker>,
        trial_slot_capacity: usize,
        database_changes: PublisherOfDatabaseChanges,
        memory_admission: Option<AdmissionOfJvmProcesses>,
    ) -> Self {
        Self::with_worker_pool_topology(
            database,
            worker_factory,
            trial_slot_capacity,
            1,
            trial_slot_capacity,
            database_changes,
            memory_admission,
        )
    }

    fn with_worker_pool_topology(
        database: SqlitePool,
        worker_factory: Arc<FactoryOfLudiiTrialWorker>,
        process_capacity: usize,
        slots_per_process: usize,
        execution_slot_capacity: usize,
        database_changes: PublisherOfDatabaseChanges,
        memory_admission: Option<AdmissionOfJvmProcesses>,
    ) -> Self {
        let minimum_available_memory_bytes = memory_admission.as_ref().and_then(|admission| {
            admission
                .plan()
                .system_application_reserve_bytes
                .map(|reserve| {
                    reserve.saturating_add(admission.plan().reservation_per_process_bytes)
                })
        });
        let adaptive_trial_admission = PolicyOfAdaptiveTrialAdmission::new(
            execution_slot_capacity,
            minimum_available_memory_bytes,
        );

        Self {
            database,
            database_changes,
            worker_pool: PoolOfLudiiSimulationWorkers::new_with_topology(
                worker_factory,
                process_capacity,
                slots_per_process,
                execution_slot_capacity,
            ),
            controls: Arc::new(Mutex::new(HashMap::new())),
            scheduler: Arc::new(ControlOfSimulationScheduler::new()),
            memory_admission,
            adaptive_trial_admission,
        }
    }

    /// Maximum global Trial concurrency configured for the current application session.
    /// This is the immutable upper bound; runtime resource pressure may temporarily lower
    /// the number of Trials that the coordinator is allowed to admit.
    pub fn execution_slot_capacity(&self) -> usize {
        self.worker_pool.execution_slot_capacity()
    }

    /// Current resource-admitted Trial limit, never greater than the startup capacity.
    pub fn effective_execution_slot_capacity(&self) -> usize {
        self.adaptive_trial_admission.current_capacity()
    }

    /// Feeds a memory sample into the adaptive admission controller. Unknown samples do not
    /// modify capacity, and the startup topology remains the hard upper bound.
    pub fn observe_available_memory_for_admission(&self, available_memory_bytes: Option<u64>) {
        if let Some(change) = self
            .adaptive_trial_admission
            .observe_available_memory(available_memory_bytes)
        {
            match change.reason {
                ReasonOfAdaptiveTrialAdmissionChange::MemoryPressure => {
                    tracing::warn!(
                        previous_execution_slot_capacity = change.previous_capacity,
                        effective_execution_slot_capacity = change.current_capacity,
                        available_memory_bytes = ?available_memory_bytes,
                        "Reduced new Trial admission after sustained memory pressure"
                    );
                }
                ReasonOfAdaptiveTrialAdmissionChange::MemoryRecovered => {
                    tracing::info!(
                        previous_execution_slot_capacity = change.previous_capacity,
                        effective_execution_slot_capacity = change.current_capacity,
                        available_memory_bytes = ?available_memory_bytes,
                        "Restored one Trial admission slot after sustained memory recovery"
                    );
                }
            }
        }
    }

    pub fn process_capacity(&self) -> usize {
        self.worker_pool.process_capacity()
    }

    pub fn slots_per_process(&self) -> usize {
        self.worker_pool.slots_per_process()
    }

    pub fn count_of_processes(&self) -> usize {
        self.worker_pool.count_of_processes()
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
            self.database_changes.publish_after_commit();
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

    pub(super) async fn claim_next_pending_trial_and_publish(
        &self,
        id: IdOfSimulation,
        id_of_variant: IdOfVariant,
        worker_instance_id: &str,
        slot_index: u32,
    ) -> Result<Option<operations::ClaimOfTrial>, ErrorOfSimulationOperation> {
        let result = operations::claim_next_pending_trial(
            &self.database,
            id,
            worker_instance_id,
            slot_index,
        )
        .await;
        if result.as_ref().is_ok_and(Option::is_some) {
            self.database_changes.publish_after_commit();
            self.database_changes.publish_simulation_data_after_commit(
                EventOfSimulationDataChanged::new(
                    Some(id.to_string()),
                    Some(id_of_variant.to_string()),
                    [
                        ScopeOfSimulationDataChange::Simulation,
                        ScopeOfSimulationDataChange::Trials,
                        ScopeOfSimulationDataChange::Summary,
                    ],
                ),
            );
        }
        result
    }

    async fn finish_trial_and_publish(
        &self,
        update: UpdateOfTrialExecution,
    ) -> Result<(), ErrorOfSimulationOperation> {
        let result = operations::finish_trial(
            &self.database,
            update.id_of_simulation,
            update.id_of_attempt,
            update.number_of_trial,
            update.status,
            update.result,
            update.message_of_failure,
        )
        .await;
        if result.is_ok() {
            self.database_changes.publish_after_commit();
            self.database_changes.publish_simulation_data_after_commit(
                EventOfSimulationDataChanged::new(
                    Some(update.id_of_simulation.to_string()),
                    update.id_of_variant.map(|id| id.to_string()),
                    [
                        ScopeOfSimulationDataChange::Simulation,
                        ScopeOfSimulationDataChange::Trials,
                        ScopeOfSimulationDataChange::Summary,
                    ],
                ),
            );
        }
        result
    }

    pub(super) async fn interrupt_trial_and_publish(
        &self,
        id: IdOfSimulation,
        id_of_variant: Option<IdOfVariant>,
        id_of_attempt: IdOfTrialAttempt,
        number_of_trial: u32,
        message_of_failure: &str,
    ) -> Result<(), ErrorOfSimulationOperation> {
        let result = operations::interrupt_trial(
            &self.database,
            id,
            id_of_attempt,
            number_of_trial,
            message_of_failure,
        )
        .await;
        if result.is_ok() {
            self.database_changes.publish_after_commit();
            self.database_changes.publish_simulation_data_after_commit(
                EventOfSimulationDataChanged::new(
                    Some(id.to_string()),
                    id_of_variant.map(|id| id.to_string()),
                    [
                        ScopeOfSimulationDataChange::Simulation,
                        ScopeOfSimulationDataChange::Trials,
                        ScopeOfSimulationDataChange::Summary,
                    ],
                ),
            );
        }
        result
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
            self.database_changes.publish_after_commit();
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
mod backend_validation;
#[cfg(test)]
mod tests;
