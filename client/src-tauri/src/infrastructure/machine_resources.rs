//! Read-only hardware capabilities and live system resource measurements.
//!
//! CPU utilization is informational, not a trial-slot ceiling. Rust uses the process cgroup
//! memory limits exposed by `sysinfo` (when present) together with host memory availability
//! for memory-safety admission.

use std::sync::Mutex;

use serde::{Serialize, Serializer};
use sysinfo::{CpuRefreshKind, MemoryRefreshKind, RefreshKind, System};

#[cfg(target_os = "linux")]
use sysinfo::{Pid, ProcessRefreshKind, ProcessesToUpdate};

pub const EVENT_OF_MACHINE_RESOURCE_USAGE: &str = "machine-resource-usage";
pub const INTERVAL_OF_MACHINE_RESOURCE_SAMPLING_IN_SECONDS: u64 = 2;

/// Returns the parallelism available to this process, never less than one.
pub fn available_parallelism_of_process() -> usize {
    std::thread::available_parallelism()
        .map_or(1, usize::from)
        .max(1)
}

/// Hardware facts used for diagnostics and the runtime memory-safety admission plan.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct MemoryLimitsOfProcess {
    pub total_memory_bytes: u64,
    pub available_memory_bytes: u64,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct CapabilitiesOfMachine {
    pub cpu_model: String,
    pub physical_core_count: Option<usize>,
    pub logical_processor_count: usize,
    pub available_parallelism: usize,
    pub total_memory_bytes: u64,
    pub available_memory_bytes: u64,
    pub operating_system: String,
    pub architecture: String,
    pub cgroup_memory: Option<MemoryLimitsOfProcess>,
}

fn effective_available_memory_bytes(
    host_available_memory_bytes: Option<u64>,
    cgroup_memory: Option<MemoryLimitsOfProcess>,
) -> u64 {
    match (host_available_memory_bytes, cgroup_memory) {
        (Some(host_available), Some(cgroup)) => host_available.min(cgroup.available_memory_bytes),
        (Some(host_available), None) => host_available,
        (None, Some(cgroup)) => cgroup.available_memory_bytes,
        (None, None) => 0,
    }
}

/// Refreshes only the current process entry, avoiding a full process-table scan.
#[cfg(target_os = "linux")]
pub(crate) fn refresh_current_process(system: &mut System) -> bool {
    let process_id = Pid::from_u32(std::process::id());
    system.refresh_processes_specifics(
        ProcessesToUpdate::Some(&[process_id]),
        false,
        ProcessRefreshKind::nothing(),
    ) > 0
}

/// Creates a lightweight sysinfo handle containing only the current process.
#[cfg(target_os = "linux")]
pub(crate) fn system_with_current_process() -> Option<System> {
    let mut system = System::new().ok()?;
    refresh_current_process(&mut system).then_some(system)
}

/// Returns the current process's cgroup memory limit and remaining headroom, when available.
#[cfg(target_os = "linux")]
pub(crate) fn memory_limits_of_current_process(system: &System) -> Option<MemoryLimitsOfProcess> {
    let process_id = Pid::from_u32(std::process::id());
    let limits = system.process(process_id)?.cgroup_limits()?;
    (limits.total_memory > 0).then_some(MemoryLimitsOfProcess {
        total_memory_bytes: limits.total_memory,
        available_memory_bytes: limits.free_memory.min(limits.total_memory),
    })
}

impl CapabilitiesOfMachine {
    pub fn detect() -> Self {
        let mut system = System::new_with_specifics(
            RefreshKind::nothing()
                .with_cpu(CpuRefreshKind::nothing().with_usage())
                .with_memory(MemoryRefreshKind::nothing().with_ram()),
        )
        .ok();
        #[cfg(target_os = "linux")]
        if let Some(system) = system.as_mut() {
            refresh_current_process(system);
        }
        let process_parallelism = available_parallelism_of_process();
        let logical_processor_count = system
            .as_ref()
            .map_or(process_parallelism, |system| system.cpus().len().max(1));
        // Use the standard library's process-effective CPU estimate; do not maintain a
        // separate affinity or CPU-quota parser. Process-cgroup memory is only used for safety.
        let available_parallelism = process_parallelism;
        #[cfg(target_os = "linux")]
        let cgroup_memory = system.as_ref().and_then(memory_limits_of_current_process);
        #[cfg(not(target_os = "linux"))]
        let cgroup_memory = None;
        let total_memory_bytes = system.as_ref().map_or(0, System::total_memory);
        let host_available_memory_bytes = system
            .as_ref()
            .filter(|system| system.total_memory() > 0)
            .map(|system| system.available_memory().min(system.total_memory()));
        let available_memory_bytes =
            effective_available_memory_bytes(host_available_memory_bytes, cgroup_memory);

        Self {
            cpu_model: system
                .as_ref()
                .and_then(|system| system.cpus().first())
                .map(|cpu| cpu.brand().trim().to_owned())
                .filter(|brand| !brand.is_empty())
                .unwrap_or_else(|| "Unknown processor".to_owned()),
            physical_core_count: System::physical_core_count()
                .ok()
                .filter(|count| *count > 0),
            logical_processor_count,
            available_parallelism,
            total_memory_bytes,
            available_memory_bytes,
            operating_system: System::long_os_version()
                .or_else(|_| System::name())
                .unwrap_or_else(|_| std::env::consts::OS.to_owned()),
            architecture: std::env::consts::ARCH.to_owned(),
            cgroup_memory,
        }
    }
}

/// A point-in-time system-wide CPU and memory measurement.
#[derive(Debug, Clone, Copy, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct UsageOfMachineResources {
    /// Overall system CPU utilization, from 0.0 to 100.0.
    pub cpu_usage_percent: f32,
    #[serde(serialize_with = "serialize_memory_bytes_as_decimal_string")]
    pub used_memory_bytes: u64,
    #[serde(serialize_with = "serialize_memory_bytes_as_decimal_string")]
    pub total_memory_bytes: u64,
    #[serde(serialize_with = "serialize_memory_bytes_as_decimal_string")]
    pub available_memory_bytes: u64,
    /// The current runtime-admitted trial ceiling and its immutable startup maximum.
    pub effective_trial_slot_capacity: u32,
    pub maximum_trial_slot_capacity: u32,
    /// Internal signal quality; it is intentionally not part of the frontend event.
    #[serde(skip)]
    pub(crate) memory_measurement_is_available: bool,
}

impl UsageOfMachineResources {
    pub fn set_trial_slot_capacities(
        &mut self,
        effective_trial_slot_capacity: usize,
        maximum_trial_slot_capacity: usize,
    ) {
        let maximum_trial_slot_capacity =
            u32::try_from(maximum_trial_slot_capacity).unwrap_or(u32::MAX);
        let effective_trial_slot_capacity =
            u32::try_from(effective_trial_slot_capacity).unwrap_or(u32::MAX);
        self.effective_trial_slot_capacity =
            effective_trial_slot_capacity.min(maximum_trial_slot_capacity);
        self.maximum_trial_slot_capacity = maximum_trial_slot_capacity;
    }
}

fn serialize_memory_bytes_as_decimal_string<S>(
    bytes: &u64,
    serializer: S,
) -> Result<S::Ok, S::Error>
where
    S: Serializer,
{
    serializer.serialize_str(&bytes.to_string())
}

/// Maintains sysinfo's sampling state so CPU utilization can be measured over time.
/// The total-memory value comes from the app's shared startup capability snapshot.
pub struct MonitorOfMachineResources {
    system: Mutex<Option<System>>,
    total_memory_bytes: u64,
}

impl MonitorOfMachineResources {
    pub fn new(total_memory_bytes: u64) -> Self {
        let system = System::new_with_specifics(
            RefreshKind::nothing()
                .with_cpu(CpuRefreshKind::nothing().with_usage())
                .with_memory(MemoryRefreshKind::nothing().with_ram()),
        );
        let system = match system {
            Ok(system) => Some(system),
            Err(error) => {
                tracing::warn!(%error, "System resource monitoring is unavailable");
                None
            }
        };

        Self {
            system: Mutex::new(system),
            total_memory_bytes,
        }
    }

    /// Refreshes system-wide measurements. CPU utilization is sampled relative to
    /// the previous refresh; callers should poll periodically for meaningful values.
    pub fn sample(&self) -> UsageOfMachineResources {
        let mut system = self
            .system
            .lock()
            .expect("machine resource monitor lock was poisoned");
        let total_memory_bytes = self.total_memory_bytes;
        let Some(system) = system.as_mut() else {
            return UsageOfMachineResources {
                cpu_usage_percent: 0.0,
                used_memory_bytes: 0,
                total_memory_bytes,
                available_memory_bytes: total_memory_bytes,
                effective_trial_slot_capacity: 0,
                maximum_trial_slot_capacity: 0,
                memory_measurement_is_available: false,
            };
        };

        system.refresh_cpu_usage();
        system.refresh_memory_specifics(MemoryRefreshKind::nothing().with_ram());

        let available_memory_bytes = system.available_memory().min(total_memory_bytes);

        UsageOfMachineResources {
            cpu_usage_percent: system.global_cpu_usage(),
            used_memory_bytes: total_memory_bytes - available_memory_bytes,
            total_memory_bytes,
            available_memory_bytes,
            effective_trial_slot_capacity: 0,
            maximum_trial_slot_capacity: 0,
            memory_measurement_is_available: total_memory_bytes > 0,
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn detects_a_nonzero_parallelism_and_platform_information() {
        assert!(available_parallelism_of_process() >= 1);
        let capabilities = CapabilitiesOfMachine::detect();

        assert!(capabilities.available_parallelism >= 1);
        assert!(capabilities.logical_processor_count >= 1);
        assert!(!capabilities.architecture.is_empty());
        assert!(!capabilities.operating_system.is_empty());
    }

    #[test]
    fn cgroup_headroom_is_used_when_host_memory_is_unavailable() {
        let cgroup_memory = Some(MemoryLimitsOfProcess {
            total_memory_bytes: 8_192,
            available_memory_bytes: 6_144,
        });

        assert_eq!(effective_available_memory_bytes(None, cgroup_memory), 6_144);
    }

    #[test]
    fn effective_memory_headroom_uses_the_stricter_host_and_cgroup_sample() {
        let cgroup_memory = Some(MemoryLimitsOfProcess {
            total_memory_bytes: 8_192,
            available_memory_bytes: 6_144,
        });

        assert_eq!(
            effective_available_memory_bytes(Some(4_096), cgroup_memory),
            4_096
        );
    }

    #[test]
    fn host_memory_is_used_when_the_process_has_no_cgroup_limit() {
        assert_eq!(effective_available_memory_bytes(Some(12_288), None), 12_288);
    }

    #[test]
    fn unavailable_memory_sources_report_no_headroom() {
        assert_eq!(effective_available_memory_bytes(None, None), 0);
    }

    #[test]
    fn resource_monitor_reports_consistent_memory_measurements() {
        let capabilities = CapabilitiesOfMachine::detect();
        let monitor = MonitorOfMachineResources::new(capabilities.total_memory_bytes);
        let usage = monitor.sample();

        assert!(usage.cpu_usage_percent.is_finite());
        assert!((0.0..=100.0).contains(&usage.cpu_usage_percent));
        assert!(usage.available_memory_bytes <= usage.total_memory_bytes);
        assert_eq!(
            usage.used_memory_bytes,
            usage.total_memory_bytes - usage.available_memory_bytes
        );
        assert_eq!(usage.total_memory_bytes, capabilities.total_memory_bytes);
    }

    #[test]
    fn memory_measurement_is_unavailable_when_total_memory_could_not_be_detected() {
        let monitor = MonitorOfMachineResources::new(0);
        let usage = monitor.sample();

        assert_eq!(usage.total_memory_bytes, 0);
        assert!(!usage.memory_measurement_is_available);
    }

    #[test]
    fn serializes_memory_byte_counts_as_exact_decimal_strings() {
        let usage = UsageOfMachineResources {
            cpu_usage_percent: 0.0,
            used_memory_bytes: u64::MAX,
            total_memory_bytes: u64::MAX,
            available_memory_bytes: 0,
            effective_trial_slot_capacity: 0,
            maximum_trial_slot_capacity: 0,
            memory_measurement_is_available: true,
        };

        let serialized = serde_json::to_value(usage).expect("resource usage should serialize");

        assert_eq!(serialized["usedMemoryBytes"], u64::MAX.to_string());
        assert_eq!(serialized["totalMemoryBytes"], u64::MAX.to_string());
        assert_eq!(serialized["availableMemoryBytes"], "0");
        assert_eq!(serialized["effectiveTrialSlotCapacity"], 0);
        assert_eq!(serialized["maximumTrialSlotCapacity"], 0);
        assert!(serialized.get("memoryMeasurementIsAvailable").is_none());
    }

    #[test]
    fn trial_slot_capacity_conversion_is_saturating_and_preserves_the_upper_bound() {
        let capabilities = CapabilitiesOfMachine::detect();
        let monitor = MonitorOfMachineResources::new(capabilities.total_memory_bytes);
        let mut usage = monitor.sample();
        usage.set_trial_slot_capacities(2, 4);

        assert_eq!(usage.effective_trial_slot_capacity, 2);
        assert_eq!(usage.maximum_trial_slot_capacity, 4);

        usage.set_trial_slot_capacities(5, 4);
        assert_eq!(usage.effective_trial_slot_capacity, 4);
        assert_eq!(usage.maximum_trial_slot_capacity, 4);
    }
}
