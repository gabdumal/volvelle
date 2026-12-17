use std::time::Duration;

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
    /// resume, or internal teardown. Notifications are coalesced safely because
    /// the scheduler always re-reads the persistent queue before waiting.
    pub fn notify_queue_changed(&self) {
        self.scheduler.notification_of_work.notify_one();
    }

    /// Reconcile local waiters after another process commits a database change.
    /// Queue activation and parent teardown both re-read persisted state instead
    /// of assuming that the process which issued a lifecycle command owns the worker.
    pub fn notify_database_changed(&self) {
        self.notify_queue_changed();
        self.scheduler
            .notification_of_simulation_control_change
            .notify_waiters();
    }

    /// Returns runtime-slot occupancy for live queue monitoring. Occupied slots
    /// include runtime startup and process-liveness checks as well as active trial leases.
    pub fn trial_slot_occupancy(&self) -> (u32, u32) {
        (
            self.runtime_supervisor.count_of_leased_trial_slots() as u32,
            self.runtime_supervisor.execution_slot_capacity() as u32,
        )
    }

    pub(super) async fn run_scheduler(&self) {
        loop {
            // Register before reading SQLite so a queue notification arriving during
            // the query cannot be lost between the empty result and the wait.
            let notification = self.scheduler.notification_of_work.notified();
            tokio::pin!(notification);
            notification.as_mut().enable();

            if self.scheduler.is_shutting_down.load(Ordering::Acquire) {
                return;
            }

            let result_of_activation = {
                // Parent teardown holds this lock while it removes all queued
                // descendants. The scheduler must not activate one between those
                // cancellations, or it could start work whose parent is being deleted.
                let _activation_guard = self.scheduler.activation_lock.lock().await;
                if self.scheduler.is_shutting_down.load(Ordering::Acquire) {
                    return;
                }
                self.activate_next_queued_simulation_and_publish().await
            };

            match result_of_activation {
                Ok(Some(id)) => {
                    let (sender, receiver) = watch::channel(DirectiveOfSimulationWorker::Continue);
                    self.controls.lock().await.insert(
                        id.to_string(),
                        ControlOfSimulationWorker {
                            sender: sender.clone(),
                        },
                    );
                    // Shutdown may race with activation/control registration. Check
                    // again after publishing the control so shutdown_all either sees
                    // this simulation or the scheduler requests its cooperative pause.
                    if self.scheduler.is_shutting_down.load(Ordering::Acquire)
                        && let Err(error) = self.pause(id).await
                    {
                        tracing::error!(simulation_id = %id, %error, "Could not pause a simulation activated during shutdown");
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
