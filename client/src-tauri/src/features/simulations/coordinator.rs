use std::{
    collections::HashMap,
    sync::{
        Arc,
        atomic::{AtomicBool, Ordering},
    },
    time::Duration,
};

use sqlx::SqlitePool;
use tokio::sync::{Mutex, Notify, watch};

use crate::{
    infrastructure::{
        database_changes::{
            EventOfSimulationDataChanged, PublisherOfDatabaseChanges, ScopeOfSimulationDataChange,
        },
        jvm_memory::AdmissionOfLudiiRuntime,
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
    adaptive_admission::{PolicyOfAdaptiveTrialAdmission, ReasonOfAdaptiveTrialAdmissionChange},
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

/// Rust-owned global scheduler. Exactly one Simulation owns the persistent execution
/// lease. Its active Trials share one supervised runtime generation through bounded
/// logical slots when the workload is certified for same-runtime concurrency.
#[derive(Clone)]
pub struct CoordinatorOfSimulations {
    database: SqlitePool,
    database_changes: PublisherOfDatabaseChanges,
    runtime_supervisor: SupervisorOfLudiiRuntime,
    controls: Arc<Mutex<HashMap<String, ControlOfSimulationWorker>>>,
    scheduler: Arc<ControlOfSimulationScheduler>,
    memory_admission: Option<AdmissionOfLudiiRuntime>,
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

fn log_adaptive_trial_admission_change(
    change: super::adaptive_admission::ChangeOfAdaptiveTrialAdmission,
    cpu_usage_percent: Option<f32>,
    execution_duration: Option<Duration>,
) {
    match change.reason {
        ReasonOfAdaptiveTrialAdmissionChange::MemoryPressure => {
            tracing::warn!(
                previous_execution_slot_capacity = change.previous_capacity,
                effective_execution_slot_capacity = change.current_capacity,
                "Reduced new Trial admission after sustained memory pressure"
            );
        }
        ReasonOfAdaptiveTrialAdmissionChange::MemoryRecovered => {
            tracing::info!(
                previous_execution_slot_capacity = change.previous_capacity,
                effective_execution_slot_capacity = change.current_capacity,
                "Restored one Trial admission slot after sustained memory recovery"
            );
        }
        ReasonOfAdaptiveTrialAdmissionChange::PerformanceProbeStarted => {
            tracing::info!(
                previous_execution_slot_capacity = change.previous_capacity,
                provisional_execution_slot_capacity = change.current_capacity,
                cpu_usage_percent,
                execution_duration_ms = execution_duration.map(|duration| duration.as_millis()),
                "Probing one additional Trial admission slot"
            );
        }
        ReasonOfAdaptiveTrialAdmissionChange::PerformanceProbeRejectedThroughput => {
            tracing::info!(
                previous_execution_slot_capacity = change.previous_capacity,
                effective_execution_slot_capacity = change.current_capacity,
                "Rolled back an operating-target probe with insufficient marginal throughput gain"
            );
        }
        ReasonOfAdaptiveTrialAdmissionChange::PerformanceProbeRejectedLatency => {
            tracing::warn!(
                previous_execution_slot_capacity = change.previous_capacity,
                effective_execution_slot_capacity = change.current_capacity,
                "Rolled back an operating-target probe after p95 latency regression"
            );
        }
        ReasonOfAdaptiveTrialAdmissionChange::PerformanceProbeRejectedCpu => {
            tracing::warn!(
                previous_execution_slot_capacity = change.previous_capacity,
                effective_execution_slot_capacity = change.current_capacity,
                "Rolled back an operating-target probe after CPU saturation"
            );
        }
        ReasonOfAdaptiveTrialAdmissionChange::PerformanceProbeInvalidatedByMemoryChange => {
            tracing::info!(
                previous_execution_slot_capacity = change.previous_capacity,
                effective_execution_slot_capacity = change.current_capacity,
                "Rolled back an operating-target probe after the memory ceiling changed"
            );
        }
        ReasonOfAdaptiveTrialAdmissionChange::PerformanceSaturation => {
            tracing::warn!(
                previous_execution_slot_capacity = change.previous_capacity,
                effective_execution_slot_capacity = change.current_capacity,
                cpu_usage_percent,
                "Reduced the operating target after sustained critical CPU utilization"
            );
        }
        ReasonOfAdaptiveTrialAdmissionChange::PerformanceLatencyRegression => {
            tracing::warn!(
                previous_execution_slot_capacity = change.previous_capacity,
                effective_execution_slot_capacity = change.current_capacity,
                "Reduced the operating target after sustained CPU and p95 latency pressure"
            );
        }
        ReasonOfAdaptiveTrialAdmissionChange::PerformanceTargetReset => {
            tracing::debug!(
                previous_execution_slot_capacity = change.previous_capacity,
                effective_execution_slot_capacity = change.current_capacity,
                "Reset the operating target for a new Simulation"
            );
        }
    }
}

impl CoordinatorOfSimulations {
    pub fn new(
        runtime: RuntimeOfLudii,
        database: SqlitePool,
        database_changes: PublisherOfDatabaseChanges,
        execution_slot_capacity: usize,
        admission_of_ludii_runtime: AdmissionOfLudiiRuntime,
    ) -> Self {
        let worker: Arc<dyn WorkerOfLudiiTrialExecution> = Arc::new(runtime);
        let worker_factory: Arc<FactoryOfLudiiRuntime> = Arc::new(move || Ok(Arc::clone(&worker)));
        Self::with_runtime_factory(
            database,
            worker_factory,
            execution_slot_capacity,
            database_changes,
            Some(admission_of_ludii_runtime),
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
            None,
        )
    }

    #[cfg(test)]
    fn with_trial_slot_capacity(
        database: SqlitePool,
        worker_factory: Arc<FactoryOfLudiiRuntime>,
        trial_slot_capacity: usize,
        database_changes: PublisherOfDatabaseChanges,
        memory_admission: Option<AdmissionOfLudiiRuntime>,
    ) -> Self {
        Self::with_runtime_factory(
            database,
            worker_factory,
            trial_slot_capacity,
            database_changes,
            memory_admission,
        )
    }

    fn with_runtime_factory(
        database: SqlitePool,
        runtime_factory: Arc<FactoryOfLudiiRuntime>,
        execution_slot_capacity: usize,
        database_changes: PublisherOfDatabaseChanges,
        memory_admission: Option<AdmissionOfLudiiRuntime>,
    ) -> Self {
        // Live samples are taken while the supervised JVM may already occupy memory.
        // Its baseline envelope is therefore reflected in available memory; adaptive
        // admission preserves the OS/application reserve and budgets only extra Trial slots.
        let minimum_memory_headroom_bytes = memory_admission
            .as_ref()
            .and_then(|admission| admission.plan().system_application_reserve_bytes);
        let per_trial_slot_memory_budget_bytes = memory_admission
            .as_ref()
            .map(|admission| admission.plan().per_trial_slot_memory_budget_bytes);
        let adaptive_trial_admission = PolicyOfAdaptiveTrialAdmission::new(
            execution_slot_capacity,
            minimum_memory_headroom_bytes,
            per_trial_slot_memory_budget_bytes,
        );

        Self {
            database,
            database_changes,
            runtime_supervisor: SupervisorOfLudiiRuntime::new(
                runtime_factory,
                execution_slot_capacity,
            ),
            controls: Arc::new(Mutex::new(HashMap::new())),
            scheduler: Arc::new(ControlOfSimulationScheduler::new()),
            memory_admission,
            adaptive_trial_admission,
        }
    }

    /// Maximum global trial concurrency configured for the current application session.
    /// This is the immutable upper bound; runtime resource pressure may temporarily lower
    /// the number of Trials that the coordinator is allowed to admit.
    pub fn execution_slot_capacity(&self) -> usize {
        self.runtime_supervisor.execution_slot_capacity()
    }

    /// Current resource-admitted trial limit, never greater than the startup capacity.
    pub fn effective_execution_slot_capacity(&self) -> usize {
        self.adaptive_trial_admission.current_capacity()
    }

    /// Resets the operating target for a Simulation while retaining the independently
    /// observed memory ceiling. Its workload correctness ceiling is never exceeded.
    pub fn begin_adaptive_admission_for_simulation(&self, maximum_concurrent_trials: usize) {
        if let Some(change) = self
            .adaptive_trial_admission
            .begin_simulation(maximum_concurrent_trials)
        {
            log_adaptive_trial_admission_change(change, None, None);
        }
    }

    /// Feeds a memory sample into the adaptive admission controller. Unknown samples do not
    /// modify capacity, and the startup slot capacity remains the hard upper bound.
    pub fn observe_available_memory_for_admission(&self, available_memory_bytes: Option<u64>) {
        if let Some(change) = self
            .adaptive_trial_admission
            .observe_available_memory(available_memory_bytes)
        {
            log_adaptive_trial_admission_change(change, None, None);
        }
    }

    /// Feeds system-wide CPU utilization into the operating-target selector. The sample is
    /// intentionally host-wide: resource competition from other processes also consumes
    /// headroom for the desktop application and its supervised JVM.
    pub fn observe_cpu_utilization_for_admission(&self, cpu_usage_percent: f32) {
        if let Some(change) = self
            .adaptive_trial_admission
            .observe_cpu_utilization(cpu_usage_percent)
        {
            log_adaptive_trial_admission_change(change, Some(cpu_usage_percent), None);
        }
    }

    /// Includes only successful execution intervals whose results were persisted.
    pub fn record_trial_execution_completion(&self, execution_duration: Duration) {
        if let Some(change) = self
            .adaptive_trial_admission
            .record_trial_completion(execution_duration)
        {
            log_adaptive_trial_admission_change(change, None, Some(execution_duration));
        }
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
        runtime_instance_id: &str,
        slot_index: u32,
    ) -> Result<Option<operations::ClaimOfTrial>, ErrorOfSimulationOperation> {
        let result = operations::claim_next_pending_trial(
            &self.database,
            id,
            runtime_instance_id,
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
