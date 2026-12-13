use serde::Serialize;
use specta::Type;

use crate::infrastructure::{
    machine_resources::CapabilitiesOfMachine, machine_settings::PreferenceOfSimulationWorkers,
};

/// Machine capability values captured when the application starts and projected into
/// types that are safe for the TypeScript API.
///
/// Rust uses platform-sized counts and 64-bit byte measurements internally. The frontend
/// transport uses fixed-width counts and decimal strings for byte quantities so Specta
/// never has to export BigInt-style Rust integers or risk losing byte precision.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct CapabilitiesOfMachineForSettings {
    pub cpu_model: String,
    pub physical_core_count: Option<u32>,
    pub logical_processor_count: u32,
    pub available_parallelism: u32,
    pub total_memory_bytes: String,
    pub available_memory_bytes: String,
    pub operating_system: String,
    pub architecture: String,
}

impl From<CapabilitiesOfMachine> for CapabilitiesOfMachineForSettings {
    fn from(capabilities: CapabilitiesOfMachine) -> Self {
        Self {
            cpu_model: capabilities.cpu_model,
            physical_core_count: capabilities.physical_core_count.map(count_for_typescript),
            logical_processor_count: count_for_typescript(capabilities.logical_processor_count),
            available_parallelism: count_for_typescript(capabilities.available_parallelism),
            total_memory_bytes: capabilities.total_memory_bytes.to_string(),
            available_memory_bytes: capabilities.available_memory_bytes.to_string(),
            operating_system: capabilities.operating_system,
            architecture: capabilities.architecture,
        }
    }
}

fn count_for_typescript(count: usize) -> u32 {
    u32::try_from(count).unwrap_or(u32::MAX)
}

/// The application-start machine-capability snapshot and the Trial-slot configuration
/// used by this session and the next session. The wire field names retain their original
/// worker-capacity spelling for compatibility with the generated frontend contract.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct ResponseOfMachineSettings {
    pub capabilities: CapabilitiesOfMachineForSettings,
    pub preference: PreferenceOfSimulationWorkers,
    pub active_worker_capacity: u32,
    pub worker_capacity_after_restart: u32,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, serde::Deserialize, Type)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct RequestToUpdateSimulationWorkerPreference {
    pub preference: PreferenceOfSimulationWorkers,
}

impl ResponseOfMachineSettings {
    pub fn new(
        capabilities: CapabilitiesOfMachine,
        preference: PreferenceOfSimulationWorkers,
        active_worker_capacity: usize,
        maximum_worker_process_count: usize,
        slots_per_process: usize,
    ) -> Self {
        let maximum_execution_slot_capacity =
            maximum_worker_process_count.saturating_mul(slots_per_process);
        let worker_capacity_after_restart = preference
            .effective_capacity(capabilities.available_parallelism)
            .min(maximum_execution_slot_capacity);

        Self {
            capabilities: capabilities.into(),
            preference,
            active_worker_capacity: count_for_typescript(active_worker_capacity),
            worker_capacity_after_restart: count_for_typescript(worker_capacity_after_restart),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn capabilities(available_parallelism: usize) -> CapabilitiesOfMachine {
        CapabilitiesOfMachine {
            cpu_model: "Test CPU".to_owned(),
            physical_core_count: Some(4),
            logical_processor_count: 8,
            available_parallelism,
            total_memory_bytes: 32_000,
            available_memory_bytes: 16_000,
            operating_system: "Test OS".to_owned(),
            architecture: "test-architecture".to_owned(),
        }
    }

    #[test]
    fn response_distinguishes_the_running_pool_from_the_saved_preference() {
        let response = ResponseOfMachineSettings::new(
            capabilities(16),
            PreferenceOfSimulationWorkers::Limited { limit: 4 },
            16,
            16,
            1,
        );

        assert_eq!(response.active_worker_capacity, 16);
        assert_eq!(response.worker_capacity_after_restart, 4);
    }

    #[test]
    fn response_clamps_the_next_session_capacity_to_current_parallelism() {
        let response = ResponseOfMachineSettings::new(
            capabilities(2),
            PreferenceOfSimulationWorkers::Limited { limit: 4 },
            4,
            4,
            1,
        );

        assert_eq!(response.worker_capacity_after_restart, 2);
    }

    #[test]
    fn response_clamps_the_next_session_capacity_to_the_memory_process_budget() {
        let response = ResponseOfMachineSettings::new(
            capabilities(16),
            PreferenceOfSimulationWorkers::AllAvailable,
            3,
            2,
            1,
        );

        assert_eq!(response.active_worker_capacity, 3);
        assert_eq!(response.worker_capacity_after_restart, 2);
    }

    #[test]
    fn response_calculates_trial_slot_capacity_from_process_budget_and_slots_per_process() {
        let response = ResponseOfMachineSettings::new(
            capabilities(16),
            PreferenceOfSimulationWorkers::Limited { limit: 8 },
            4,
            2,
            2,
        );

        assert_eq!(response.active_worker_capacity, 4);
        assert_eq!(response.worker_capacity_after_restart, 4);
    }

    #[test]
    fn response_can_report_zero_workers_when_memory_admission_denies_jvms() {
        let response = ResponseOfMachineSettings::new(
            capabilities(16),
            PreferenceOfSimulationWorkers::AllAvailable,
            0,
            0,
            1,
        );

        assert_eq!(response.active_worker_capacity, 0);
        assert_eq!(response.worker_capacity_after_restart, 0);
    }

    #[test]
    fn settings_capabilities_project_platform_integers_into_typescript_safe_values() {
        let capabilities = CapabilitiesOfMachine {
            cpu_model: "Test CPU".to_owned(),
            physical_core_count: Some(usize::MAX),
            logical_processor_count: usize::MAX,
            available_parallelism: usize::MAX,
            total_memory_bytes: u64::MAX,
            available_memory_bytes: u64::MAX - 1,
            operating_system: "Test OS".to_owned(),
            architecture: "test-architecture".to_owned(),
        };

        let projected = CapabilitiesOfMachineForSettings::from(capabilities);

        assert_eq!(projected.physical_core_count, Some(u32::MAX));
        assert_eq!(projected.logical_processor_count, u32::MAX);
        assert_eq!(projected.available_parallelism, u32::MAX);
        assert_eq!(projected.total_memory_bytes, u64::MAX.to_string());
        assert_eq!(projected.available_memory_bytes, (u64::MAX - 1).to_string());
    }
}
