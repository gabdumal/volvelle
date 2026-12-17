//! Adaptive runtime target selection for new Trial admission.
//!
//! The startup-resolved capacity is a hard upper bound. The operating target starts at
//! the full resource-admitted capacity so Simulations use available machine resources
//! immediately. Sustained CPU/latency pressure can lower the target; after recovery,
//! measured throughput probes can restore slots. Independent memory admission remains
//! an additional ceiling. Existing Trials are never preempted: this policy only
//! controls whether the coordinator may claim additional Trials.

use std::{
    sync::{Arc, Mutex},
    time::{Duration, Instant},
};

use tokio::sync::watch;

const BYTES_PER_MEBIBYTE: u64 = 1_048_576;
const MINIMUM_RECOVERY_MARGIN_BYTES: u64 = 256 * BYTES_PER_MEBIBYTE;
const DIVISOR_FOR_RECOVERY_MARGIN: u64 = 4;
const DIVISOR_FOR_SEVERE_PRESSURE: u64 = 2;
const REQUIRED_CONSECUTIVE_PRESSURE_SAMPLES: u8 = 2;
const REQUIRED_CONSECUTIVE_RECOVERY_SAMPLES: u8 = 3;

// Milestone E defaults are deliberately conservative. These are controller safeguards,
// not hardware calibration results or production concurrency approvals.
const PERFORMANCE_WINDOW: Duration = Duration::from_secs(20);
const PERFORMANCE_COOLDOWN: Duration = Duration::from_secs(60);
const MINIMUM_COMPLETED_TRIALS_PER_WINDOW: usize = 8;
const CPU_HEADROOM_THRESHOLD_PERCENT: f32 = 65.0;
const CPU_SATURATION_THRESHOLD_PERCENT: f32 = 85.0;
const CPU_CRITICAL_THRESHOLD_PERCENT: f32 = 95.0;
const MINIMUM_MARGINAL_THROUGHPUT_GAIN_PERCENT: f64 = 5.0;
const MAXIMUM_P95_LATENCY_REGRESSION_PERCENT: f64 = 20.0;
const REQUIRED_CONSECUTIVE_HEALTHY_WINDOWS: u8 = 2;
const REQUIRED_CONSECUTIVE_SATURATION_WINDOWS: u8 = 2;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ReasonOfAdaptiveTrialAdmissionChange {
    MemoryPressure,
    MemoryRecovered,
    PerformanceProbeStarted,
    PerformanceProbeRejectedThroughput,
    PerformanceProbeRejectedLatency,
    PerformanceProbeRejectedCpu,
    PerformanceProbeInvalidatedByMemoryChange,
    PerformanceSaturation,
    PerformanceLatencyRegression,
    PerformanceTargetReset,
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
    minimum_memory_headroom_bytes: Option<u64>,
    per_trial_slot_memory_budget_bytes: Option<u64>,
    state: Mutex<StateOfAdaptiveTrialAdmission>,
    changes: watch::Sender<usize>,
}

struct StateOfAdaptiveTrialAdmission {
    current_capacity: usize,
    memory_capacity: usize,
    operating_target_capacity: usize,
    operating_target_ceiling: usize,
    consecutive_pressure_samples: u8,
    consecutive_recovery_samples: u8,
    severe_pressure_observed: bool,
    performance_window_started_at: Instant,
    cpu_usage_percent_total: f64,
    cpu_sample_count: usize,
    completion_durations: Vec<Duration>,
    consecutive_healthy_windows: u8,
    consecutive_saturation_windows: u8,
    baseline_metrics: Option<MetricsOfOperatingTarget>,
    probe: Option<ProbeOfOperatingTarget>,
    cooldown_until: Option<Instant>,
}

#[derive(Debug, Clone, Copy)]
struct MetricsOfOperatingTarget {
    throughput_per_second: f64,
    p95_latency: Duration,
}

#[derive(Debug, Clone, Copy)]
struct ProbeOfOperatingTarget {
    previous_capacity: usize,
    baseline_metrics: MetricsOfOperatingTarget,
}

impl PolicyOfAdaptiveTrialAdmission {
    /// Creates a policy whose startup-resolved capacity remains the hard upper bound.
    /// `minimum_memory_headroom_bytes` is the free system/application reserve to preserve
    /// after the JVM has started; each additional logical Trial slot consumes its own
    /// marginal budget. When this reserve cannot be measured, memory adaptation is
    /// disabled rather than interpreting missing samples as evidence of available memory.
    /// Production starts at the full machine-admitted capacity. Live memory and CPU
    /// pressure can still reduce new admission, and the controller can probe back up
    /// after conditions recover.
    pub fn new(
        maximum_capacity: usize,
        minimum_memory_headroom_bytes: Option<u64>,
        per_trial_slot_memory_budget_bytes: Option<u64>,
    ) -> Self {
        Self::new_with_initial_target(
            maximum_capacity,
            minimum_memory_headroom_bytes,
            per_trial_slot_memory_budget_bytes,
            maximum_capacity,
        )
    }

    /// Creates a policy with an explicit startup target for controller and coordinator tests.
    #[cfg(test)]
    pub(crate) fn new_with_initial_target_for_test(
        maximum_capacity: usize,
        initial_target_capacity: usize,
    ) -> Self {
        Self::new_with_initial_target(maximum_capacity, None, None, initial_target_capacity)
    }

    #[cfg(test)]
    fn new_with_test_resource_budget(
        maximum_capacity: usize,
        minimum_memory_headroom_bytes: u64,
        per_trial_slot_memory_budget_bytes: u64,
        initial_target_capacity: usize,
    ) -> Self {
        Self::new_with_initial_target(
            maximum_capacity,
            Some(minimum_memory_headroom_bytes),
            Some(per_trial_slot_memory_budget_bytes),
            initial_target_capacity,
        )
    }

    fn new_with_initial_target(
        maximum_capacity: usize,
        minimum_memory_headroom_bytes: Option<u64>,
        per_trial_slot_memory_budget_bytes: Option<u64>,
        initial_target_capacity: usize,
    ) -> Self {
        let minimum_memory_headroom_bytes =
            minimum_memory_headroom_bytes.filter(|bytes| *bytes > 0);
        let per_trial_slot_memory_budget_bytes =
            per_trial_slot_memory_budget_bytes.filter(|bytes| *bytes > 0);
        let initial_capacity = if maximum_capacity == 0 {
            0
        } else {
            initial_target_capacity.clamp(1, maximum_capacity)
        };
        let (changes, _) = watch::channel(initial_capacity);

        Self {
            inner: Arc::new(InnerOfAdaptiveTrialAdmission {
                maximum_capacity,
                minimum_memory_headroom_bytes,
                per_trial_slot_memory_budget_bytes,
                state: Mutex::new(StateOfAdaptiveTrialAdmission {
                    current_capacity: initial_capacity,
                    memory_capacity: maximum_capacity,
                    operating_target_capacity: initial_capacity,
                    operating_target_ceiling: maximum_capacity,
                    consecutive_pressure_samples: 0,
                    consecutive_recovery_samples: 0,
                    severe_pressure_observed: false,
                    performance_window_started_at: Instant::now(),
                    cpu_usage_percent_total: 0.0,
                    cpu_sample_count: 0,
                    completion_durations: Vec::new(),
                    consecutive_healthy_windows: 0,
                    consecutive_saturation_windows: 0,
                    baseline_metrics: None,
                    probe: None,
                    cooldown_until: None,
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
    /// memory headroom or a newly selected operating target changes admission.
    pub fn subscribe(&self) -> watch::Receiver<usize> {
        self.inner.changes.subscribe()
    }

    /// Resets performance measurements for a new Simulation. The caller supplies the
    /// global resource-admitted ceiling; benchmark certification does not gate application
    /// admission. Memory admission retains its independently measured ceiling.
    pub fn begin_simulation(
        &self,
        maximum_concurrent_trials: usize,
    ) -> Option<ChangeOfAdaptiveTrialAdmission> {
        self.begin_simulation_at(maximum_concurrent_trials, Instant::now())
    }

    fn begin_simulation_at(
        &self,
        maximum_concurrent_trials: usize,
        now: Instant,
    ) -> Option<ChangeOfAdaptiveTrialAdmission> {
        let mut state = self
            .inner
            .state
            .lock()
            .unwrap_or_else(std::sync::PoisonError::into_inner);
        let previous_capacity = state.current_capacity;
        state.operating_target_ceiling = maximum_concurrent_trials.min(self.inner.maximum_capacity);
        // Keep the last accepted operating target across Simulations. This avoids
        // repeating a known CPU/latency saturation spike at every new Simulation;
        // healthy measurement windows can still probe upward after conditions recover.
        state.operating_target_capacity = state
            .operating_target_capacity
            .min(state.operating_target_ceiling);
        state.consecutive_healthy_windows = 0;
        state.consecutive_saturation_windows = 0;
        state.baseline_metrics = None;
        state.probe = None;
        state.cooldown_until = None;
        state.performance_window_started_at = now;
        state.cpu_usage_percent_total = 0.0;
        state.cpu_sample_count = 0;
        state.completion_durations.clear();
        let current_capacity = effective_capacity(&state);
        state.current_capacity = current_capacity;
        drop(state);

        self.publish_change(
            previous_capacity,
            current_capacity,
            ReasonOfAdaptiveTrialAdmissionChange::PerformanceTargetReset,
        )
    }

    /// Applies one memory sample. `None` means the active source could not be sampled;
    /// the policy preserves its capacity and breaks both streaks without inferring recovery.
    pub fn observe_available_memory(
        &self,
        available_memory_bytes: Option<u64>,
    ) -> Option<ChangeOfAdaptiveTrialAdmission> {
        let minimum_memory_headroom_bytes = self.inner.minimum_memory_headroom_bytes?;
        let per_trial_slot_memory_budget_bytes = self.inner.per_trial_slot_memory_budget_bytes?;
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
        let previous_memory_capacity = state.memory_capacity;
        let minimum_required_for_current_capacity = minimum_memory_headroom_bytes.saturating_add(
            per_trial_slot_memory_budget_bytes
                .saturating_mul(state.memory_capacity.saturating_sub(1) as u64),
        );
        let recovery_margin_bytes = (minimum_memory_headroom_bytes / DIVISOR_FOR_RECOVERY_MARGIN)
            .max(MINIMUM_RECOVERY_MARGIN_BYTES);
        let mut reason = None;

        if state.memory_capacity > 0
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
                state.memory_capacity = if state.severe_pressure_observed {
                    0
                } else {
                    state.memory_capacity.min(memory_supported_capacity)
                };
                state.consecutive_pressure_samples = 0;
                state.severe_pressure_observed = false;
                reason = Some(ReasonOfAdaptiveTrialAdmissionChange::MemoryPressure);
            }
        } else if state.memory_capacity < self.inner.maximum_capacity {
            let next_capacity = state.memory_capacity.saturating_add(1);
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
                    state.memory_capacity = next_capacity.min(self.inner.maximum_capacity);
                    state.consecutive_recovery_samples = 0;
                    reason = Some(ReasonOfAdaptiveTrialAdmissionChange::MemoryRecovered);
                }
            } else {
                // The hysteresis band is neutral. Samples below the next-slot threshold
                // cannot restore capacity, but are not pressure on currently admitted slots.
                state.consecutive_pressure_samples = 0;
                state.consecutive_recovery_samples = 0;
                state.severe_pressure_observed = false;
            }
        } else {
            state.consecutive_pressure_samples = 0;
            state.consecutive_recovery_samples = 0;
            state.severe_pressure_observed = false;
        }

        if state.memory_capacity != previous_memory_capacity {
            // A changed memory ceiling changes the operating conditions. Discard
            // in-flight measurements, baselines and streaks so comparisons never
            // span distinct memory regimes. A provisional probe is rolled back even
            // when the new ceiling still permits its candidate target.
            state.performance_window_started_at = Instant::now();
            state.cpu_usage_percent_total = 0.0;
            state.cpu_sample_count = 0;
            state.completion_durations.clear();
            state.baseline_metrics = None;
            state.consecutive_healthy_windows = 0;
            state.consecutive_saturation_windows = 0;
            if let Some(probe) = state.probe.take() {
                state.operating_target_capacity = probe.previous_capacity;
                state.cooldown_until = Some(Instant::now() + PERFORMANCE_COOLDOWN);
                if state.memory_capacity > previous_memory_capacity {
                    // A memory recovery normally raises the memory ceiling. If it
                    // instead lowers the effective capacity, report the probe rollback
                    // rather than incorrectly describing the change as a recovery.
                    reason = Some(
                        ReasonOfAdaptiveTrialAdmissionChange::PerformanceProbeInvalidatedByMemoryChange,
                    );
                }
            }
        }
        let current_capacity = effective_capacity(&state);
        state.current_capacity = current_capacity;
        drop(state);

        let Some(reason) = reason else {
            return None;
        };
        self.publish_change(previous_capacity, current_capacity, reason)
    }

    /// Records system-wide CPU usage. CPU is sampled independently of the JVM because
    /// the host's available headroom, not only Ludii's process share, constrains a useful
    /// operating target. Invalid samples are ignored and never imply that CPU is idle.
    pub fn observe_cpu_utilization(
        &self,
        cpu_usage_percent: f32,
    ) -> Option<ChangeOfAdaptiveTrialAdmission> {
        self.observe_cpu_utilization_at(cpu_usage_percent, Instant::now())
    }

    fn observe_cpu_utilization_at(
        &self,
        cpu_usage_percent: f32,
        now: Instant,
    ) -> Option<ChangeOfAdaptiveTrialAdmission> {
        if !cpu_usage_percent.is_finite() || !(0.0..=100.0).contains(&cpu_usage_percent) {
            return None;
        }
        let mut state = self
            .inner
            .state
            .lock()
            .unwrap_or_else(std::sync::PoisonError::into_inner);
        state.cpu_usage_percent_total += f64::from(cpu_usage_percent);
        state.cpu_sample_count = state.cpu_sample_count.saturating_add(1);
        self.evaluate_performance_window(&mut state, now)
    }

    /// Records a successfully executed and durably persisted Trial. Failed or unpersisted
    /// Trials are deliberately excluded, and this duration measures execution rather than
    /// queue wait or SQLite persistence time.
    pub fn record_trial_completion(
        &self,
        execution_duration: Duration,
    ) -> Option<ChangeOfAdaptiveTrialAdmission> {
        self.record_trial_completion_at(execution_duration, Instant::now())
    }

    fn record_trial_completion_at(
        &self,
        execution_duration: Duration,
        now: Instant,
    ) -> Option<ChangeOfAdaptiveTrialAdmission> {
        if execution_duration.is_zero() {
            return None;
        }
        let mut state = self
            .inner
            .state
            .lock()
            .unwrap_or_else(std::sync::PoisonError::into_inner);
        state.completion_durations.push(execution_duration);
        self.evaluate_performance_window(&mut state, now)
    }

    fn evaluate_performance_window(
        &self,
        state: &mut StateOfAdaptiveTrialAdmission,
        now: Instant,
    ) -> Option<ChangeOfAdaptiveTrialAdmission> {
        let elapsed = now.saturating_duration_since(state.performance_window_started_at);
        if elapsed < PERFORMANCE_WINDOW {
            return None;
        }

        if state.cpu_sample_count == 0
            || state.completion_durations.len() < MINIMUM_COMPLETED_TRIALS_PER_WINDOW
        {
            // Extend a sparse window rather than discarding it. Slower UCT Trials may
            // need longer than 20 seconds to produce eight samples; resetting here
            // would permanently pin those workloads at one slot. The CPU accumulator
            // keeps memory bounded while the completion sample gate is being reached.
            return None;
        }

        let previous_capacity = state.current_capacity;
        let average_cpu_percent =
            (state.cpu_usage_percent_total / state.cpu_sample_count as f64) as f32;
        let completion_durations = std::mem::take(&mut state.completion_durations);
        state.cpu_usage_percent_total = 0.0;
        state.cpu_sample_count = 0;
        state.performance_window_started_at = now;
        let metrics = metrics_for_window(&completion_durations, elapsed);

        if let Some(probe) = state.probe.take() {
            let cpu_is_saturated = average_cpu_percent >= CPU_SATURATION_THRESHOLD_PERCENT;
            let latency_regressed =
                exceeds_latency_regression(metrics.p95_latency, probe.baseline_metrics.p95_latency);
            let throughput_gain_percent = percent_change(
                probe.baseline_metrics.throughput_per_second,
                metrics.throughput_per_second,
            );

            let rejection_reason = if cpu_is_saturated {
                Some(ReasonOfAdaptiveTrialAdmissionChange::PerformanceProbeRejectedCpu)
            } else if latency_regressed {
                Some(ReasonOfAdaptiveTrialAdmissionChange::PerformanceProbeRejectedLatency)
            } else if throughput_gain_percent < MINIMUM_MARGINAL_THROUGHPUT_GAIN_PERCENT {
                Some(ReasonOfAdaptiveTrialAdmissionChange::PerformanceProbeRejectedThroughput)
            } else {
                None
            };

            if let Some(reason) = rejection_reason {
                state.operating_target_capacity = probe.previous_capacity;
                state.baseline_metrics = Some(probe.baseline_metrics);
                state.consecutive_healthy_windows = 0;
                state.consecutive_saturation_windows = 0;
                state.cooldown_until = Some(now + PERFORMANCE_COOLDOWN);
                let current_capacity = effective_capacity(state);
                state.current_capacity = current_capacity;
                return self.publish_change(previous_capacity, current_capacity, reason);
            }

            // The extra slot demonstrated a material throughput gain without excessive
            // latency regression or CPU saturation. Keep it and use the measured point as
            // the baseline for the next one-slot probe.
            state.baseline_metrics = Some(metrics);
            state.consecutive_healthy_windows = 0;
            state.consecutive_saturation_windows = 0;
            return None;
        }

        let latency_regressed = state.baseline_metrics.is_some_and(|baseline| {
            exceeds_latency_regression(metrics.p95_latency, baseline.p95_latency)
        });
        let cpu_is_critical = average_cpu_percent >= CPU_CRITICAL_THRESHOLD_PERCENT;
        let sustained_cpu_and_latency_pressure =
            average_cpu_percent >= CPU_SATURATION_THRESHOLD_PERCENT && latency_regressed;

        if cpu_is_critical || sustained_cpu_and_latency_pressure {
            state.consecutive_saturation_windows =
                state.consecutive_saturation_windows.saturating_add(1);
            state.consecutive_healthy_windows = 0;
            if state.consecutive_saturation_windows >= REQUIRED_CONSECUTIVE_SATURATION_WINDOWS
                && state.operating_target_capacity > 1
            {
                state.operating_target_capacity -= 1;
                state.baseline_metrics = None;
                state.cooldown_until = Some(now + PERFORMANCE_COOLDOWN);
                state.consecutive_saturation_windows = 0;
                let current_capacity = effective_capacity(state);
                state.current_capacity = current_capacity;
                let reason = if cpu_is_critical {
                    ReasonOfAdaptiveTrialAdmissionChange::PerformanceSaturation
                } else {
                    ReasonOfAdaptiveTrialAdmissionChange::PerformanceLatencyRegression
                };
                return self.publish_change(previous_capacity, current_capacity, reason);
            }
            return None;
        }

        state.consecutive_saturation_windows = 0;
        if average_cpu_percent <= CPU_HEADROOM_THRESHOLD_PERCENT {
            state.consecutive_healthy_windows = state.consecutive_healthy_windows.saturating_add(1);
            state.baseline_metrics = Some(metrics);

            let next_capacity = state.operating_target_capacity.saturating_add(1);
            let cooldown_elapsed = state.cooldown_until.is_none_or(|until| now >= until);
            if state.consecutive_healthy_windows >= REQUIRED_CONSECUTIVE_HEALTHY_WINDOWS
                && cooldown_elapsed
                && next_capacity <= state.operating_target_ceiling
                && next_capacity <= state.memory_capacity
            {
                let previous_target = state.operating_target_capacity;
                state.operating_target_capacity = next_capacity;
                state.probe = Some(ProbeOfOperatingTarget {
                    previous_capacity: previous_target,
                    baseline_metrics: metrics,
                });
                state.consecutive_healthy_windows = 0;
                state.cooldown_until = None;
                let current_capacity = effective_capacity(state);
                state.current_capacity = current_capacity;
                return self.publish_change(
                    previous_capacity,
                    current_capacity,
                    ReasonOfAdaptiveTrialAdmissionChange::PerformanceProbeStarted,
                );
            }
        } else {
            state.consecutive_healthy_windows = 0;
        }

        None
    }

    fn publish_change(
        &self,
        previous_capacity: usize,
        current_capacity: usize,
        reason: ReasonOfAdaptiveTrialAdmissionChange,
    ) -> Option<ChangeOfAdaptiveTrialAdmission> {
        if previous_capacity == current_capacity {
            return None;
        }
        self.inner.changes.send_replace(current_capacity);
        Some(ChangeOfAdaptiveTrialAdmission {
            previous_capacity,
            current_capacity,
            reason,
        })
    }
}

fn effective_capacity(state: &StateOfAdaptiveTrialAdmission) -> usize {
    state
        .memory_capacity
        .min(state.operating_target_capacity)
        .min(state.operating_target_ceiling)
}

fn metrics_for_window(
    completion_durations: &[Duration],
    elapsed: Duration,
) -> MetricsOfOperatingTarget {
    let mut latencies = completion_durations.to_vec();
    latencies.sort_unstable();
    // Nearest-rank p95, matching the conservative percentile convention used by the
    // benchmark tooling. The sample-count gate keeps this metric from tiny windows.
    let rank = (latencies.len() * 95).div_ceil(100).saturating_sub(1);
    MetricsOfOperatingTarget {
        throughput_per_second: completion_durations.len() as f64 / elapsed.as_secs_f64(),
        p95_latency: latencies[rank],
    }
}

fn percent_change(baseline: f64, candidate: f64) -> f64 {
    if baseline <= 0.0 {
        return 0.0;
    }
    ((candidate - baseline) / baseline) * 100.0
}

fn exceeds_latency_regression(candidate: Duration, baseline: Duration) -> bool {
    if baseline.is_zero() {
        return !candidate.is_zero();
    }
    candidate.as_secs_f64()
        > baseline.as_secs_f64() * (1.0 + MAXIMUM_P95_LATENCY_REGRESSION_PERCENT / 100.0)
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

    fn policy() -> PolicyOfAdaptiveTrialAdmission {
        PolicyOfAdaptiveTrialAdmission::new_with_test_resource_budget(
            MAXIMUM_CAPACITY,
            SYSTEM_APPLICATION_RESERVE_BYTES,
            PER_TRIAL_SLOT_MEMORY_BUDGET_BYTES,
            1,
        )
    }

    fn complete_performance_window(
        policy: &PolicyOfAdaptiveTrialAdmission,
        anchor: Instant,
        start_seconds: u64,
        cpu_percent: f32,
        execution_duration: Duration,
        completed_trials: usize,
    ) -> Option<ChangeOfAdaptiveTrialAdmission> {
        for index in 0..completed_trials {
            let offset_millis = ((index + 1) as u128 * PERFORMANCE_WINDOW.as_millis())
                / (completed_trials as u128 + 1);
            policy.record_trial_completion_at(
                execution_duration,
                anchor
                    + Duration::from_secs(start_seconds)
                    + Duration::from_millis(offset_millis as u64),
            );
        }
        let mut change = None;
        for index in 0..10 {
            let timestamp = anchor + Duration::from_secs(start_seconds + index * 2 + 1);
            change = policy.observe_cpu_utilization_at(cpu_percent, timestamp);
        }
        // The final sample closes the 20-second window after all completions have
        // entered the window, mirroring the regular two-second resource sampler.
        policy
            .observe_cpu_utilization_at(
                cpu_percent,
                anchor + Duration::from_secs(start_seconds) + PERFORMANCE_WINDOW,
            )
            .or(change)
    }

    fn memory_capacity(policy: &PolicyOfAdaptiveTrialAdmission) -> usize {
        policy
            .inner
            .state
            .lock()
            .unwrap_or_else(std::sync::PoisonError::into_inner)
            .memory_capacity
    }

    #[test]
    fn missing_memory_samples_break_pressure_streaks_without_inference() {
        let policy = policy();
        policy.begin_simulation(MAXIMUM_CAPACITY);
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
            None
        );
        assert_eq!(memory_capacity(&policy), MAXIMUM_CAPACITY - 2);
    }

    #[test]
    fn severe_memory_pressure_is_latched_until_the_pressure_transition() {
        let policy = policy();
        policy.begin_simulation(MAXIMUM_CAPACITY);
        let severe_pressure = SYSTEM_APPLICATION_RESERVE_BYTES / DIVISOR_FOR_SEVERE_PRESSURE - 1;
        let moderate_pressure = SYSTEM_APPLICATION_RESERVE_BYTES - 1;
        assert_eq!(policy.observe_available_memory(Some(severe_pressure)), None);
        policy.observe_available_memory(Some(moderate_pressure));
        assert_eq!(memory_capacity(&policy), 0);
        assert_eq!(policy.current_capacity(), 0);
    }

    #[test]
    fn memory_capacity_recovers_one_slot_after_three_healthy_samples() {
        let policy = policy();
        policy.begin_simulation(MAXIMUM_CAPACITY);
        for _ in 0..REQUIRED_CONSECUTIVE_PRESSURE_SAMPLES {
            policy.observe_available_memory(Some(PRESSURE_SAMPLE_BYTES));
        }
        assert_eq!(memory_capacity(&policy), MAXIMUM_CAPACITY - 2);

        for _ in 0..REQUIRED_CONSECUTIVE_RECOVERY_SAMPLES {
            policy.observe_available_memory(Some(RECOVERY_THRESHOLD_BYTES));
        }
        assert_eq!(memory_capacity(&policy), MAXIMUM_CAPACITY - 1);
        assert_eq!(policy.current_capacity(), 1);
    }

    #[test]
    fn memory_pressure_reduces_the_memory_ceiling_without_overriding_the_target() {
        let policy = policy();
        policy.begin_simulation(MAXIMUM_CAPACITY);
        for _ in 0..REQUIRED_CONSECUTIVE_PRESSURE_SAMPLES {
            policy.observe_available_memory(Some(0));
        }
        assert_eq!(policy.current_capacity(), 0);
    }

    #[test]
    fn memory_recovery_restores_only_the_memory_ceiling_and_never_exceeds_target() {
        let policy = policy();
        policy.begin_simulation(MAXIMUM_CAPACITY);
        for _ in 0..REQUIRED_CONSECUTIVE_PRESSURE_SAMPLES {
            policy.observe_available_memory(Some(0));
        }
        assert_eq!(policy.current_capacity(), 0);

        for _ in 0..REQUIRED_CONSECUTIVE_RECOVERY_SAMPLES {
            policy.observe_available_memory(Some(RECOVERY_THRESHOLD_BYTES));
        }
        assert_eq!(policy.current_capacity(), 1);
    }

    #[test]
    fn memory_recovery_never_exceeds_the_startup_capacity() {
        let policy = PolicyOfAdaptiveTrialAdmission::new(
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
    fn missing_memory_threshold_disables_memory_adaptation() {
        let policy = PolicyOfAdaptiveTrialAdmission::new(MAXIMUM_CAPACITY, None, None);
        policy.begin_simulation(MAXIMUM_CAPACITY);
        for _ in 0..REQUIRED_CONSECUTIVE_PRESSURE_SAMPLES * 3 {
            policy.observe_available_memory(Some(0));
        }
        assert_eq!(policy.current_capacity(), MAXIMUM_CAPACITY);
    }

    #[test]
    fn production_policy_starts_at_the_full_resource_admitted_capacity() {
        let policy = PolicyOfAdaptiveTrialAdmission::new(MAXIMUM_CAPACITY, None, None);
        assert_eq!(policy.current_capacity(), MAXIMUM_CAPACITY);
        policy.begin_simulation(MAXIMUM_CAPACITY - 2);
        assert_eq!(policy.current_capacity(), MAXIMUM_CAPACITY - 2);
    }

    #[test]
    fn accepted_cpu_downshift_is_preserved_for_the_next_simulation() {
        let policy = PolicyOfAdaptiveTrialAdmission::new(MAXIMUM_CAPACITY, None, None);
        let anchor = Instant::now();
        policy.begin_simulation_at(MAXIMUM_CAPACITY, anchor);

        complete_performance_window(
            &policy,
            anchor,
            0,
            CPU_CRITICAL_THRESHOLD_PERCENT,
            Duration::from_millis(500),
            MINIMUM_COMPLETED_TRIALS_PER_WINDOW,
        );
        complete_performance_window(
            &policy,
            anchor,
            PERFORMANCE_WINDOW.as_secs(),
            CPU_CRITICAL_THRESHOLD_PERCENT,
            Duration::from_millis(500),
            MINIMUM_COMPLETED_TRIALS_PER_WINDOW,
        );
        assert_eq!(policy.current_capacity(), MAXIMUM_CAPACITY - 1);

        policy.begin_simulation(MAXIMUM_CAPACITY);
        assert_eq!(policy.current_capacity(), MAXIMUM_CAPACITY - 1);
    }

    #[test]
    fn a_resource_ceiling_of_one_is_never_probed_upward() {
        let policy = policy();
        let anchor = Instant::now();
        policy.begin_simulation_at(1, anchor);
        for window in 0..6 {
            complete_performance_window(
                &policy,
                anchor,
                window * PERFORMANCE_WINDOW.as_secs(),
                20.0,
                Duration::from_millis(250),
                10,
            );
        }
        assert_eq!(policy.current_capacity(), 1);
    }

    #[test]
    fn accepts_a_probe_when_marginal_throughput_gain_clears_the_threshold() {
        let policy = policy();
        let anchor = Instant::now();
        policy.begin_simulation_at(MAXIMUM_CAPACITY, anchor);

        complete_performance_window(&policy, anchor, 0, 40.0, Duration::from_millis(500), 10);
        assert_eq!(policy.current_capacity(), 1);
        // The second healthy window starts a one-slot probe.
        complete_performance_window(&policy, anchor, 20, 40.0, Duration::from_millis(500), 10);
        assert_eq!(policy.current_capacity(), 2);

        let accepted =
            complete_performance_window(&policy, anchor, 40, 40.0, Duration::from_millis(500), 11);
        assert_eq!(accepted, None);
        assert_eq!(policy.current_capacity(), 2);
    }

    #[test]
    fn rejects_a_probe_when_marginal_throughput_gain_is_insufficient() {
        let policy = policy();
        let anchor = Instant::now();
        policy.begin_simulation_at(MAXIMUM_CAPACITY, anchor);
        complete_performance_window(&policy, anchor, 0, 40.0, Duration::from_millis(500), 10);
        complete_performance_window(&policy, anchor, 20, 40.0, Duration::from_millis(500), 10);
        assert_eq!(policy.current_capacity(), 2);
        let change =
            complete_performance_window(&policy, anchor, 40, 40.0, Duration::from_millis(500), 10);
        assert_eq!(policy.current_capacity(), 1);
        assert_eq!(
            change.map(|value| value.reason),
            Some(ReasonOfAdaptiveTrialAdmissionChange::PerformanceProbeRejectedThroughput)
        );
    }

    #[test]
    fn rejects_a_probe_when_p95_latency_regresses() {
        let policy = policy();
        let anchor = Instant::now();
        policy.begin_simulation_at(MAXIMUM_CAPACITY, anchor);
        complete_performance_window(&policy, anchor, 0, 40.0, Duration::from_millis(500), 10);
        complete_performance_window(&policy, anchor, 20, 40.0, Duration::from_millis(500), 10);
        assert_eq!(policy.current_capacity(), 2);
        let change =
            complete_performance_window(&policy, anchor, 40, 40.0, Duration::from_secs(1), 10);
        assert_eq!(policy.current_capacity(), 1);
        assert_eq!(
            change.map(|value| value.reason),
            Some(ReasonOfAdaptiveTrialAdmissionChange::PerformanceProbeRejectedLatency)
        );
    }

    #[test]
    fn rejects_a_probe_when_cpu_is_saturated() {
        let policy = policy();
        let anchor = Instant::now();
        policy.begin_simulation_at(MAXIMUM_CAPACITY, anchor);
        complete_performance_window(&policy, anchor, 0, 40.0, Duration::from_millis(500), 10);
        complete_performance_window(&policy, anchor, 20, 40.0, Duration::from_millis(500), 10);
        assert_eq!(policy.current_capacity(), 2);
        let change =
            complete_performance_window(&policy, anchor, 40, 90.0, Duration::from_millis(500), 10);
        assert_eq!(policy.current_capacity(), 1);
        assert_eq!(
            change.map(|value| value.reason),
            Some(ReasonOfAdaptiveTrialAdmissionChange::PerformanceProbeRejectedCpu)
        );
    }

    #[test]
    fn sustained_critical_cpu_utilization_downshifts_the_operating_target() {
        let policy = policy();
        let anchor = Instant::now();
        policy.begin_simulation_at(MAXIMUM_CAPACITY, anchor);
        complete_performance_window(&policy, anchor, 0, 40.0, Duration::from_millis(500), 10);
        complete_performance_window(&policy, anchor, 20, 40.0, Duration::from_millis(500), 10);
        assert_eq!(policy.current_capacity(), 2);
        // Accept the probe first.
        complete_performance_window(&policy, anchor, 40, 40.0, Duration::from_millis(400), 11);
        assert_eq!(policy.current_capacity(), 2);
        complete_performance_window(&policy, anchor, 60, 98.0, Duration::from_millis(400), 10);
        let change =
            complete_performance_window(&policy, anchor, 80, 98.0, Duration::from_millis(400), 10);
        assert_eq!(policy.current_capacity(), 1);
        assert_eq!(
            change.map(|value| value.reason),
            Some(ReasonOfAdaptiveTrialAdmissionChange::PerformanceSaturation)
        );
    }

    #[test]
    fn memory_downshift_cancels_probe_even_when_target_remains_within_new_ceiling() {
        let policy = policy();
        let anchor = Instant::now();
        policy.begin_simulation_at(MAXIMUM_CAPACITY, anchor);

        complete_performance_window(&policy, anchor, 0, 40.0, Duration::from_millis(500), 10);
        complete_performance_window(&policy, anchor, 20, 40.0, Duration::from_millis(500), 10);
        assert_eq!(policy.current_capacity(), 2);

        // Reduce memory capacity to 13 while the provisional operating target is
        // only 2. The memory ceiling still permits the candidate, but the probe's
        // measurements no longer describe the same resource regime.
        let available_memory =
            SYSTEM_APPLICATION_RESERVE_BYTES + 13 * PER_TRIAL_SLOT_MEMORY_BUDGET_BYTES - 1;
        for _ in 0..REQUIRED_CONSECUTIVE_PRESSURE_SAMPLES {
            policy.observe_available_memory(Some(available_memory));
        }

        assert_eq!(memory_capacity(&policy), 13);
        assert_eq!(policy.current_capacity(), 1);
        let state = policy
            .inner
            .state
            .lock()
            .unwrap_or_else(std::sync::PoisonError::into_inner);
        assert!(state.probe.is_none());
        assert!(state.baseline_metrics.is_none());
        assert!(state.completion_durations.is_empty());
        assert_eq!(state.cpu_sample_count, 0);
        assert_eq!(state.operating_target_capacity, 1);
    }

    #[test]
    fn memory_recovery_invalidates_a_probe_without_reporting_a_false_capacity_increase() {
        let policy = policy();
        policy.begin_simulation(MAXIMUM_CAPACITY);
        let reduced_memory =
            SYSTEM_APPLICATION_RESERVE_BYTES + 13 * PER_TRIAL_SLOT_MEMORY_BUDGET_BYTES - 1;
        for _ in 0..REQUIRED_CONSECUTIVE_PRESSURE_SAMPLES {
            policy.observe_available_memory(Some(reduced_memory));
        }
        assert_eq!(memory_capacity(&policy), 13);

        let anchor = Instant::now();
        policy.begin_simulation_at(MAXIMUM_CAPACITY, anchor);
        complete_performance_window(&policy, anchor, 0, 40.0, Duration::from_millis(500), 10);
        complete_performance_window(&policy, anchor, 20, 40.0, Duration::from_millis(500), 10);
        assert_eq!(policy.current_capacity(), 2);

        let recovered_memory = SYSTEM_APPLICATION_RESERVE_BYTES
            + 13 * PER_TRIAL_SLOT_MEMORY_BUDGET_BYTES
            + RECOVERY_MARGIN_BYTES;
        let mut change = None;
        for _ in 0..REQUIRED_CONSECUTIVE_RECOVERY_SAMPLES {
            change = policy.observe_available_memory(Some(recovered_memory));
        }

        assert_eq!(memory_capacity(&policy), 14);
        assert_eq!(policy.current_capacity(), 1);
        assert_eq!(
            change.map(|value| value.reason),
            Some(ReasonOfAdaptiveTrialAdmissionChange::PerformanceProbeInvalidatedByMemoryChange)
        );
    }

    #[test]
    fn sparse_completion_window_waits_for_eight_samples_without_discarding_them() {
        let policy = policy();
        let anchor = Instant::now();
        policy.begin_simulation_at(MAXIMUM_CAPACITY, anchor);

        complete_performance_window(&policy, anchor, 0, 20.0, Duration::from_millis(500), 4);
        assert_eq!(policy.current_capacity(), 1);

        // The second 20-second segment completes the same measurement window.
        // Once eight Trials have completed, the controller can collect a baseline.
        complete_performance_window(&policy, anchor, 20, 20.0, Duration::from_millis(500), 4);
        assert_eq!(policy.current_capacity(), 1);

        complete_performance_window(&policy, anchor, 40, 20.0, Duration::from_millis(500), 4);
        complete_performance_window(&policy, anchor, 60, 20.0, Duration::from_millis(500), 4);
        assert_eq!(policy.current_capacity(), 2);
    }

    #[test]
    fn performance_target_reset_preserves_the_independent_memory_ceiling() {
        let policy = policy();
        policy.begin_simulation(MAXIMUM_CAPACITY);
        for _ in 0..REQUIRED_CONSECUTIVE_PRESSURE_SAMPLES {
            policy.observe_available_memory(Some(0));
        }
        assert_eq!(policy.current_capacity(), 0);
        policy.begin_simulation(MAXIMUM_CAPACITY);
        assert_eq!(policy.current_capacity(), 0);
    }

    #[tokio::test]
    async fn subscribers_are_notified_when_the_effective_capacity_changes() {
        let policy = policy();
        policy.begin_simulation(MAXIMUM_CAPACITY);
        let mut changes = policy.subscribe();

        for _ in 0..REQUIRED_CONSECUTIVE_PRESSURE_SAMPLES {
            policy.observe_available_memory(Some(0));
        }

        changes
            .changed()
            .await
            .expect("a policy subscriber should observe the capacity transition");
        assert_eq!(*changes.borrow(), 0);
    }
}
