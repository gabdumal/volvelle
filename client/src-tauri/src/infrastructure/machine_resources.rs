//! Read-only host capabilities and periodic system resource measurements.

use std::sync::Mutex;

use serde::{Serialize, Serializer};
use sysinfo::{CpuRefreshKind, MemoryRefreshKind, RefreshKind, System};

pub const EVENT_OF_MACHINE_RESOURCE_USAGE: &str = "machine-resource-usage";
pub const INTERVAL_OF_MACHINE_RESOURCE_SAMPLING_IN_SECONDS: u64 = 2;

/// Returns the parallelism available to this process, never less than one.
///
/// The application and generated command DTOs use `u32` for execution capacities, so
/// process parallelism is saturated at that representation boundary here.
pub fn available_parallelism_of_process() -> u32 {
    std::thread::available_parallelism()
        .map_or(1, |parallelism| {
            u32::try_from(parallelism.get()).unwrap_or(u32::MAX)
        })
        .max(1)
}

/// Hardware capabilities captured when the application starts.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct CapabilitiesOfMachine {
    pub cpu_model: String,
    pub physical_core_count: Option<usize>,
    pub logical_processor_count: Option<usize>,
    pub available_parallelism: u32,
    pub total_memory_bytes: Option<u64>,
    pub available_memory_bytes: Option<u64>,
    pub operating_system: String,
    pub architecture: String,
}

impl CapabilitiesOfMachine {
    /// Detects hardware information and returns the monitor backed by the same `System`
    /// instance. Process-effective parallelism remains available if hardware detection fails.
    pub fn detect() -> (Self, MonitorOfMachineResources) {
        let system = match System::new_with_specifics(
            RefreshKind::nothing()
                .with_cpu(CpuRefreshKind::nothing().with_usage())
                .with_memory(MemoryRefreshKind::nothing().with_ram()),
        ) {
            Ok(system) => Some(system),
            Err(error) => {
                tracing::warn!(%error, "System hardware information and telemetry are unavailable");
                None
            }
        };
        Self::from_system(system)
    }

    fn from_system(system: Option<System>) -> (Self, MonitorOfMachineResources) {
        let available_parallelism = available_parallelism_of_process();
        let logical_processor_count = system
            .as_ref()
            .map(|system| system.cpus().len())
            .filter(|count| *count > 0);
        let total_memory_bytes = system
            .as_ref()
            .map(System::total_memory)
            .filter(|total_memory_bytes| *total_memory_bytes > 0);
        let available_memory_bytes = system
            .as_ref()
            .zip(total_memory_bytes)
            .map(|(system, total_memory_bytes)| system.available_memory().min(total_memory_bytes));

        let capabilities = Self {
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
        };
        let monitor = MonitorOfMachineResources::new(system, total_memory_bytes);

        (capabilities, monitor)
    }
}

/// A point-in-time system-wide CPU and memory measurement.
///
/// A missing value means the host measurement could not be collected. It is not reported
/// as zero, because zero is a valid measured value and must remain distinguishable.
#[derive(Debug, Clone, Copy, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct UsageOfMachineResources {
    /// Overall system CPU utilization, from 0.0 to 100.0, when available.
    pub cpu_usage_percent: Option<f32>,
    #[serde(serialize_with = "serialize_memory_bytes_as_decimal_string")]
    pub used_memory_bytes: Option<u64>,
    #[serde(serialize_with = "serialize_memory_bytes_as_decimal_string")]
    pub total_memory_bytes: Option<u64>,
    #[serde(serialize_with = "serialize_memory_bytes_as_decimal_string")]
    pub available_memory_bytes: Option<u64>,
}

fn serialize_memory_bytes_as_decimal_string<S>(
    bytes: &Option<u64>,
    serializer: S,
) -> Result<S::Ok, S::Error>
where
    S: Serializer,
{
    match bytes {
        Some(bytes) => serializer.serialize_some(&bytes.to_string()),
        None => serializer.serialize_none(),
    }
}

/// Maintains sysinfo's sampling state so CPU utilization can be measured over time.
/// The same `System` instance used for the startup capability snapshot is moved here.
pub struct MonitorOfMachineResources {
    system: Mutex<Option<System>>,
    total_memory_bytes: Option<u64>,
}

impl MonitorOfMachineResources {
    fn new(system: Option<System>, total_memory_bytes: Option<u64>) -> Self {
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
        let Some(system) = system.as_mut() else {
            return UsageOfMachineResources {
                cpu_usage_percent: None,
                used_memory_bytes: None,
                total_memory_bytes: None,
                available_memory_bytes: None,
            };
        };

        system.refresh_cpu_usage();
        system.refresh_memory_specifics(MemoryRefreshKind::nothing().with_ram());

        let memory_measurements = self.total_memory_bytes.map(|total_memory_bytes| {
            let available_memory_bytes = system.available_memory().min(total_memory_bytes);
            (
                total_memory_bytes - available_memory_bytes,
                total_memory_bytes,
                available_memory_bytes,
            )
        });

        UsageOfMachineResources {
            cpu_usage_percent: Some(system.global_cpu_usage()),
            used_memory_bytes: memory_measurements.map(|(used, _, _)| used),
            total_memory_bytes: memory_measurements.map(|(_, total, _)| total),
            available_memory_bytes: memory_measurements.map(|(_, _, available)| available),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn detects_process_parallelism_and_platform_information() {
        let (capabilities, _monitor) = CapabilitiesOfMachine::detect();

        assert!(capabilities.available_parallelism >= 1);
        assert!(
            capabilities
                .logical_processor_count
                .is_none_or(|count| count >= 1)
        );
        assert!(!capabilities.operating_system.is_empty());
        assert!(!capabilities.architecture.is_empty());
    }

    #[test]
    fn resource_monitor_reports_consistent_memory_measurements() {
        let (capabilities, monitor) = CapabilitiesOfMachine::detect();
        let usage = monitor.sample();

        assert!(usage.cpu_usage_percent.is_none_or(|percentage| {
            percentage.is_finite() && (0.0..=100.0).contains(&percentage)
        }));
        match (
            usage.used_memory_bytes,
            usage.total_memory_bytes,
            usage.available_memory_bytes,
        ) {
            (Some(used), Some(total), Some(available)) => {
                assert!(available <= total);
                assert_eq!(used, total - available);
                assert_eq!(Some(total), capabilities.total_memory_bytes);
            }
            (None, None, None) => assert_eq!(capabilities.total_memory_bytes, None),
            measurements => panic!(
                "memory measurements must be all available or all unavailable: {measurements:?}"
            ),
        }
    }

    #[test]
    fn process_parallelism_remains_available_when_system_detection_fails() {
        let (capabilities, monitor) = CapabilitiesOfMachine::from_system(None);

        assert!(capabilities.available_parallelism >= 1);
        assert_eq!(capabilities.cpu_model, "Unknown processor");
        assert_eq!(capabilities.logical_processor_count, None);
        assert_eq!(capabilities.total_memory_bytes, None);
        assert_eq!(capabilities.available_memory_bytes, None);
        assert_eq!(monitor.sample().cpu_usage_percent, None);
    }

    #[test]
    fn unavailable_system_measurements_are_not_reported_as_zero() {
        let monitor = MonitorOfMachineResources::new(None, None);

        assert_eq!(
            monitor.sample(),
            UsageOfMachineResources {
                cpu_usage_percent: None,
                used_memory_bytes: None,
                total_memory_bytes: None,
                available_memory_bytes: None,
            }
        );
    }

    #[test]
    fn serializes_memory_byte_counts_as_exact_decimal_strings_or_null() {
        let usage = UsageOfMachineResources {
            cpu_usage_percent: None,
            used_memory_bytes: Some(u64::MAX),
            total_memory_bytes: Some(u64::MAX),
            available_memory_bytes: Some(0),
        };

        let serialized = serde_json::to_value(usage).expect("resource usage should serialize");

        assert_eq!(serialized["usedMemoryBytes"], u64::MAX.to_string());
        assert_eq!(serialized["totalMemoryBytes"], u64::MAX.to_string());
        assert_eq!(serialized["availableMemoryBytes"], "0");
        assert_eq!(serialized["cpuUsagePercent"], serde_json::Value::Null);

        let unavailable = serde_json::to_value(UsageOfMachineResources {
            cpu_usage_percent: None,
            used_memory_bytes: None,
            total_memory_bytes: None,
            available_memory_bytes: None,
        })
        .expect("unavailable resource usage should serialize");
        assert_eq!(unavailable["usedMemoryBytes"], serde_json::Value::Null);
        assert_eq!(unavailable["totalMemoryBytes"], serde_json::Value::Null);
        assert_eq!(unavailable["availableMemoryBytes"], serde_json::Value::Null);
    }
}
