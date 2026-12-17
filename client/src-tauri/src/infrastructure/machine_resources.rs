//! Read-only hardware capabilities and live system resource measurements.
//!
//! CPU utilization and parallelism measurements are informational, not trial-slot ceilings.
//! Rust uses the effective host/cgroup memory limit and available headroom for memory-safety
//! admission; the operating system remains responsible for CPU scheduling and hard memory
//! containment.

use std::sync::Mutex;

use serde::{Serialize, Serializer};
use sysinfo::{CpuRefreshKind, MemoryRefreshKind, RefreshKind, System};

use super::resource_probe::{
    DiagnosticsOfMachineResources, detect_diagnostics_of_machine_resources,
    detect_online_logical_processor_count, effective_cpu_parallelism,
};

pub const EVENT_OF_MACHINE_RESOURCE_USAGE: &str = "machine-resource-usage";
pub const INTERVAL_OF_MACHINE_RESOURCE_SAMPLING_IN_SECONDS: u64 = 2;

/// Returns the parallelism available to this process, never less than one.
pub fn available_parallelism_of_process() -> usize {
    std::thread::available_parallelism()
        .map_or(1, usize::from)
        .max(1)
}

/// Hardware facts used for diagnostics and the runtime memory-safety admission plan.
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
    pub resource_diagnostics: DiagnosticsOfMachineResources,
}

fn effective_available_memory_bytes(
    total_memory_bytes: u64,
    host_available_memory_bytes: u64,
    diagnostics: &DiagnosticsOfMachineResources,
) -> u64 {
    match (
        diagnostics.cgroup_status,
        diagnostics.cgroup_memory_limit_bytes,
        diagnostics.cgroup_memory_available_bytes,
    ) {
        ("unreadable", _, _) => 0,
        (_, Some(_), Some(cgroup_available)) if total_memory_bytes == 0 => cgroup_available,
        (_, Some(_), Some(cgroup_available)) => host_available_memory_bytes.min(cgroup_available),
        (_, Some(_), None) => 0,
        _ => host_available_memory_bytes,
    }
}

impl CapabilitiesOfMachine {
    pub fn detect() -> Self {
        let system = System::new_with_specifics(
            RefreshKind::nothing()
                .with_cpu(CpuRefreshKind::everything())
                .with_memory(MemoryRefreshKind::everything()),
        )
        .ok();
        let process_parallelism = available_parallelism_of_process();
        let fallback_logical_processor_count = system
            .as_ref()
            .map_or(process_parallelism, |system| system.cpus().len().max(1));
        let logical_processor_count =
            detect_online_logical_processor_count(fallback_logical_processor_count);
        let resource_diagnostics = detect_diagnostics_of_machine_resources();
        let available_parallelism = effective_cpu_parallelism(
            process_parallelism,
            logical_processor_count,
            resource_diagnostics.affinity_processor_count,
            resource_diagnostics.cgroup_cpu_quota_millicores,
        );
        let total_memory_bytes = system.as_ref().map_or(0, System::total_memory);
        let host_available_memory_bytes = system
            .as_ref()
            .map_or(0, System::available_memory)
            .min(total_memory_bytes);
        let available_memory_bytes = effective_available_memory_bytes(
            total_memory_bytes,
            host_available_memory_bytes,
            &resource_diagnostics,
        );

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
            resource_diagnostics,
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
                .with_cpu(CpuRefreshKind::everything())
                .with_memory(MemoryRefreshKind::everything()),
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
        system.refresh_memory();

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
    fn finite_cgroup_headroom_is_usable_when_host_memory_totals_are_unavailable() {
        let diagnostics = DiagnosticsOfMachineResources {
            cgroup_status: "readable",
            cgroup_version: Some(2),
            cgroup_memory_limit_bytes: Some(8_192),
            cgroup_memory_available_bytes: Some(6_144),
            ..Default::default()
        };

        assert_eq!(effective_available_memory_bytes(0, 0, &diagnostics), 6_144);
    }

    #[test]
    fn effective_memory_headroom_uses_the_stricter_host_and_cgroup_sample() {
        let diagnostics = DiagnosticsOfMachineResources {
            cgroup_status: "readable",
            cgroup_version: Some(2),
            cgroup_memory_limit_bytes: Some(8_192),
            cgroup_memory_available_bytes: Some(6_144),
            ..Default::default()
        };

        assert_eq!(
            effective_available_memory_bytes(16_384, 4_096, &diagnostics),
            4_096
        );
    }

    #[test]
    fn unreadable_or_incomplete_finite_cgroup_memory_fails_closed() {
        let unreadable = DiagnosticsOfMachineResources {
            cgroup_status: "unreadable",
            ..Default::default()
        };
        let missing_usage = DiagnosticsOfMachineResources {
            cgroup_status: "readable",
            cgroup_memory_limit_bytes: Some(8_192),
            cgroup_memory_available_bytes: None,
            ..Default::default()
        };

        assert_eq!(
            effective_available_memory_bytes(16_384, 12_288, &unreadable),
            0
        );
        assert_eq!(
            effective_available_memory_bytes(16_384, 12_288, &missing_usage),
            0
        );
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
