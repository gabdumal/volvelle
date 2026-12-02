use std::{collections::HashMap, sync::Arc};

use sqlx::SqlitePool;
use tauri::AppHandle;
use tokio::sync::{Mutex, watch};

use crate::{
    integrations::{
        ludii::RuntimeOfLudii,
        ludii_simulation::{
            AgentForTrial, OutcomeOfLudiiTrialExecution, RequestToExecuteLudiiTrial,
            WorkerOfLudiiTrialExecution, execute_ludii_trial_on_blocking_pool,
        },
    },
    shared::domain::ids::IdOfSimulation,
};

use super::{
    model::{
        EventOfSimulationLifecycle, MappingOfPlayerToAgent, PurposeOfTrialSeed, StatusOfSimulation,
        StatusOfTrial, derive_seed_of_trial,
    },
    operations::{self, ErrorOfSimulationOperation},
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
    worker: Option<Arc<dyn WorkerOfLudiiTrialExecution>>,
}

/// Rust-owned lifecycle coordinator. It controls the single active simulation and
/// schedules trials; Kotlin only executes an individual trial.
#[derive(Clone)]
pub struct CoordinatorOfSimulations {
    database: SqlitePool,
    worker_factory: Arc<FactoryOfSimulationWorker>,
    controls: Arc<Mutex<HashMap<String, ControlOfSimulationWorker>>>,
}

type FactoryOfSimulationWorker =
    dyn Fn() -> Result<Arc<dyn WorkerOfLudiiTrialExecution>, String> + Send + Sync;

impl CoordinatorOfSimulations {
    pub fn new(application: AppHandle, database: SqlitePool) -> Self {
        let worker_factory = Arc::new(move || {
            RuntimeOfLudii::start_simulation_worker(&application)
                .map(|worker| Arc::new(worker) as Arc<dyn WorkerOfLudiiTrialExecution>)
        });
        Self::with_worker_factory(database, worker_factory)
    }

    fn with_worker_factory(
        database: SqlitePool,
        worker_factory: Arc<FactoryOfSimulationWorker>,
    ) -> Self {
        Self {
            database,
            worker_factory,
            controls: Arc::new(Mutex::new(HashMap::new())),
        }
    }

    pub async fn start(&self, id: IdOfSimulation) -> Result<(), String> {
        let key = id.to_string();
        let mut controls = self.controls.lock().await;
        if controls.contains_key(&key) {
            return Err("This simulation already has an active coordinator.".to_owned());
        }

        let simulation = operations::get_simulation(&self.database, id)
            .await
            .map_err(message_of_operation)?;
        if simulation.status() != StatusOfSimulation::Queued {
            return Err("Only a queued simulation can be started.".to_owned());
        }
        if !self.is_next_in_queue(id).await? {
            return Err("An earlier simulation is ahead in the queue.".to_owned());
        }

        operations::transition_simulation(
            &self.database,
            id,
            EventOfSimulationLifecycle::Start,
            None,
        )
        .await
        .map_err(message_of_operation)?;

        let (sender, receiver) = watch::channel(DirectiveOfSimulationWorker::Continue);
        controls.insert(
            key,
            ControlOfSimulationWorker {
                sender,
                worker: None,
            },
        );
        drop(controls);

        let coordinator = self.clone();
        tauri::async_runtime::spawn(async move {
            coordinator.run(id, receiver).await;
        });
        Ok(())
    }

    pub async fn pause(&self, id: IdOfSimulation) -> Result<(), String> {
        if !self.has_control(id).await {
            return Err("The active simulation coordinator is unavailable.".to_owned());
        }
        operations::transition_simulation(
            &self.database,
            id,
            EventOfSimulationLifecycle::RequestPause,
            None,
        )
        .await
        .map_err(message_of_operation)?;
        self.send_directive(id, DirectiveOfSimulationWorker::Pause)
            .await
    }

    pub async fn resume(&self, id: IdOfSimulation) -> Result<(), String> {
        let simulation = operations::get_simulation(&self.database, id)
            .await
            .map_err(message_of_operation)?;
        if simulation.status() != StatusOfSimulation::Paused {
            return Err("Only a paused simulation can be resumed.".to_owned());
        }
        let key = id.to_string();
        let controls = self.controls.lock().await;
        if let Some(control) = controls.get(&key) {
            control
                .sender
                .send(DirectiveOfSimulationWorker::Continue)
                .map_err(|_| "The simulation coordinator is no longer available.".to_owned())?;
            return Ok(());
        }
        drop(controls);

        // A paused simulation may outlive the application process. Its completed
        // Trials are durable, so resume it with a fresh isolated worker.
        let mut controls = self.controls.lock().await;
        if controls.contains_key(&key) {
            return Err("This simulation already has an active coordinator.".to_owned());
        }
        operations::transition_simulation(
            &self.database,
            id,
            EventOfSimulationLifecycle::Resume,
            None,
        )
        .await
        .map_err(message_of_operation)?;
        let (sender, receiver) = watch::channel(DirectiveOfSimulationWorker::Continue);
        controls.insert(
            key,
            ControlOfSimulationWorker {
                sender,
                worker: None,
            },
        );
        drop(controls);
        let coordinator = self.clone();
        tauri::async_runtime::spawn(async move {
            coordinator.run(id, receiver).await;
        });
        Ok(())
    }

    pub async fn stop(&self, id: IdOfSimulation) -> Result<(), String> {
        let simulation = operations::get_simulation(&self.database, id)
            .await
            .map_err(message_of_operation)?;
        let requires_coordinator = matches!(
            simulation.status(),
            StatusOfSimulation::Running | StatusOfSimulation::Pausing
        );
        if requires_coordinator && !self.has_control(id).await {
            return Err("The active simulation coordinator is unavailable.".to_owned());
        }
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
        Ok(())
    }

    pub async fn cancel(&self, id: IdOfSimulation) -> Result<(), String> {
        let simulation = operations::get_simulation(&self.database, id)
            .await
            .map_err(message_of_operation)?;
        let requires_coordinator = matches!(
            simulation.status(),
            StatusOfSimulation::Running
                | StatusOfSimulation::Pausing
                | StatusOfSimulation::Stopping
        );
        if requires_coordinator && !self.has_control(id).await {
            return Err("The active simulation coordinator is unavailable.".to_owned());
        }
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
                let is_cancelling = stored_status == "cancelling";
                operations::finish_trial(
                    &self.database,
                    id,
                    trial.number(),
                    if is_cancelling {
                        StatusOfTrial::Cancelled
                    } else {
                        StatusOfTrial::Failed
                    },
                    None,
                    Some("Volvelle closed before the active trial finished.".to_owned()),
                )
                .await
                .map_err(message_of_operation)?;
            }

            let event = if stored_status == "cancelling" {
                EventOfSimulationLifecycle::FinishCancel
            } else {
                EventOfSimulationLifecycle::Fail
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
                        control.worker.clone(),
                    ))
                })
                .collect::<Vec<_>>()
        };

        for (id, sender, worker) in active {
            if let Ok(simulation) = operations::get_simulation(&self.database, id).await
                && matches!(
                    simulation.status(),
                    StatusOfSimulation::Running
                        | StatusOfSimulation::Pausing
                        | StatusOfSimulation::Stopping
                )
            {
                let _ = operations::transition_simulation(
                    &self.database,
                    id,
                    EventOfSimulationLifecycle::RequestCancel,
                    None,
                )
                .await;
            }
            let _ = sender.send(DirectiveOfSimulationWorker::Cancel);
            if let Some(worker) = worker {
                worker.shutdown();
            }
        }
    }

    async fn is_next_in_queue(&self, id: IdOfSimulation) -> Result<bool, String> {
        let next = sqlx::query_scalar::<_, String>(
            "SELECT id_of_simulation FROM simulation_queue ORDER BY queue_sequence LIMIT 1",
        )
        .fetch_optional(&self.database)
        .await
        .map_err(|error| error.to_string())?;
        let expected = id.to_string();
        Ok(next.as_deref() == Some(expected.as_str()))
    }

    async fn has_control(&self, id: IdOfSimulation) -> bool {
        self.controls.lock().await.contains_key(&id.to_string())
    }

    async fn signal_if_present(
        &self,
        id: IdOfSimulation,
        directive: DirectiveOfSimulationWorker,
        terminate_worker: bool,
    ) -> Result<(), String> {
        let controls = self.controls.lock().await;
        if let Some(control) = controls.get(&id.to_string()) {
            let _ = control.sender.send(directive);
            if terminate_worker && let Some(worker) = &control.worker {
                worker.shutdown();
            }
        }
        Ok(())
    }

    async fn send_directive(
        &self,
        id: IdOfSimulation,
        directive: DirectiveOfSimulationWorker,
    ) -> Result<(), String> {
        let key = id.to_string();
        let controls = self.controls.lock().await;
        let control = controls
            .get(&key)
            .ok_or_else(|| "The simulation has no active coordinator.".to_owned())?;
        control
            .sender
            .send(directive)
            .map_err(|_| "The simulation coordinator is no longer available.".to_owned())
    }

    async fn set_worker(&self, id: IdOfSimulation, worker: Arc<dyn WorkerOfLudiiTrialExecution>) {
        let key = id.to_string();
        if let Some(control) = self.controls.lock().await.get_mut(&key) {
            control.worker = Some(worker);
        } else {
            worker.shutdown();
        }
    }

    async fn remove_control(&self, id: IdOfSimulation) {
        self.controls.lock().await.remove(&id.to_string());
    }

    async fn run(
        &self,
        id: IdOfSimulation,
        mut receiver: watch::Receiver<DirectiveOfSimulationWorker>,
    ) {
        // The SQLite execution lease is the authoritative single-active-simulation
        // guard. Do not hold an in-memory semaphore while paused: a paused simulation
        // must release execution capacity so another queued simulation can run.
        if !self.wait_at_trial_boundary(id, &mut receiver).await {
            self.remove_control(id).await;
            return;
        }

        match operations::get_simulation(&self.database, id).await {
            Ok(simulation) if simulation.status() == StatusOfSimulation::Queued => {
                match self.is_next_in_queue(id).await {
                    Ok(true) => {}
                    Ok(false) => {
                        self.remove_control(id).await;
                        return;
                    }
                    Err(message) => {
                        self.fail_simulation(id, message).await;
                        self.remove_control(id).await;
                        return;
                    }
                }
                if let Err(error) = operations::transition_simulation(
                    &self.database,
                    id,
                    EventOfSimulationLifecycle::Start,
                    None,
                )
                .await
                {
                    self.remove_control(id).await;
                    tracing::warn!(%error, %id, "Queued simulation could not acquire the execution lease");
                    return;
                }
            }
            Ok(simulation) if simulation.status() == StatusOfSimulation::Running => {}
            Ok(_) => {
                self.remove_control(id).await;
                return;
            }
            Err(error) => {
                self.fail_simulation(id, message_of_operation(error)).await;
                self.remove_control(id).await;
                return;
            }
        }

        let worker = match (self.worker_factory)() {
            Ok(worker) => worker,
            Err(error) => {
                // Copy the watch value before awaiting. `watch::Ref` is not `Send`,
                // and retaining it through an async match makes the coordinator future
                // incompatible with `tauri::async_runtime::spawn`.
                let directive = *receiver.borrow();
                match directive {
                    DirectiveOfSimulationWorker::Cancel => self.finish_cancel(id).await,
                    DirectiveOfSimulationWorker::Stop => self.finish_stop(id).await,
                    DirectiveOfSimulationWorker::Continue | DirectiveOfSimulationWorker::Pause => {
                        self.fail_simulation(id, error).await;
                    }
                }
                self.remove_control(id).await;
                return;
            }
        };
        self.set_worker(id, Arc::clone(&worker)).await;

        let simulation = match operations::get_simulation(&self.database, id).await {
            Ok(simulation) => simulation,
            Err(error) => {
                worker.shutdown();
                self.fail_simulation(id, message_of_operation(error)).await;
                self.remove_control(id).await;
                return;
            }
        };
        let configuration = simulation.configuration().clone();
        let trials = match operations::list_trials_of_simulation(&self.database, id).await {
            Ok(trials) => trials,
            Err(error) => {
                worker.shutdown();
                self.fail_simulation(id, message_of_operation(error)).await;
                self.remove_control(id).await;
                return;
            }
        };

        'trials: for trial in trials
            .into_iter()
            .filter(|trial| trial.status() == StatusOfTrial::Pending)
        {
            // Pause/Stop/Cancel can race with the boundary check. `start_trial` also
            // checks the persisted parent status transactionally; if a request won
            // that race, honor it rather than incorrectly converting it into failure.
            loop {
                if !self.wait_at_trial_boundary(id, &mut receiver).await {
                    break 'trials;
                }
                match operations::start_trial(&self.database, id, trial.number(), None).await {
                    Ok(()) => break,
                    Err(error) => {
                        let current_status = operations::get_simulation(&self.database, id)
                            .await
                            .map(|simulation| simulation.status());
                        match current_status {
                            Ok(StatusOfSimulation::Pausing | StatusOfSimulation::Paused) => {
                                continue;
                            }
                            Ok(StatusOfSimulation::Stopping) => {
                                self.finish_stop(id).await;
                                break 'trials;
                            }
                            Ok(StatusOfSimulation::Cancelling) => {
                                worker.shutdown();
                                self.finish_cancel(id).await;
                                self.remove_control(id).await;
                                return;
                            }
                            _ => {
                                self.fail_simulation(id, message_of_operation(error)).await;
                                worker.shutdown();
                                self.remove_control(id).await;
                                return;
                            }
                        }
                    }
                }
            }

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
                .unwrap_or_default() as u32;
            let request = RequestToExecuteLudiiTrial {
                id_of_simulation: id,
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
            };

            let response = execute_ludii_trial_on_blocking_pool(Arc::clone(&worker), request).await;
            match response {
                Ok(response) => match response.outcome {
                    OutcomeOfLudiiTrialExecution::Completed { result } => {
                        if let Err(error) = operations::finish_trial(
                            &self.database,
                            id,
                            trial.number(),
                            StatusOfTrial::Completed,
                            Some(result),
                            None,
                        )
                        .await
                        {
                            let message = message_of_operation(error);
                            let _ = operations::finish_trial(
                                &self.database,
                                id,
                                trial.number(),
                                StatusOfTrial::Failed,
                                None,
                                Some(message.clone()),
                            )
                            .await;
                            self.fail_simulation(id, message).await;
                            worker.shutdown();
                            self.remove_control(id).await;
                            return;
                        }
                    }
                    OutcomeOfLudiiTrialExecution::Truncated { result } => {
                        if let Err(error) = operations::finish_trial(
                            &self.database,
                            id,
                            trial.number(),
                            StatusOfTrial::Truncated,
                            Some(result),
                            None,
                        )
                        .await
                        {
                            let message = message_of_operation(error);
                            let _ = operations::finish_trial(
                                &self.database,
                                id,
                                trial.number(),
                                StatusOfTrial::Failed,
                                None,
                                Some(message.clone()),
                            )
                            .await;
                            self.fail_simulation(id, message).await;
                            worker.shutdown();
                            self.remove_control(id).await;
                            return;
                        }
                    }
                    OutcomeOfLudiiTrialExecution::Failed { message_of_failure } => {
                        let _ = operations::finish_trial(
                            &self.database,
                            id,
                            trial.number(),
                            StatusOfTrial::Failed,
                            None,
                            Some(message_of_failure.clone()),
                        )
                        .await;
                        self.fail_simulation(id, message_of_failure).await;
                        worker.shutdown();
                        self.remove_control(id).await;
                        return;
                    }
                },
                Err(error) => {
                    let directive = *receiver.borrow();
                    if directive == DirectiveOfSimulationWorker::Cancel {
                        let _ = operations::finish_trial(
                            &self.database,
                            id,
                            trial.number(),
                            StatusOfTrial::Cancelled,
                            None,
                            Some("The dedicated Ludii worker was terminated.".to_owned()),
                        )
                        .await;
                        self.finish_cancel(id).await;
                    } else {
                        let message = error.to_string();
                        let _ = operations::finish_trial(
                            &self.database,
                            id,
                            trial.number(),
                            StatusOfTrial::Failed,
                            None,
                            Some(message.clone()),
                        )
                        .await;
                        self.fail_simulation(id, message).await;
                    }
                    worker.shutdown();
                    self.remove_control(id).await;
                    return;
                }
            }
        }

        let final_directive = *receiver.borrow();
        match final_directive {
            DirectiveOfSimulationWorker::Cancel => self.finish_cancel(id).await,
            DirectiveOfSimulationWorker::Stop => self.finish_stop(id).await,
            _ => {
                if let Ok(simulation) = operations::get_simulation(&self.database, id).await
                    && matches!(
                        simulation.status(),
                        StatusOfSimulation::Running | StatusOfSimulation::Pausing
                    )
                {
                    let _ = operations::transition_simulation(
                        &self.database,
                        id,
                        EventOfSimulationLifecycle::Complete,
                        None,
                    )
                    .await;
                }
            }
        }
        worker.shutdown();
        self.remove_control(id).await;
    }

    /// Returns false after a stop/cancel/terminal state. Pause is acknowledged only
    /// between trials, never in the middle of a Ludii step.
    async fn wait_at_trial_boundary(
        &self,
        id: IdOfSimulation,
        receiver: &mut watch::Receiver<DirectiveOfSimulationWorker>,
    ) -> bool {
        let directive = *receiver.borrow();
        match directive {
            DirectiveOfSimulationWorker::Continue => true,
            DirectiveOfSimulationWorker::Stop => {
                self.finish_stop(id).await;
                false
            }
            DirectiveOfSimulationWorker::Cancel => {
                self.finish_cancel(id).await;
                false
            }
            DirectiveOfSimulationWorker::Pause => {
                if let Ok(simulation) = operations::get_simulation(&self.database, id).await
                    && simulation.status() == StatusOfSimulation::Pausing
                {
                    let _ = operations::transition_simulation(
                        &self.database,
                        id,
                        EventOfSimulationLifecycle::AcknowledgePause,
                        None,
                    )
                    .await;
                }

                while receiver.changed().await.is_ok() {
                    let directive = *receiver.borrow_and_update();
                    match directive {
                        DirectiveOfSimulationWorker::Pause => continue,
                        DirectiveOfSimulationWorker::Continue => {
                            if let Ok(simulation) =
                                operations::get_simulation(&self.database, id).await
                                && simulation.status() == StatusOfSimulation::Paused
                            {
                                if operations::transition_simulation(
                                    &self.database,
                                    id,
                                    EventOfSimulationLifecycle::Resume,
                                    None,
                                )
                                .await
                                .is_err()
                                {
                                    return false;
                                }
                                match self.is_next_in_queue(id).await {
                                    Ok(true) => {}
                                    Ok(false) | Err(_) => return false,
                                }
                                if operations::transition_simulation(
                                    &self.database,
                                    id,
                                    EventOfSimulationLifecycle::Start,
                                    None,
                                )
                                .await
                                .is_err()
                                {
                                    return false;
                                }
                                return true;
                            }
                            return false;
                        }
                        DirectiveOfSimulationWorker::Stop => {
                            self.finish_stop(id).await;
                            return false;
                        }
                        DirectiveOfSimulationWorker::Cancel => {
                            self.finish_cancel(id).await;
                            return false;
                        }
                    }
                }
                false
            }
        }
    }

    async fn finish_stop(&self, id: IdOfSimulation) {
        if let Ok(simulation) = operations::get_simulation(&self.database, id).await
            && simulation.status() == StatusOfSimulation::Stopping
        {
            let _ = operations::transition_simulation(
                &self.database,
                id,
                EventOfSimulationLifecycle::FinishStop,
                None,
            )
            .await;
        }
    }

    async fn finish_cancel(&self, id: IdOfSimulation) {
        if let Ok(simulation) = operations::get_simulation(&self.database, id).await
            && simulation.status() == StatusOfSimulation::Cancelling
        {
            let _ = operations::transition_simulation(
                &self.database,
                id,
                EventOfSimulationLifecycle::FinishCancel,
                None,
            )
            .await;
        }
    }

    async fn fail_simulation(&self, id: IdOfSimulation, message: String) {
        if let Ok(simulation) = operations::get_simulation(&self.database, id).await
            && !simulation.status().is_terminal()
        {
            let _ = operations::transition_simulation(
                &self.database,
                id,
                EventOfSimulationLifecycle::Fail,
                Some(message),
            )
            .await;
        }
    }
}

fn message_of_operation(error: ErrorOfSimulationOperation) -> String {
    error.to_string()
}

#[cfg(test)]
mod tests {
    use std::{
        collections::BTreeMap,
        sync::{
            Arc, Condvar, Mutex,
            atomic::{AtomicUsize, Ordering},
        },
        time::Duration,
    };

    use sqlx::SqlitePool;
    use tempfile::{TempDir, tempdir};
    use tokio::sync::Notify;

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
        shared::domain::ids::{IdOfPrototype, IdOfSimulation, IdOfVariant},
    };

    use super::{CoordinatorOfSimulations, FactoryOfSimulationWorker};

    #[derive(Debug, Clone, Copy, PartialEq, Eq)]
    enum BehaviorOfTestWorker {
        Complete,
        Fail,
        TransportFailure,
        GateFirstTrial,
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
            if self.behavior == BehaviorOfTestWorker::TransportFailure {
                return Err("The JSON-RPC request timed out or the worker exited.".to_owned());
            }

            let outcome = match self.behavior {
                BehaviorOfTestWorker::Fail => OutcomeOfLudiiTrialExecution::Failed {
                    message_of_failure: "fixture worker failure".to_owned(),
                },
                BehaviorOfTestWorker::Complete
                | BehaviorOfTestWorker::TransportFailure
                | BehaviorOfTestWorker::GateFirstTrial => OutcomeOfLudiiTrialExecution::Completed {
                    result: completed_result(),
                },
            };
            Ok(ResponseOfLudiiTrialExecution { outcome })
        }
    }

    impl WorkerOfLudiiTrialExecution for WorkerForCoordinatorTest {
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
            "INSERT INTO projects (id, name, key_of_name, notes) VALUES ('project-1', 'Project', 'project', '')",
        )
        .execute(&database)
        .await
        .unwrap();
        sqlx::query(
            "INSERT INTO prototypes (id, id_of_project, name, key_of_name, notes, name_of_source_file, content) VALUES (?, 'project-1', 'Prototype', 'prototype', '', 'game.lud', '(game \"test\")')",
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
                count_of_trials_requested: 3,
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
        let factory: Arc<FactoryOfSimulationWorker> = Arc::new(move || {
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
    async fn runs_trials_sequentially_and_persists_each_result_and_summary() {
        let (_directory, database, id_of_variant) = database_with_variant().await;
        let id_of_simulation = create_queued_simulation(&database, id_of_variant).await;
        let worker = Arc::new(WorkerForCoordinatorTest::new(
            BehaviorOfTestWorker::Complete,
        ));
        let coordinator = coordinator_with_worker(database.clone(), Arc::clone(&worker));

        coordinator.start(id_of_simulation).await.unwrap();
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
        assert!(trials.iter().all(|trial| trial.result().is_some()));
        assert_eq!(summary.count_of_completed_trials, 3);
        assert_eq!(summary.count_of_pending_trials, 0);
    }

    #[tokio::test]
    async fn a_paused_simulation_does_not_block_the_next_simulation_from_running() {
        let (_directory, database, id_of_variant) = database_with_variant().await;
        let id_of_first_simulation = create_queued_simulation(&database, id_of_variant).await;
        let id_of_second_simulation = create_queued_simulation(&database, id_of_variant).await;
        let workers = Arc::new(Mutex::new(Vec::<Arc<WorkerForCoordinatorTest>>::new()));
        let workers_for_factory = Arc::clone(&workers);
        let factory: Arc<FactoryOfSimulationWorker> = Arc::new(move || {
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

        coordinator.start(id_of_first_simulation).await.unwrap();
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

        coordinator.start(id_of_second_simulation).await.unwrap();
        tokio::time::timeout(Duration::from_secs(5), async {
            loop {
                if workers.lock().unwrap().len() >= 2 {
                    break;
                }
                tokio::task::yield_now().await;
            }
        })
        .await
        .expect("the second simulation worker was not created");
        let second_worker = Arc::clone(&workers.lock().unwrap()[1]);
        second_worker.wait_for_call(3).await;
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
        assert_eq!(first_worker.count_of_calls.load(Ordering::SeqCst), 3);
    }

    #[tokio::test]
    async fn only_one_simulation_can_be_active_and_the_other_remains_queued() {
        let (_directory, database, id_of_variant) = database_with_variant().await;
        let id_of_first_simulation = create_queued_simulation(&database, id_of_variant).await;
        let id_of_second_simulation = create_queued_simulation(&database, id_of_variant).await;
        let worker = Arc::new(WorkerForCoordinatorTest::new(
            BehaviorOfTestWorker::GateFirstTrial,
        ));
        let coordinator = coordinator_with_worker(database.clone(), Arc::clone(&worker));

        coordinator.start(id_of_first_simulation).await.unwrap();
        worker.wait_for_call(1).await;
        let second_start = coordinator.start(id_of_second_simulation).await;
        assert!(second_start.is_err());

        let first = operations::get_simulation(&database, id_of_first_simulation)
            .await
            .unwrap();
        let second = operations::get_simulation(&database, id_of_second_simulation)
            .await
            .unwrap();
        assert_eq!(first.status(), StatusOfSimulation::Running);
        assert_eq!(second.status(), StatusOfSimulation::Queued);

        worker.release();
        wait_for_status(
            &database,
            id_of_first_simulation,
            StatusOfSimulation::Completed,
        )
        .await;
        assert_eq!(
            operations::get_simulation(&database, id_of_second_simulation)
                .await
                .unwrap()
                .status(),
            StatusOfSimulation::Queued,
            "automatic queue activation is implemented in the scheduler milestone",
        );
    }

    #[tokio::test]
    async fn pause_takes_effect_between_trials_and_resume_continues_pending_trials() {
        let (_directory, database, id_of_variant) = database_with_variant().await;
        let id_of_simulation = create_queued_simulation(&database, id_of_variant).await;
        let worker = Arc::new(WorkerForCoordinatorTest::new(
            BehaviorOfTestWorker::GateFirstTrial,
        ));
        let coordinator = coordinator_with_worker(database.clone(), Arc::clone(&worker));

        coordinator.start(id_of_simulation).await.unwrap();
        worker.wait_for_call(1).await;
        coordinator.pause(id_of_simulation).await.unwrap();
        worker.release();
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
        assert_eq!(worker.count_of_calls.load(Ordering::SeqCst), 1);

        coordinator.resume(id_of_simulation).await.unwrap();
        wait_for_status(&database, id_of_simulation, StatusOfSimulation::Completed).await;
        assert_eq!(worker.count_of_calls.load(Ordering::SeqCst), 3);
    }

    #[tokio::test]
    async fn stop_waits_for_the_active_trial_then_skips_the_remaining_trials() {
        let (_directory, database, id_of_variant) = database_with_variant().await;
        let id_of_simulation = create_queued_simulation(&database, id_of_variant).await;
        let worker = Arc::new(WorkerForCoordinatorTest::new(
            BehaviorOfTestWorker::GateFirstTrial,
        ));
        let coordinator = coordinator_with_worker(database.clone(), Arc::clone(&worker));

        coordinator.start(id_of_simulation).await.unwrap();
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

        coordinator.start(id_of_simulation).await.unwrap();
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
    async fn application_shutdown_cancels_the_active_worker_and_preserves_trial_state() {
        let (_directory, database, id_of_variant) = database_with_variant().await;
        let id_of_simulation = create_queued_simulation(&database, id_of_variant).await;
        let worker = Arc::new(WorkerForCoordinatorTest::new(
            BehaviorOfTestWorker::GateFirstTrial,
        ));
        let coordinator = coordinator_with_worker(database.clone(), Arc::clone(&worker));

        coordinator.start(id_of_simulation).await.unwrap();
        worker.wait_for_call(1).await;
        coordinator.shutdown_all().await;
        wait_for_status(&database, id_of_simulation, StatusOfSimulation::Cancelled).await;

        let trials = operations::list_trials_of_simulation(&database, id_of_simulation)
            .await
            .unwrap();
        assert_eq!(trials[0].status(), StatusOfTrial::Cancelled);
        assert!(
            trials[1..]
                .iter()
                .all(|trial| trial.status() == StatusOfTrial::Skipped)
        );
    }

    #[tokio::test]
    async fn worker_execution_failure_fails_the_simulation_and_skips_pending_trials() {
        let (_directory, database, id_of_variant) = database_with_variant().await;
        let id_of_simulation = create_queued_simulation(&database, id_of_variant).await;
        let worker = Arc::new(WorkerForCoordinatorTest::new(BehaviorOfTestWorker::Fail));
        let coordinator = coordinator_with_worker(database.clone(), Arc::clone(&worker));

        coordinator.start(id_of_simulation).await.unwrap();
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

        coordinator.start(id_of_simulation).await.unwrap();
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
    async fn worker_startup_failure_fails_the_simulation_without_running_a_trial() {
        let (_directory, database, id_of_variant) = database_with_variant().await;
        let id_of_simulation = create_queued_simulation(&database, id_of_variant).await;
        let factory: Arc<FactoryOfSimulationWorker> =
            Arc::new(|| Err("Java runtime unavailable".to_owned()));
        let coordinator = CoordinatorOfSimulations::with_worker_factory(database.clone(), factory);

        coordinator.start(id_of_simulation).await.unwrap();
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
        operations::start_trial(&database, id_of_simulation, 1, None)
            .await
            .unwrap();
        let factory: Arc<FactoryOfSimulationWorker> =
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
        assert!(
            trials[1..]
                .iter()
                .all(|trial| trial.status() == StatusOfTrial::Skipped)
        );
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
        operations::start_trial(&database, id_of_simulation, 1, None)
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
        let factory: Arc<FactoryOfSimulationWorker> =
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
        assert!(
            trials[1..]
                .iter()
                .all(|trial| trial.status() == StatusOfTrial::Skipped)
        );
    }
}
