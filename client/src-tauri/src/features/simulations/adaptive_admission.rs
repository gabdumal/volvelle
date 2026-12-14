//! Runtime downshift of new Trial admission when measured memory headroom is low.
//!
//! The configured topology is an upper bound, not a promise to keep every slot busy.
//! Existing Trials are never preempted: this policy only controls whether the coordinator
//! may claim additional Trials. Capacity is reduced quickly and restored one slot at a time
//! after a longer healthy window to avoid oscillation.

use std::sync::{Arc, Mutex};

use tokio::sync::watch;

const BYTES_PER_MEBIBYTE: u64 = 1_048_576;
const MINIMUM_RECOVERY_MARGIN_BYTES: u64 = 256 * BYTES_PER_MEBIBYTE;
const DIVISOR_FOR_RECOVERY_MARGIN: u64 = 4;
const DIVISOR_FOR_SEVERE_PRESSURE: u64 = 2;
const REQUIRED_CONSECUTIVE_PRESSURE_SAMPLES: u8 = 2;
const REQUIRED_CONSECUTIVE_RECOVERY_SAMPLES: u8 = 3;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ReasonOfAdaptiveTrialAdmissionChange {
    MemoryPressure,
    MemoryRecovered,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct ChangeOfAdaptiveTrialAdmission {
    pub previous_capacity: usize,
    pub current_capacity: usize,
    pub reason: ReasonOfAdaptiveTrialAdmissionChange,
}

#[derive(Clone)]
pub struct PolicyOfAdaptiveTrialAdmission {
    inner: Arc<InnerOfAdaptiveTrialAdmission>,
}

struct InnerOfAdaptiveTrialAdmission {
    maximum_capacity: usize,
    minimum_available_memory_bytes: Option<u64>,
    recovery_threshold_bytes: Option<u64>,
    state: Mutex<StateOfAdaptiveTrialAdmission>,
    changes: watch::Sender<usize>,
}

struct StateOfAdaptiveTrialAdmission {
    current_capacity: usize,
    consecutive_pressure_samples: u8,
    consecutive_recovery_samples: u8,
    severe_pressure_observed: bool,
}

impl PolicyOfAdaptiveTrialAdmission {
    /// Creates a policy whose startup-resolved capacity remains the hard upper bound.
    /// When memory headroom could not be measured at startup, runtime adaptation is
    /// disabled rather than interpreting missing samples as evidence of available memory.
    pub fn new(maximum_capacity: usize, minimum_available_memory_bytes: Option<u64>) -> Self {
        let minimum_available_memory_bytes =
            minimum_available_memory_bytes.filter(|bytes| *bytes > 0);
        let recovery_threshold_bytes = minimum_available_memory_bytes.map(|minimum| {
            minimum.saturating_add(
                (minimum / DIVISOR_FOR_RECOVERY_MARGIN).max(MINIMUM_RECOVERY_MARGIN_BYTES),
            )
        });
        let (changes, _) = watch::channel(maximum_capacity);

        Self {
            inner: Arc::new(InnerOfAdaptiveTrialAdmission {
                maximum_capacity,
                minimum_available_memory_bytes,
                recovery_threshold_bytes,
                state: Mutex::new(StateOfAdaptiveTrialAdmission {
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

    /// Subscribes to effective-capacity changes so a paused dispatcher can wake when
    /// memory headroom recovers, without polling or holding an execution slot.
    pub fn subscribe(&self) -> watch::Receiver<usize> {
        self.inner.changes.subscribe()
    }

    /// Applies one memory sample. `None` means the active source could not be sampled;
    /// the policy preserves its capacity and breaks both streaks without inferring recovery.
    pub fn observe_available_memory(
        &self,
        available_memory_bytes: Option<u64>,
    ) -> Option<ChangeOfAdaptiveTrialAdmission> {
        let minimum_available_memory_bytes = self.inner.minimum_available_memory_bytes?;
        let recovery_threshold_bytes = self.inner.recovery_threshold_bytes?;
        if self.inner.maximum_capacity == 0 {
            return None;
        }
        let Some(available_memory_bytes) = available_memory_bytes else {
            let mut state = self
                .inner
                .state
                .lock()
                .unwrap_or_else(std::sync::PoisonError::into_inner);
            state.consecutive_pressure_samples = 0;
            state.consecutive_recovery_samples = 0;
            state.severe_pressure_observed = false;
            return None;
        };

        let mut state = self
            .inner
            .state
            .lock()
            .unwrap_or_else(std::sync::PoisonError::into_inner);
        let previous_capacity = state.current_capacity;
        let mut reason = None;

        if available_memory_bytes < minimum_available_memory_bytes {
            state.consecutive_recovery_samples = 0;
            state.consecutive_pressure_samples =
                state.consecutive_pressure_samples.saturating_add(1);
            let severe_pressure_threshold =
                minimum_available_memory_bytes / DIVISOR_FOR_SEVERE_PRESSURE;
            state.severe_pressure_observed |= available_memory_bytes < severe_pressure_threshold;

            if state.consecutive_pressure_samples >= REQUIRED_CONSECUTIVE_PRESSURE_SAMPLES {
                state.current_capacity = if state.severe_pressure_observed {
                    0
                } else {
                    state.current_capacity.saturating_sub(1)
                };
                state.consecutive_pressure_samples = 0;
                state.severe_pressure_observed = false;
                reason = Some(ReasonOfAdaptiveTrialAdmissionChange::MemoryPressure);
            }
        } else if available_memory_bytes >= recovery_threshold_bytes {
            state.consecutive_pressure_samples = 0;
            state.severe_pressure_observed = false;
            state.consecutive_recovery_samples =
                state.consecutive_recovery_samples.saturating_add(1);

            if state.consecutive_recovery_samples >= REQUIRED_CONSECUTIVE_RECOVERY_SAMPLES {
                state.current_capacity = state
                    .current_capacity
                    .saturating_add(1)
                    .min(self.inner.maximum_capacity);
                state.consecutive_recovery_samples = 0;
                reason = Some(ReasonOfAdaptiveTrialAdmissionChange::MemoryRecovered);
            }
        } else {
            // The hysteresis band is deliberately neutral. A sample inside it breaks
            // both streaks and cannot cause either a reduction or a recovery.
            state.consecutive_pressure_samples = 0;
            state.consecutive_recovery_samples = 0;
            state.severe_pressure_observed = false;
        }

        let current_capacity = state.current_capacity;
        drop(state);

        if current_capacity == previous_capacity {
            return None;
        }

        self.inner.changes.send_replace(current_capacity);
        Some(ChangeOfAdaptiveTrialAdmission {
            previous_capacity,
            current_capacity,
            reason: reason.expect("a capacity change must have a transition reason"),
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const MAXIMUM_CAPACITY: usize = 4;
    const MINIMUM_AVAILABLE_MEMORY_BYTES: u64 = 2_000 * BYTES_PER_MEBIBYTE;
    const RECOVERY_MARGIN_BYTES: u64 = 500 * BYTES_PER_MEBIBYTE;
    const RECOVERY_THRESHOLD_BYTES: u64 = MINIMUM_AVAILABLE_MEMORY_BYTES + RECOVERY_MARGIN_BYTES;

    fn policy() -> PolicyOfAdaptiveTrialAdmission {
        PolicyOfAdaptiveTrialAdmission::new(MAXIMUM_CAPACITY, Some(MINIMUM_AVAILABLE_MEMORY_BYTES))
    }

    #[test]
    fn keeps_the_startup_capacity_until_pressure_is_confirmed() {
        let policy = policy();

        assert_eq!(policy.current_capacity(), MAXIMUM_CAPACITY);
        assert_eq!(policy.observe_available_memory(None), None);
        assert_eq!(
            policy.observe_available_memory(Some(MINIMUM_AVAILABLE_MEMORY_BYTES - 1)),
            None
        );
        assert_eq!(policy.current_capacity(), MAXIMUM_CAPACITY);

        let change = policy
            .observe_available_memory(Some(MINIMUM_AVAILABLE_MEMORY_BYTES - 1))
            .expect("the second consecutive pressure sample should reduce capacity");
        assert_eq!(change.previous_capacity, MAXIMUM_CAPACITY);
        assert_eq!(change.current_capacity, MAXIMUM_CAPACITY - 1);
        assert_eq!(
            change.reason,
            ReasonOfAdaptiveTrialAdmissionChange::MemoryPressure
        );
    }

    #[test]
    fn missing_samples_break_pressure_streaks_without_changing_capacity() {
        let policy = policy();
        let pressure_sample = MINIMUM_AVAILABLE_MEMORY_BYTES - 1;

        assert_eq!(policy.observe_available_memory(Some(pressure_sample)), None);
        assert_eq!(policy.observe_available_memory(None), None);
        assert_eq!(policy.observe_available_memory(Some(pressure_sample)), None);
        assert_eq!(policy.current_capacity(), MAXIMUM_CAPACITY);
        assert!(
            policy
                .observe_available_memory(Some(pressure_sample))
                .is_some()
        );
        assert_eq!(policy.current_capacity(), MAXIMUM_CAPACITY - 1);
    }

    #[test]
    fn severe_pressure_stops_new_admission_without_preempting_existing_trials() {
        let policy = policy();
        let severe_pressure = MINIMUM_AVAILABLE_MEMORY_BYTES / DIVISOR_FOR_SEVERE_PRESSURE - 1;

        policy.observe_available_memory(Some(severe_pressure));
        let change = policy
            .observe_available_memory(Some(severe_pressure))
            .expect("confirmed severe pressure should stop new Trial admission");

        assert_eq!(change.current_capacity, 0);
        assert_eq!(policy.maximum_capacity(), MAXIMUM_CAPACITY);
    }

    #[test]
    fn severe_pressure_is_latched_until_the_pressure_transition_is_confirmed() {
        let policy = policy();
        let severe_pressure = MINIMUM_AVAILABLE_MEMORY_BYTES / DIVISOR_FOR_SEVERE_PRESSURE - 1;
        let moderate_pressure = MINIMUM_AVAILABLE_MEMORY_BYTES - 1;

        assert_eq!(policy.observe_available_memory(Some(severe_pressure)), None);
        let change = policy
            .observe_available_memory(Some(moderate_pressure))
            .expect("the confirmed pressure transition should retain the severe sample");

        assert_eq!(change.current_capacity, 0);
    }

    #[test]
    fn capacity_recovers_one_slot_after_three_consecutive_healthy_samples() {
        let policy = policy();
        for _ in 0..REQUIRED_CONSECUTIVE_PRESSURE_SAMPLES {
            policy.observe_available_memory(Some(MINIMUM_AVAILABLE_MEMORY_BYTES - 1));
        }
        assert_eq!(policy.current_capacity(), MAXIMUM_CAPACITY - 1);

        for _ in 0..REQUIRED_CONSECUTIVE_RECOVERY_SAMPLES - 1 {
            assert_eq!(
                policy.observe_available_memory(Some(RECOVERY_THRESHOLD_BYTES)),
                None
            );
        }
        let change = policy
            .observe_available_memory(Some(RECOVERY_THRESHOLD_BYTES))
            .expect("the third consecutive healthy sample should restore one slot");

        assert_eq!(change.current_capacity, MAXIMUM_CAPACITY);
        assert_eq!(
            change.reason,
            ReasonOfAdaptiveTrialAdmissionChange::MemoryRecovered
        );
    }

    #[test]
    fn hysteresis_band_breaks_both_pressure_and_recovery_streaks() {
        let policy = policy();
        let hysteresis_band_sample = MINIMUM_AVAILABLE_MEMORY_BYTES + 1;

        policy.observe_available_memory(Some(MINIMUM_AVAILABLE_MEMORY_BYTES - 1));
        assert_eq!(
            policy.observe_available_memory(Some(hysteresis_band_sample)),
            None
        );
        assert_eq!(
            policy.observe_available_memory(Some(MINIMUM_AVAILABLE_MEMORY_BYTES - 1)),
            None
        );
        assert_eq!(policy.current_capacity(), MAXIMUM_CAPACITY);
    }

    #[test]
    fn recovery_never_exceeds_the_startup_capacity() {
        let policy = PolicyOfAdaptiveTrialAdmission::new(1, Some(MINIMUM_AVAILABLE_MEMORY_BYTES));
        for _ in 0..REQUIRED_CONSECUTIVE_RECOVERY_SAMPLES * 3 {
            policy.observe_available_memory(Some(RECOVERY_THRESHOLD_BYTES));
        }
        assert_eq!(policy.current_capacity(), 1);
    }

    #[test]
    fn missing_memory_threshold_disables_runtime_adaptation() {
        let policy = PolicyOfAdaptiveTrialAdmission::new(MAXIMUM_CAPACITY, None);

        for _ in 0..REQUIRED_CONSECUTIVE_PRESSURE_SAMPLES * 3 {
            policy.observe_available_memory(Some(0));
        }

        assert_eq!(policy.current_capacity(), MAXIMUM_CAPACITY);
    }

    #[tokio::test]
    async fn subscribers_are_notified_when_the_effective_capacity_changes() {
        let policy = policy();
        let mut changes = policy.subscribe();

        for _ in 0..REQUIRED_CONSECUTIVE_PRESSURE_SAMPLES {
            policy.observe_available_memory(Some(MINIMUM_AVAILABLE_MEMORY_BYTES - 1));
        }

        changes
            .changed()
            .await
            .expect("a policy subscriber should observe the capacity transition");
        assert_eq!(*changes.borrow(), MAXIMUM_CAPACITY - 1);
    }
}
