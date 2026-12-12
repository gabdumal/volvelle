//! Read-only hardware capabilities and live system resource measurements.
//!
//! These measurements are informational. Volvelle configures simulation concurrency
//! through its worker count; CPU scheduling and JVM memory consumption remain under
//! JVM and operating-system control.

use std::sync::Mutex;

use serde::Serialize;
use sysinfo::{CpuRefreshKind, MemoryRefreshKind, RefreshKind, System};

pub const EVENT_OF_MACHINE_RESOURCE_USAGE: &str = "machine-resource-usage";
pub const INTERVAL_OF_MACHINE_RESOURCE_SAMPLING_IN_SECONDS: u64 = 2;

/// Returns the parallelism available to this process, never less than one.
pub fn available_parallelism_of_process() -> usize {
    std::thread::available_parallelism()
        .map_or(1, usize::from)
        .max(1)
}

/// Hardware facts used to describe the machine and choose an automatic worker count.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CapabilitiesOfMachine {
    pub cpu_model: String,
    pub physical_core_count: Option<usize>,
    pub logical_processor_count: usize,
    pub available_parallelism: usize,
    pub total_memory_bytes: u64,
    pub available_memory_bytes: u64,
    pub operating_system: String,
    pub architecture: String,
}

impl CapabilitiesOfMachine {
    pub fn detect() -> Self {
        let system = System::new_with_specifics(
            RefreshKind::nothing()
                .with_cpu(CpuRefreshKind::everything())
                .with_memory(MemoryRefreshKind::everything()),
        );

        Self {
            cpu_model: system
                .cpus()
                .first()
                .map(|cpu| cpu.brand().trim().to_owned())
                .filter(|brand| !brand.is_empty())
                .unwrap_or_else(|| "Unknown processor".to_owned()),
            physical_core_count: system.physical_core_count(),
            logical_processor_count: system.cpus().len().max(1),
            available_parallelism: available_parallelism_of_process(),
            total_memory_bytes: system.total_memory(),
            available_memory_bytes: system.available_memory(),
            operating_system: System::long_os_version()
                .or_else(System::name)
                .unwrap_or_else(|| std::env::consts::OS.to_owned()),
            architecture: std::env::consts::ARCH.to_owned(),
        }
    }
}

/// A point-in-time system-wide CPU and memory measurement.
#[derive(Debug, Clone, Copy, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct UsageOfMachineResources {
    /// Overall system CPU utilization, from 0.0 to 100.0.
    pub cpu_usage_percent: f32,
    pub used_memory_bytes: u64,
    pub total_memory_bytes: u64,
    pub available_memory_bytes: u64,
}

/// Maintains sysinfo's sampling state so CPU utilization can be measured over time.
pub struct MonitorOfMachineResources {
    system: Mutex<System>,
}

impl Default for MonitorOfMachineResources {
    fn default() -> Self {
        Self::new()
    }
}

impl MonitorOfMachineResources {
    pub fn new() -> Self {
        let system = System::new_with_specifics(
            RefreshKind::nothing()
                .with_cpu(CpuRefreshKind::everything())
                .with_memory(MemoryRefreshKind::everything()),
        );

        Self {
            system: Mutex::new(system),
        }
    }

    /// Refreshes system-wide measurements. CPU utilization is sampled relative to
    /// the previous refresh; callers should poll periodically for meaningful values.
    pub fn sample(&self) -> UsageOfMachineResources {
        let mut system = self
            .system
            .lock()
            .expect("machine resource monitor lock was poisoned");
        system.refresh_cpu_usage();
        system.refresh_memory();

        let total_memory_bytes = system.total_memory();
        let available_memory_bytes = system.available_memory();

        UsageOfMachineResources {
            cpu_usage_percent: system.global_cpu_usage(),
            used_memory_bytes: total_memory_bytes.saturating_sub(available_memory_bytes),
            total_memory_bytes,
            available_memory_bytes,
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
    fn resource_monitor_reports_consistent_memory_measurements() {
        let monitor = MonitorOfMachineResources::new();
        let usage = monitor.sample();

        assert!(usage.cpu_usage_percent.is_finite());
        assert!((0.0..=100.0).contains(&usage.cpu_usage_percent));
        assert!(usage.available_memory_bytes <= usage.total_memory_bytes);
        assert_eq!(
            usage.used_memory_bytes,
            usage.total_memory_bytes - usage.available_memory_bytes
        );
    }
}
