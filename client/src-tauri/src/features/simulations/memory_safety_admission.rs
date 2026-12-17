//! Live memory-safety admission for new trial execution.
//!
//! The startup resource-admitted capacity is the hard upper bound. CPU utilization,
//! throughput, and execution latency are performance telemetry only and never lower
//! the number of trials Volvelle is allowed to run. This policy only reacts to measured
//! memory headroom because memory exhaustion can terminate the application or JVM.
//! Existing trials are never preempted; this policy controls admission of new trials.

use std::sync::{Arc, Mutex};

use tokio::sync::watch;

const BYTES_PER_MEBIBYTE: u64 = 1_048_576;
const MINIMUM_RECOVERY_MARGIN_BYTES: u64 = 256 * BYTES_PER_MEBIBYTE;
const DIVISOR_FOR_RECOVERY_MARGIN: u64 = 4;
const DIVISOR_FOR_SEVERE_PRESSURE: u64 = 2;
const REQUIRED_CONSECUTIVE_PRESSURE_SAMPLES: u8 = 2;
const REQUIRED_CONSECUTIVE_RECOVERY_SAMPLES: u8 = 3;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ReasonOfMemorySafetyAdmissionChange {
    MemoryPressure,
    MemoryRecovered,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct ChangeOfMemorySafetyAdmission {
    pub previous_capacity: usize,
    pub current_capacity: usize,
    pub reason: ReasonOfMemorySafetyAdmissionChange,
}

#[derive(Clone)]
pub struct PolicyOfMemorySafetyAdmission {
    inner: Arc<InnerOfMemorySafetyAdmission>,
}

struct InnerOfMemorySafetyAdmission {
    maximum_capacity: usize,
    minimum_memory_headroom_bytes: Option<u64>,
    per_trial_slot_memory_budget_bytes: Option<u64>,
    state: Mutex<StateOfMemorySafetyAdmission>,
    changes: watch::Sender<usize>,
}

struct StateOfMemorySafetyAdmission {
    current_capacity: usize,
    consecutive_pressure_samples: u8,
    consecutive_recovery_samples: u8,
    severe_pressure_observed: bool,
}

impl PolicyOfMemorySafetyAdmission {
    /// Creates a policy that starts at the complete startup resource-admitted capacity.
    /// `minimum_memory_headroom_bytes` is the free system/application reserve to preserve
    /// after the JVM has started; each additional logical trial slot consumes its own
    /// conservative marginal memory budget. Missing reserve or budget disables live
    /// memory-based resizing without changing the startup hard ceiling.
    pub fn new(
        maximum_capacity: usize,
        minimum_memory_headroom_bytes: Option<u64>,
        per_trial_slot_memory_budget_bytes: Option<u64>,
    ) -> Self {
        let minimum_memory_headroom_bytes =
            minimum_memory_headroom_bytes.filter(|bytes| *bytes > 0);
        let per_trial_slot_memory_budget_bytes =
            per_trial_slot_memory_budget_bytes.filter(|bytes| *bytes > 0);
        let (changes, _) = watch::channel(maximum_capacity);

        Self {
            inner: Arc::new(InnerOfMemorySafetyAdmission {
                maximum_capacity,
                minimum_memory_headroom_bytes,
                per_trial_slot_memory_budget_bytes,
                state: Mutex::new(StateOfMemorySafetyAdmission {
                    current_capacity: maximum_capacity,
                    consecutive_pressure_samples: 0,
                    consecutive_recovery_samples: 0,
                    severe_pressure_observed: false,
                }),
                changes,
            }),
        }
    }

    pub fn maximum_capacity(&self) -> usize {
        self.inner.maximum_capacity
    }

    pub fn current_capacity(&self) -> usize {
        *self.inner.changes.borrow()
    }

    /// Subscribes to capacity changes so a paused dispatcher wakes when memory safety
    /// admission closes or reopens.
    pub fn subscribe(&self) -> watch::Receiver<usize> {
        self.inner.changes.subscribe()
    }

    /// Applies a live memory sample. `None` means the active source could not be sampled;
    /// capacity is preserved and pressure/recovery streaks are reset rather than inferred.
    pub fn observe_available_memory(
        &self,
        available_memory_bytes: Option<u64>,
    ) -> Option<ChangeOfMemorySafetyAdmission> {
        let minimum_memory_headroom_bytes = self.inner.minimum_memory_headroom_bytes?;
        let per_trial_slot_memory_budget_bytes = self.inner.per_trial_slot_memory_budget_bytes?;
        if self.inner.maximum_capacity == 0 {
            return None;
        }
        let mut state = self
            .inner
            .state
            .lock()
            .unwrap_or_else(std::sync::PoisonError::into_inner);
        let Some(available_memory_bytes) = available_memory_bytes else {
            state.consecutive_pressure_samples = 0;
            state.consecutive_recovery_samples = 0;
            state.severe_pressure_observed = false;
            return None;
        };

        let previous_capacity = state.current_capacity;
        let minimum_required_for_current_capacity = minimum_memory_headroom_bytes.saturating_add(
            per_trial_slot_memory_budget_bytes
                .saturating_mul(state.current_capacity.saturating_sub(1) as u64),
        );
        let recovery_margin_bytes = (minimum_memory_headroom_bytes / DIVISOR_FOR_RECOVERY_MARGIN)
            .max(MINIMUM_RECOVERY_MARGIN_BYTES);
        let mut reason = None;

        if state.current_capacity > 0
            && available_memory_bytes < minimum_required_for_current_capacity
        {
            state.consecutive_recovery_samples = 0;
            state.consecutive_pressure_samples =
                state.consecutive_pressure_samples.saturating_add(1);
            let severe_pressure_threshold =
                minimum_memory_headroom_bytes / DIVISOR_FOR_SEVERE_PRESSURE;
            state.severe_pressure_observed |= available_memory_bytes < severe_pressure_threshold;

            if state.consecutive_pressure_samples >= REQUIRED_CONSECUTIVE_PRESSURE_SAMPLES {
                let memory_supported_capacity = if available_memory_bytes
                    < minimum_memory_headroom_bytes
                {
                    0
                } else {
                    let additional_slots = (available_memory_bytes - minimum_memory_headroom_bytes)
                        / per_trial_slot_memory_budget_bytes;
                    usize::try_from(additional_slots)
                        .unwrap_or(usize::MAX)
                        .saturating_add(1)
                };
                state.current_capacity = if state.severe_pressure_observed {
                    0
                } else {
                    state.current_capacity.min(memory_supported_capacity)
                };
                state.consecutive_pressure_samples = 0;
                state.severe_pressure_observed = false;
                reason = Some(ReasonOfMemorySafetyAdmissionChange::MemoryPressure);
            }
        } else if state.current_capacity < self.inner.maximum_capacity {
            let next_capacity = state.current_capacity.saturating_add(1);
            let minimum_required_for_next_capacity = minimum_memory_headroom_bytes.saturating_add(
                per_trial_slot_memory_budget_bytes
                    .saturating_mul(next_capacity.saturating_sub(1) as u64),
            );
            let recovery_threshold_bytes =
                minimum_required_for_next_capacity.saturating_add(recovery_margin_bytes);

            if available_memory_bytes >= recovery_threshold_bytes {
                state.consecutive_pressure_samples = 0;
                state.severe_pressure_observed = false;
                state.consecutive_recovery_samples =
                    state.consecutive_recovery_samples.saturating_add(1);

                if state.consecutive_recovery_samples >= REQUIRED_CONSECUTIVE_RECOVERY_SAMPLES {
                    state.current_capacity = next_capacity.min(self.inner.maximum_capacity);
                    state.consecutive_recovery_samples = 0;
                    reason = Some(ReasonOfMemorySafetyAdmissionChange::MemoryRecovered);
                }
            } else {
                // Samples between the current and next-slot thresholds cannot restore
                // capacity, but do not represent pressure on currently admitted trials.
                state.consecutive_pressure_samples = 0;
                state.consecutive_recovery_samples = 0;
                state.severe_pressure_observed = false;
            }
        } else {
            state.consecutive_pressure_samples = 0;
            state.consecutive_recovery_samples = 0;
            state.severe_pressure_observed = false;
        }

        let current_capacity = state.current_capacity;
        drop(state);

        let Some(reason) = reason else {
            return None;
        };
        self.publish_change(previous_capacity, current_capacity, reason)
    }

    fn publish_change(
        &self,
        previous_capacity: usize,
        current_capacity: usize,
        reason: ReasonOfMemorySafetyAdmissionChange,
    ) -> Option<ChangeOfMemorySafetyAdmission> {
        if previous_capacity == current_capacity {
            return None;
        }
        self.inner.changes.send_replace(current_capacity);
        Some(ChangeOfMemorySafetyAdmission {
            previous_capacity,
            current_capacity,
            reason,
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const MAXIMUM_CAPACITY: usize = 16;
    const SYSTEM_APPLICATION_RESERVE_BYTES: u64 = 2_000 * BYTES_PER_MEBIBYTE;
    const PER_TRIAL_SLOT_MEMORY_BUDGET_BYTES: u64 = 500 * BYTES_PER_MEBIBYTE;
    const RECOVERY_MARGIN_BYTES: u64 = 500 * BYTES_PER_MEBIBYTE;
    const PRESSURE_SAMPLE_BYTES: u64 = SYSTEM_APPLICATION_RESERVE_BYTES
        + (MAXIMUM_CAPACITY as u64 - 2) * PER_TRIAL_SLOT_MEMORY_BUDGET_BYTES
        - 1;
    const RECOVERY_THRESHOLD_BYTES: u64 = SYSTEM_APPLICATION_RESERVE_BYTES
        + (MAXIMUM_CAPACITY as u64 - 2) * PER_TRIAL_SLOT_MEMORY_BUDGET_BYTES
        + RECOVERY_MARGIN_BYTES;

    fn policy() -> PolicyOfMemorySafetyAdmission {
        PolicyOfMemorySafetyAdmission::new(
            MAXIMUM_CAPACITY,
            Some(SYSTEM_APPLICATION_RESERVE_BYTES),
            Some(PER_TRIAL_SLOT_MEMORY_BUDGET_BYTES),
        )
    }

    fn memory_capacity(policy: &PolicyOfMemorySafetyAdmission) -> usize {
        policy.current_capacity()
    }

    #[test]
    fn starts_at_the_complete_hard_resource_capacity_without_performance_ramp_up() {
        let policy = policy();
        assert_eq!(policy.maximum_capacity(), MAXIMUM_CAPACITY);
        assert_eq!(policy.current_capacity(), MAXIMUM_CAPACITY);
    }

    #[test]
    fn missing_memory_samples_break_pressure_streaks_without_inference() {
        let policy = policy();
        assert_eq!(
            policy.observe_available_memory(Some(PRESSURE_SAMPLE_BYTES)),
            None
        );
        assert_eq!(policy.observe_available_memory(None), None);
        assert_eq!(
            policy.observe_available_memory(Some(PRESSURE_SAMPLE_BYTES)),
            None
        );
        assert_eq!(memory_capacity(&policy), MAXIMUM_CAPACITY);
        assert_eq!(
            policy.observe_available_memory(Some(PRESSURE_SAMPLE_BYTES)),
            Some(ChangeOfMemorySafetyAdmission {
                previous_capacity: MAXIMUM_CAPACITY,
                current_capacity: MAXIMUM_CAPACITY - 2,
                reason: ReasonOfMemorySafetyAdmissionChange::MemoryPressure,
            })
        );
    }

    #[test]
    fn severe_memory_pressure_closes_new_admission() {
        let policy = policy();
        let severe_pressure = SYSTEM_APPLICATION_RESERVE_BYTES / DIVISOR_FOR_SEVERE_PRESSURE - 1;
        let moderate_pressure = SYSTEM_APPLICATION_RESERVE_BYTES - 1;
        assert_eq!(policy.observe_available_memory(Some(severe_pressure)), None);
        policy.observe_available_memory(Some(moderate_pressure));
        assert_eq!(memory_capacity(&policy), 0);
    }

    #[test]
    fn memory_capacity_recovers_one_slot_after_three_healthy_samples() {
        let policy = policy();
        for _ in 0..REQUIRED_CONSECUTIVE_PRESSURE_SAMPLES {
            policy.observe_available_memory(Some(PRESSURE_SAMPLE_BYTES));
        }
        assert_eq!(memory_capacity(&policy), MAXIMUM_CAPACITY - 2);

        for _ in 0..REQUIRED_CONSECUTIVE_RECOVERY_SAMPLES {
            policy.observe_available_memory(Some(RECOVERY_THRESHOLD_BYTES));
        }
        assert_eq!(memory_capacity(&policy), MAXIMUM_CAPACITY - 1);
    }

    #[test]
    fn memory_recovery_never_exceeds_the_startup_capacity() {
        let policy = PolicyOfMemorySafetyAdmission::new(
            1,
            Some(SYSTEM_APPLICATION_RESERVE_BYTES),
            Some(PER_TRIAL_SLOT_MEMORY_BUDGET_BYTES),
        );
        for _ in 0..REQUIRED_CONSECUTIVE_RECOVERY_SAMPLES * 3 {
            policy.observe_available_memory(Some(RECOVERY_THRESHOLD_BYTES));
        }
        assert_eq!(policy.current_capacity(), 1);
    }

    #[test]
    fn missing_memory_threshold_disables_live_resizing_without_reducing_capacity() {
        let policy = PolicyOfMemorySafetyAdmission::new(MAXIMUM_CAPACITY, None, None);
        for _ in 0..REQUIRED_CONSECUTIVE_PRESSURE_SAMPLES * 3 {
            policy.observe_available_memory(Some(0));
        }
        assert_eq!(policy.current_capacity(), MAXIMUM_CAPACITY);
    }

    #[test]
    fn memory_pressure_reduction_wakes_a_paused_dispatcher() {
        let policy = policy();
        let mut changes = policy.subscribe();

        for _ in 0..REQUIRED_CONSECUTIVE_PRESSURE_SAMPLES {
            policy.observe_available_memory(Some(PRESSURE_SAMPLE_BYTES));
        }

        assert_eq!(*changes.borrow_and_update(), MAXIMUM_CAPACITY - 2);
    }
}
