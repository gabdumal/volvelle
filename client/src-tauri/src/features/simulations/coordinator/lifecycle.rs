use super::*;

impl CoordinatorOfSimulations {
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

    /// Cancels every simulation belonging to a variant and waits until all
    /// associated worker controls have been released before variant deletion.
    pub async fn cancel_and_wait_for_simulations_of_variant(
        &self,
        id_of_variant: IdOfVariant,
    ) -> Result<(), String> {
        let ids = operations::list_ids_of_simulations_of_variant(&self.database, id_of_variant)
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

    pub(super) async fn signal_if_present(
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

    pub(super) async fn add_worker(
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

    pub(super) async fn remove_worker(&self, id: IdOfSimulation, id_of_worker: &str) {
        if let Some(control) = self.controls.lock().await.get_mut(&id.to_string()) {
            control.workers.remove(id_of_worker);
        }
    }

    pub(super) async fn remove_control(&self, id: IdOfSimulation) {
        self.controls.lock().await.remove(&id.to_string());
        self.scheduler
            .notification_of_simulation_control_change
            .notify_waiters();
    }
}
