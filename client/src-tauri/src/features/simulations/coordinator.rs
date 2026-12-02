use std::{collections::HashMap, sync::Arc};

use sqlx::SqlitePool;
use tauri::AppHandle;
use tokio::sync::{Mutex, Semaphore, watch};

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

/// Rust-owned lifecycle coordinator. It schedules one trial at a time and owns the
/// dedicated JVM worker; Kotlin only executes an individual trial.
#[derive(Clone)]
pub struct CoordinatorOfSimulations {
    database: SqlitePool,
    worker_factory: Arc<FactoryOfSimulationWorker>,
    controls: Arc<Mutex<HashMap<String, ControlOfSimulationWorker>>>,
    worker_slots: Arc<Semaphore>,
}

type FactoryOfSimulationWorker =
    dyn Fn() -> Result<Arc<dyn WorkerOfLudiiTrialExecution>, String> + Send + Sync;

const DEFAULT_MAX_CONCURRENT_SIMULATIONS: usize = 2;
const MAX_CONFIGURABLE_CONCURRENT_SIMULATIONS: usize = 8;

/// Each active simulation owns an isolated JVM. Keep the default conservative because
/// Ludii games and search agents can be memory-intensive, while allowing deployments to
/// tune the process count without rebuilding the application.
fn max_concurrent_simulations() -> usize {
    max_concurrent_simulations_from_value(
        std::env::var("VOLVELLE_MAX_CONCURRENT_SIMULATIONS")
            .ok()
            .as_deref(),
    )
}

fn max_concurrent_simulations_from_value(value: Option<&str>) -> usize {
    value
        .and_then(|value| value.parse::<usize>().ok())
        .filter(|value| (1..=MAX_CONFIGURABLE_CONCURRENT_SIMULATIONS).contains(value))
        .unwrap_or(DEFAULT_MAX_CONCURRENT_SIMULATIONS)
}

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
        Self::with_worker_factory_and_capacity(
            database,
            worker_factory,
            max_concurrent_simulations(),
        )
    }

    fn with_worker_factory_and_capacity(
        database: SqlitePool,
        worker_factory: Arc<FactoryOfSimulationWorker>,
        capacity: usize,
    ) -> Self {
        Self {
            database,
            worker_factory,
            controls: Arc::new(Mutex::new(HashMap::new())),
            worker_slots: Arc::new(Semaphore::new(capacity.max(1))),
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

    async fn acquire_worker_slot(
        &self,
        id: IdOfSimulation,
        receiver: &mut watch::Receiver<DirectiveOfSimulationWorker>,
    ) -> Option<tokio::sync::OwnedSemaphorePermit> {
        loop {
            let simulation = match operations::get_simulation(&self.database, id).await {
                Ok(simulation) => simulation,
                Err(error) => {
                    self.fail_simulation(id, message_of_operation(error)).await;
                    return None;
                }
            };
            if simulation.status().is_terminal() {
                return None;
            }

            let directive = *receiver.borrow_and_update();
            match directive {
                DirectiveOfSimulationWorker::Continue => {
                    let permit = tokio::select! {
                        permit = Arc::clone(&self.worker_slots).acquire_owned() => {
                            match permit {
                                Ok(permit) => permit,
                                Err(_) => return None,
                            }
                        }
                        changed = receiver.changed() => {
                            if changed.is_err() {
                                return None;
                            }
                            continue;
                        }
                    };
                    // A control request can race with permit acquisition. Release the
                    // slot and process it before starting a worker or changing state.
                    if *receiver.borrow() == DirectiveOfSimulationWorker::Continue {
                        return Some(permit);
                    }
                    drop(permit);
                }
                DirectiveOfSimulationWorker::Pause => {
                    if simulation.status() == StatusOfSimulation::Pausing {
                        let _ = operations::transition_simulation(
                            &self.database,
                            id,
                            EventOfSimulationLifecycle::AcknowledgePause,
                            None,
                        )
                        .await;
                    }
                    loop {
                        if receiver.changed().await.is_err() {
                            return None;
                        }
                        let directive = *receiver.borrow_and_update();
                        match directive {
                            DirectiveOfSimulationWorker::Pause => continue,
                            DirectiveOfSimulationWorker::Continue => {
                                if let Ok(current) =
                                    operations::get_simulation(&self.database, id).await
                                    && current.status() == StatusOfSimulation::Paused
                                {
                                    let _ = operations::transition_simulation(
                                        &self.database,
                                        id,
                                        EventOfSimulationLifecycle::Resume,
                                        None,
                                    )
                                    .await;
                                }
                                break;
                            }
                            DirectiveOfSimulationWorker::Stop => {
                                self.finish_stop(id).await;
                                return None;
                            }
                            DirectiveOfSimulationWorker::Cancel => {
                                self.finish_cancel(id).await;
                                return None;
                            }
                        }
                    }
                }
                DirectiveOfSimulationWorker::Stop => {
                    self.finish_stop(id).await;
                    return None;
                }
                DirectiveOfSimulationWorker::Cancel => {
                    self.finish_cancel(id).await;
                    return None;
                }
            }
        }
    }

    async fn run(
        &self,
        id: IdOfSimulation,
        mut receiver: watch::Receiver<DirectiveOfSimulationWorker>,
    ) {
        let Some(_worker_slot) = self.acquire_worker_slot(id, &mut receiver).await else {
            self.remove_control(id).await;
            return;
        };

        match operations::get_simulation(&self.database, id).await {
            Ok(simulation) if simulation.status() == StatusOfSimulation::Queued => {
                if let Err(error) = operations::transition_simulation(
                    &self.database,
                    id,
                    EventOfSimulationLifecycle::Start,
                    None,
                )
                .await
                {
                    self.fail_simulation(id, message_of_operation(error)).await;
                    self.remove_control(id).await;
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
                match operations::start_trial(&self.database, id, trial.number()).await {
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
                        configuration.seed,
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
                rotate_starting_player: configuration.rotate_starting_player,
                seed_of_game: derive_seed_of_trial(
                    configuration.seed,
                    trial.number(),
                    PurposeOfTrialSeed::Game,
                ),
                seed_of_playout: derive_seed_of_trial(
                    configuration.seed,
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
                                let _ = operations::transition_simulation(
                                    &self.database,
                                    id,
                                    EventOfSimulationLifecycle::Resume,
                                    None,
                                )
                                .await;
                            }
                            return true;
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

    use super::{
        CoordinatorOfSimulations, FactoryOfSimulationWorker, max_concurrent_simulations_from_value,
    };

    #[test]
    fn parses_bounded_simulation_worker_capacity_and_uses_safe_defaults() {
        assert_eq!(max_concurrent_simulations_from_value(None), 2);
        assert_eq!(max_concurrent_simulations_from_value(Some("1")), 1);
        assert_eq!(max_concurrent_simulations_from_value(Some("8")), 8);
        assert_eq!(max_concurrent_simulations_from_value(Some("0")), 2);
        assert_eq!(max_concurrent_simulations_from_value(Some("9")), 2);
        assert_eq!(max_concurrent_simulations_from_value(Some("many")), 2);
    }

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

    #[derive(Default)]
    struct StateOfParallelExecutionGate {
        count_of_arrivals: usize,
    }

    struct GateOfParallelExecution {
        state: Mutex<StateOfParallelExecutionGate>,
        condition: Condvar,
    }

    impl GateOfParallelExecution {
        fn wait_for_two(&self, timeout: Duration) -> bool {
            let deadline = std::time::Instant::now() + timeout;
            let mut state = self.state.lock().unwrap();
            state.count_of_arrivals += 1;
            self.condition.notify_all();

            while state.count_of_arrivals < 2 {
                let remaining = deadline.saturating_duration_since(std::time::Instant::now());
                if remaining.is_zero() {
                    return false;
                }
                let (next_state, result) = self.condition.wait_timeout(state, remaining).unwrap();
                state = next_state;
                if result.timed_out() && state.count_of_arrivals < 2 {
                    return false;
                }
            }
            true
        }
    }

    struct WorkerForParallelSimulationTest {
        gate: Arc<GateOfParallelExecution>,
        count_of_calls: AtomicUsize,
        count_of_workers_that_overlapped: Arc<AtomicUsize>,
    }

    impl ServiceForLudiiTrialExecution for WorkerForParallelSimulationTest {
        fn execute_trial(
            &self,
            _request: &RequestToExecuteLudiiTrial,
        ) -> Result<ResponseOfLudiiTrialExecution, String> {
            if self.count_of_calls.fetch_add(1, Ordering::SeqCst) == 0
                && self.gate.wait_for_two(Duration::from_secs(3))
            {
                self.count_of_workers_that_overlapped
                    .fetch_add(1, Ordering::SeqCst);
            }
            Ok(ResponseOfLudiiTrialExecution {
                outcome: OutcomeOfLudiiTrialExecution::Completed {
                    result: completed_result(),
                },
            })
        }
    }

    impl WorkerOfLudiiTrialExecution for WorkerForParallelSimulationTest {
        fn shutdown(&self) {}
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
                seed: 12345,
                max_turns_per_player: Some(100),
                rotate_starting_player: false,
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
    async fn runs_two_simulations_in_parallel_using_isolated_workers() {
        let (_directory, database, id_of_variant) = database_with_variant().await;
        let id_of_first_simulation = create_queued_simulation(&database, id_of_variant).await;
        let id_of_second_simulation = create_queued_simulation(&database, id_of_variant).await;

        let gate = Arc::new(GateOfParallelExecution {
            state: Mutex::new(StateOfParallelExecutionGate::default()),
            condition: Condvar::new(),
        });
        let count_of_workers_that_overlapped = Arc::new(AtomicUsize::new(0));
        let factory: Arc<FactoryOfSimulationWorker> = Arc::new({
            let gate = Arc::clone(&gate);
            let count_of_workers_that_overlapped = Arc::clone(&count_of_workers_that_overlapped);
            move || {
                let worker: Arc<dyn WorkerOfLudiiTrialExecution> =
                    Arc::new(WorkerForParallelSimulationTest {
                        gate: Arc::clone(&gate),
                        count_of_calls: AtomicUsize::new(0),
                        count_of_workers_that_overlapped: Arc::clone(
                            &count_of_workers_that_overlapped,
                        ),
                    });
                Ok(worker)
            }
        });
        let coordinator = CoordinatorOfSimulations::with_worker_factory_and_capacity(
            database.clone(),
            factory,
            2,
        );

        coordinator.start(id_of_first_simulation).await.unwrap();
        coordinator.start(id_of_second_simulation).await.unwrap();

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

        assert_eq!(
            count_of_workers_that_overlapped.load(Ordering::SeqCst),
            2,
            "both isolated workers must be executing trials concurrently"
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
        operations::start_trial(&database, id_of_simulation, 1)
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
        operations::start_trial(&database, id_of_simulation, 1)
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
