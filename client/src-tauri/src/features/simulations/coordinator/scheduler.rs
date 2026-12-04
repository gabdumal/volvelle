use super::*;

impl CoordinatorOfSimulations {
    /// Starts the one application-wide scheduler. Calling it more than once is safe.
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
    /// include worker startup and local process-liveness checks as well as active trial leases.
    pub fn worker_pool_occupancy(&self) -> (u32, u32) {
        (
            self.worker_pool.count_of_leased_slots() as u32,
            self.worker_pool.capacity() as u32,
        )
    }

    pub(super) async fn run_scheduler(&self) {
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
}
