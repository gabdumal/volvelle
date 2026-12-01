use std::{collections::HashMap, sync::Arc};

use sqlx::SqlitePool;
use tauri::AppHandle;
use tokio::sync::{Mutex, Semaphore, watch};

use crate::{
    integrations::{
        ludii::RuntimeOfLudii,
        ludii_simulation::{
            AgentForTrial, OutcomeOfLudiiTrialExecution, RequestToExecuteLudiiTrial,
            ServiceForLudiiTrialExecution, execute_ludii_trial_on_blocking_pool,
        },
    },
    shared::domain::ids::IdOfSimulation,
};

use super::{
    model::{
        EventOfSimulationLifecycle, PlayerToAgentMapping, PurposeOfTrialSeed, StatusOfSimulation,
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
    worker: Option<RuntimeOfLudii>,
}

/// Rust-owned lifecycle coordinator. It schedules one Trial at a time and owns the
/// dedicated JVM worker; Kotlin only executes an individual Trial.
#[derive(Clone)]
pub struct CoordinatorOfSimulations {
    application: AppHandle,
    database: SqlitePool,
    controls: Arc<Mutex<HashMap<String, ControlOfSimulationWorker>>>,
    worker_slots: Arc<Semaphore>,
}

impl CoordinatorOfSimulations {
    pub fn new(application: AppHandle, database: SqlitePool) -> Self {
        Self {
            application,
            database,
            controls: Arc::new(Mutex::new(HashMap::new())),
            // Ludii's concurrent execution safety and memory behavior are not yet
            // certified; Phase 2 intentionally runs one Simulation worker globally.
            worker_slots: Arc::new(Semaphore::new(1)),
        }
    }

    pub async fn start(&self, id: IdOfSimulation) -> Result<(), String> {
        let key = id.to_string();
        let mut controls = self.controls.lock().await;
        if controls.contains_key(&key) {
            return Err("This Simulation already has an active coordinator.".to_owned());
        }

        let simulation = operations::get_simulation(&self.database, id)
            .await
            .map_err(message_of_operation)?;
        if simulation.status() != StatusOfSimulation::Queued {
            return Err("Only a queued Simulation can be started.".to_owned());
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
            return Err("The active Simulation coordinator is unavailable.".to_owned());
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
            return Err("Only a paused Simulation can be resumed.".to_owned());
        }
        let key = id.to_string();
        let controls = self.controls.lock().await;
        if let Some(control) = controls.get(&key) {
            control
                .sender
                .send(DirectiveOfSimulationWorker::Continue)
                .map_err(|_| "The Simulation coordinator is no longer available.".to_owned())?;
            return Ok(());
        }
        drop(controls);

        // A paused Simulation may outlive the application process. Its completed
        // Trials are durable, so resume it with a fresh isolated worker.
        let mut controls = self.controls.lock().await;
        if controls.contains_key(&key) {
            return Err("This Simulation already has an active coordinator.".to_owned());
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
            return Err("The active Simulation coordinator is unavailable.".to_owned());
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
            return Err("The active Simulation coordinator is unavailable.".to_owned());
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
    /// Trials explicitly instead of leaving a Simulation permanently Running.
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
                    Some("Volvelle closed before the active Trial finished.".to_owned()),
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
        // before the coordinator can record the interrupted Trial, startup recovery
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
            if terminate_worker {
                if let Some(worker) = &control.worker {
                    worker.shutdown();
                }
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
            .ok_or_else(|| "The Simulation has no active coordinator.".to_owned())?;
        control
            .sender
            .send(directive)
            .map_err(|_| "The Simulation coordinator is no longer available.".to_owned())
    }

    async fn set_worker(&self, id: IdOfSimulation, worker: RuntimeOfLudii) {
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
                                {
                                    if current.status() == StatusOfSimulation::Paused {
                                        let _ = operations::transition_simulation(
                                            &self.database,
                                            id,
                                            EventOfSimulationLifecycle::Resume,
                                            None,
                                        )
                                        .await;
                                    }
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

        let worker = match RuntimeOfLudii::start_simulation_worker(&self.application) {
            Ok(worker) => worker,
            Err(error) => {
                let directive = *receiver.borrow();
                if directive == DirectiveOfSimulationWorker::Cancel {
                    self.finish_cancel(id).await;
                } else {
                    self.fail_simulation(id, error).await;
                }
                self.remove_control(id).await;
                return;
            }
        };
        self.set_worker(id, worker.clone()).await;
        let service: Arc<dyn ServiceForLudiiTrialExecution> = Arc::new(worker.clone());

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
                    player_number: assignment.player_number,
                    agent_slot: assignment.agent_slot,
                    registered_agent_name: assignment.registered_agent_name.clone(),
                    configuration: assignment.configuration.clone(),
                    seed: derive_seed_of_trial(
                        configuration.seed,
                        trial.number(),
                        PurposeOfTrialSeed::Agent {
                            agent_slot: assignment.agent_slot,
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
                initial_player_to_agent: (1..=count_of_players)
                    .map(|player_number| PlayerToAgentMapping {
                        player_number,
                        agent_slot: player_number,
                    })
                    .collect(),
                assignments,
            };

            let response =
                execute_ludii_trial_on_blocking_pool(Arc::clone(&service), request).await;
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
                if let Ok(simulation) = operations::get_simulation(&self.database, id).await {
                    if matches!(
                        simulation.status(),
                        StatusOfSimulation::Running | StatusOfSimulation::Pausing
                    ) {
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
        }
        worker.shutdown();
        self.remove_control(id).await;
    }

    /// Returns false after a stop/cancel/terminal state. Pause is acknowledged only
    /// between Trials, never in the middle of a Ludii step.
    async fn wait_at_trial_boundary(
        &self,
        id: IdOfSimulation,
        receiver: &mut watch::Receiver<DirectiveOfSimulationWorker>,
    ) -> bool {
        loop {
            let directive = *receiver.borrow();
            match directive {
                DirectiveOfSimulationWorker::Continue => return true,
                DirectiveOfSimulationWorker::Stop => {
                    self.finish_stop(id).await;
                    return false;
                }
                DirectiveOfSimulationWorker::Cancel => {
                    self.finish_cancel(id).await;
                    return false;
                }
                DirectiveOfSimulationWorker::Pause => {
                    if let Ok(simulation) = operations::get_simulation(&self.database, id).await {
                        if simulation.status() == StatusOfSimulation::Pausing {
                            let _ = operations::transition_simulation(
                                &self.database,
                                id,
                                EventOfSimulationLifecycle::AcknowledgePause,
                                None,
                            )
                            .await;
                        }
                    }
                    while receiver.changed().await.is_ok() {
                        let directive = *receiver.borrow_and_update();
                        match directive {
                            DirectiveOfSimulationWorker::Pause => continue,
                            DirectiveOfSimulationWorker::Continue => {
                                if let Ok(simulation) =
                                    operations::get_simulation(&self.database, id).await
                                {
                                    if simulation.status() == StatusOfSimulation::Paused {
                                        let _ = operations::transition_simulation(
                                            &self.database,
                                            id,
                                            EventOfSimulationLifecycle::Resume,
                                            None,
                                        )
                                        .await;
                                    }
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
                    return false;
                }
            }
        }
    }

    async fn finish_stop(&self, id: IdOfSimulation) {
        if let Ok(simulation) = operations::get_simulation(&self.database, id).await {
            if simulation.status() == StatusOfSimulation::Stopping {
                let _ = operations::transition_simulation(
                    &self.database,
                    id,
                    EventOfSimulationLifecycle::FinishStop,
                    None,
                )
                .await;
            }
        }
    }

    async fn finish_cancel(&self, id: IdOfSimulation) {
        if let Ok(simulation) = operations::get_simulation(&self.database, id).await {
            if simulation.status() == StatusOfSimulation::Cancelling {
                let _ = operations::transition_simulation(
                    &self.database,
                    id,
                    EventOfSimulationLifecycle::FinishCancel,
                    None,
                )
                .await;
            }
        }
    }

    async fn fail_simulation(&self, id: IdOfSimulation, message: String) {
        if let Ok(simulation) = operations::get_simulation(&self.database, id).await {
            if !simulation.status().is_terminal() {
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
}

fn message_of_operation(error: ErrorOfSimulationOperation) -> String {
    error.to_string()
}
