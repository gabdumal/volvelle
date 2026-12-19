use super::*;

impl CoordinatorOfSimulations {
    /// Requests a cooperative pause. Repeated requests while pausing/paused are
    /// harmless; no running Ludii trial is interrupted.
    pub async fn pause(&self, id: IdOfSimulation) -> Result<(), String> {
        let simulation = operations::get_simulation(&self.database, id)
            .await
            .map_err(message_of_operation)?;

        match simulation.status() {
            StatusOfSimulation::Running => {
                match self
                    .transition_simulation_and_publish(
                        id,
                        EventOfSimulationLifecycle::RequestPause,
                        None,
                    )
                    .await
                {
                    Ok(_) => {}
                    Err(error) => {
                        // Another caller or the scheduler may have advanced the
                        // lifecycle after the initial read. Re-read before deciding
                        // whether this request failed or was already satisfied.
                        let latest = operations::get_simulation(&self.database, id)
                            .await
                            .map_err(message_of_operation)?;
                        match latest.status() {
                            StatusOfSimulation::Pausing | StatusOfSimulation::Paused => {}
                            StatusOfSimulation::Completed
                            | StatusOfSimulation::Cancelled
                            | StatusOfSimulation::Failed => return Ok(()),
                            _ => return Err(message_of_operation(error)),
                        }
                    }
                }
                self.signal_if_present(id, DirectiveOfSimulationWorker::Pause)
                    .await;
            }
            StatusOfSimulation::Pausing => {
                // Idempotent even if the first caller persisted the transition but
                // was interrupted before publishing the worker directive.
                self.signal_if_present(id, DirectiveOfSimulationWorker::Pause)
                    .await;
            }
            StatusOfSimulation::Paused => {}
            _ => return Err("Only a running simulation can be paused.".to_owned()),
        }

        Ok(())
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
        self.transition_simulation_and_publish(id, EventOfSimulationLifecycle::Resume, None)
            .await
            .map_err(message_of_operation)?;
        self.notify_queue_changed();
        Ok(())
    }

    /// User cancellation is deliberately available only after a simulation has
    /// paused and released its execution lease. It never terminates a live worker.
    pub async fn cancel(&self, id: IdOfSimulation) -> Result<(), String> {
        let simulation = operations::get_simulation(&self.database, id)
            .await
            .map_err(message_of_operation)?;
        if simulation.status() != StatusOfSimulation::Paused {
            return Err("Only a paused simulation can be cancelled.".to_owned());
        }

        self.transition_simulation_and_publish(id, EventOfSimulationLifecycle::Cancel, None)
            .await
            .map_err(message_of_operation)?;
        Ok(())
    }

    /// Internal teardown for project/variant deletion. Queued work is cancelled
    /// transactionally; active work is paused at a trial boundary, then cancelled.
    /// This is intentionally separate from the user-facing paused-only Cancel.
    pub async fn teardown_and_wait_for_completion(&self, id: IdOfSimulation) -> Result<(), String> {
        loop {
            let notification = self
                .scheduler
                .notification_of_simulation_control_change
                .notified();
            tokio::pin!(notification);
            notification.as_mut().enable();

            let simulation = match operations::get_simulation(&self.database, id).await {
                Ok(simulation) => simulation,
                Err(ErrorOfSimulationOperation::Persistence(
                    ErrorOfSimulationPersistence::SimulationNotFound,
                )) => {
                    if !self.controls.lock().await.contains_key(&id.to_string()) {
                        return Ok(());
                    }
                    notification.await;
                    continue;
                }
                Err(error) => return Err(message_of_operation(error)),
            };

            match simulation.status() {
                StatusOfSimulation::Queued => {
                    if let Err(error) = self
                        .transition_simulation_and_publish(
                            id,
                            EventOfSimulationLifecycle::CancelForTeardown,
                            None,
                        )
                        .await
                    {
                        match operations::get_simulation(&self.database, id).await {
                            Ok(latest) if latest.status() == StatusOfSimulation::Queued => {
                                return Err(message_of_operation(error));
                            }
                            Ok(_)
                            | Err(ErrorOfSimulationOperation::Persistence(
                                ErrorOfSimulationPersistence::SimulationNotFound,
                            )) => continue,
                            Err(latest_error) => return Err(message_of_operation(latest_error)),
                        }
                    }
                    self.notify_queue_changed();
                }
                StatusOfSimulation::Running => {
                    self.pause(id).await?;
                }
                StatusOfSimulation::Pausing => {}
                StatusOfSimulation::Paused => {
                    if let Err(error) = self
                        .transition_simulation_and_publish(
                            id,
                            EventOfSimulationLifecycle::Cancel,
                            None,
                        )
                        .await
                    {
                        match operations::get_simulation(&self.database, id).await {
                            Ok(latest) if latest.status() == StatusOfSimulation::Paused => {
                                return Err(message_of_operation(error));
                            }
                            Ok(_)
                            | Err(ErrorOfSimulationOperation::Persistence(
                                ErrorOfSimulationPersistence::SimulationNotFound,
                            )) => continue,
                            Err(latest_error) => return Err(message_of_operation(latest_error)),
                        }
                    }
                }
                StatusOfSimulation::Completed
                | StatusOfSimulation::Cancelled
                | StatusOfSimulation::Failed => {
                    if !self.controls.lock().await.contains_key(&id.to_string()) {
                        return Ok(());
                    }
                }
            }

            let is_terminal = operations::get_simulation(&self.database, id)
                .await
                .is_ok_and(|simulation| simulation.status().is_terminal());
            let has_control = self.controls.lock().await.contains_key(&id.to_string());
            if is_terminal && !has_control {
                return Ok(());
            }

            notification.await;
        }
    }

    /// Serializes queue activation with operations that create or delete workspace resources.
    pub async fn lock_activation(&self) -> tokio::sync::MutexGuard<'_, ()> {
        self.scheduler.activation_lock.lock().await
    }

    /// Tears down every Simulation belonging to a Project and keeps the scheduler
    /// from activating another one until the caller finishes deleting the Project.
    pub async fn teardown_simulations_of_project(
        &self,
        id_of_project: IdOfProject,
    ) -> Result<tokio::sync::MutexGuard<'_, ()>, String> {
        let activation_guard = self.lock_activation().await;
        let ids = operations::list_ids_of_simulations_of_project(&self.database, id_of_project)
            .await
            .map_err(message_of_operation)?;

        for id_of_simulation in ids {
            self.teardown_and_wait_for_completion(id_of_simulation)
                .await?;
        }

        self.notify_queue_changed();
        Ok(activation_guard)
    }

    /// Tears down every Simulation belonging to a Prototype before its rows are removed.
    pub async fn teardown_simulations_of_prototype(
        &self,
        id_of_prototype: IdOfPrototype,
    ) -> Result<tokio::sync::MutexGuard<'_, ()>, String> {
        let activation_guard = self.lock_activation().await;
        let ids = operations::list_ids_of_simulations_of_prototype(&self.database, id_of_prototype)
            .await
            .map_err(message_of_operation)?;

        for id_of_simulation in ids {
            self.teardown_and_wait_for_completion(id_of_simulation)
                .await?;
        }

        self.notify_queue_changed();
        Ok(activation_guard)
    }

    /// Stops a Variant's Simulations before its rows are deleted.
    pub async fn teardown_simulations_of_variant(
        &self,
        id_of_variant: IdOfVariant,
    ) -> Result<tokio::sync::MutexGuard<'_, ()>, String> {
        let activation_guard = self.lock_activation().await;
        let ids = operations::list_ids_of_simulations_of_variant(&self.database, id_of_variant)
            .await
            .map_err(message_of_operation)?;

        for id_of_simulation in ids {
            self.teardown_and_wait_for_completion(id_of_simulation)
                .await?;
        }

        self.notify_queue_changed();
        Ok(activation_guard)
    }

    /// A JVM worker cannot survive application restart. Recover interrupted active
    /// trials explicitly; queued and paused work remains available as persisted.
    pub async fn recover_interrupted(&self) -> Result<(), String> {
        let rows = sqlx::query_as::<_, (String, String)>(
            "SELECT id, status FROM simulations WHERE status IN ('running', 'pausing')",
        )
        .fetch_all(&self.database)
        .await
        .map_err(|error| error.to_string())?;

        for (id_text, _stored_status) in rows {
            let id = id_text
                .parse::<IdOfSimulation>()
                .map_err(|error| error.to_string())?;
            let attempts = operations::list_running_trial_attempts(&self.database, id)
                .await
                .map_err(message_of_operation)?;
            for attempt in attempts {
                self.interrupt_trial(
                    id,
                    attempt.id_of_attempt,
                    attempt.number_of_trial,
                    "Volvelle closed before the active trial finished.",
                )
                .await
                .map_err(message_of_operation)?;
            }

            self.transition_simulation_and_publish(
                id,
                EventOfSimulationLifecycle::Fail,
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

        // Prevent the scheduler from activating another queued simulation, then ask
        // the current one to finish all in-flight trial RPCs and persist `paused`.
        let active_ids = self
            .controls
            .lock()
            .await
            .keys()
            .filter_map(|id| id.parse::<IdOfSimulation>().ok())
            .collect::<Vec<_>>();

        for id in active_ids {
            match operations::get_simulation(&self.database, id).await {
                Ok(simulation)
                    if matches!(
                        simulation.status(),
                        StatusOfSimulation::Running | StatusOfSimulation::Pausing
                    ) =>
                {
                    if let Err(error) = self.pause(id).await {
                        tracing::error!(simulation_id = %id, %error, "Could not request a graceful shutdown pause");
                    }
                }
                Ok(_) => {}
                Err(error) => {
                    tracing::error!(simulation_id = %id, %error, "Could not inspect active simulation during shutdown")
                }
            }
        }

        let task_of_scheduler = self
            .scheduler
            .task_of_scheduler
            .lock()
            .ok()
            .and_then(|mut handle| handle.take());
        if let Some(task) = task_of_scheduler
            && let Err(error) = task.await
        {
            tracing::error!(%error, "The simulation scheduler task failed during graceful shutdown");
        }

        // At this point every active RPC has returned and the coordinator has
        // persisted `paused` or a terminal state. Only now close reusable workers.
        self.runtime_supervisor.shutdown();
    }

    pub(super) async fn signal_if_present(
        &self,
        id: IdOfSimulation,
        directive: DirectiveOfSimulationWorker,
    ) {
        if let Some(control) = self.controls.lock().await.get(&id.to_string()) {
            let _ = control.sender.send(directive);
        }
    }

    pub(super) async fn remove_control(&self, id: IdOfSimulation) {
        self.controls.lock().await.remove(&id.to_string());
        self.scheduler
            .notification_of_simulation_control_change
            .notify_waiters();
    }
}
