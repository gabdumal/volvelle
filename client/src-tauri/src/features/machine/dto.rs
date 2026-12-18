use serde::Serialize;
use specta::Type;

use crate::infrastructure::{
    jvm_memory::PlanOfLudiiRuntimeMemory,
    machine_resources::CapabilitiesOfMachine,
    machine_settings::{PreferenceOfTrialSlots, resolve_trial_slot_capacity},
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

/// The startup memory-admission estimate for the JVM and generic Trial workload envelope.
/// Every byte count is serialized as a decimal string to preserve the full `u64` range.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct MemoryAdmissionForMachineSettings {
    pub source_of_memory_limit: String,
    pub source_of_heap_configuration: String,
    pub effective_memory_limit_bytes: Option<String>,
    pub available_memory_at_start_bytes: Option<String>,
    pub system_application_reserve_bytes: Option<String>,
    pub usable_memory_budget_bytes: String,
    pub maximum_heap_bytes: String,
    pub native_overhead_bytes: String,
    pub estimated_jvm_memory_bytes: String,
    pub per_trial_slot_memory_budget_bytes: String,
    pub maximum_trial_slot_capacity_by_memory: u32,
}

impl From<&PlanOfLudiiRuntimeMemory> for MemoryAdmissionForMachineSettings {
    fn from(plan: &PlanOfLudiiRuntimeMemory) -> Self {
        Self {
            source_of_memory_limit: plan.source_of_memory_limit.as_str().to_owned(),
            source_of_heap_configuration: plan.source_of_heap_configuration.as_str().to_owned(),
            effective_memory_limit_bytes: plan
                .effective_memory_limit_bytes
                .map(|bytes| bytes.to_string()),
            available_memory_at_start_bytes: plan
                .available_memory_at_start_bytes
                .map(|bytes| bytes.to_string()),
            system_application_reserve_bytes: plan
                .system_application_reserve_bytes
                .map(|bytes| bytes.to_string()),
            usable_memory_budget_bytes: plan.usable_memory_budget_bytes.to_string(),
            maximum_heap_bytes: plan.maximum_heap_bytes.to_string(),
            native_overhead_bytes: plan.native_overhead_bytes.to_string(),
            estimated_jvm_memory_bytes: plan.estimated_jvm_memory_bytes.to_string(),
            per_trial_slot_memory_budget_bytes: plan.per_trial_slot_memory_budget_bytes.to_string(),
            maximum_trial_slot_capacity_by_memory: count_for_typescript(
                plan.maximum_trial_slot_capacity_by_memory
                    .min(i32::MAX as usize),
            ),
        }
    }
}

/// The application-start machine-capability snapshot and the trial-slot configuration
/// used by this session and the next session.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct ResponseOfMachineSettings {
    pub capabilities: CapabilitiesOfMachineForSettings,
    pub preference: PreferenceOfTrialSlots,
    pub active_trial_slot_capacity: u32,
    pub trial_slot_capacity_after_restart: u32,
    pub memory_admission: MemoryAdmissionForMachineSettings,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, serde::Deserialize, Type)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct RequestToUpdateTrialSlotPreference {
    pub preference: PreferenceOfTrialSlots,
}

impl ResponseOfMachineSettings {
    pub fn new(
        capabilities: CapabilitiesOfMachine,
        preference: PreferenceOfTrialSlots,
        active_trial_slot_capacity: usize,
        memory_plan: &PlanOfLudiiRuntimeMemory,
    ) -> Self {
        let trial_slot_capacity_after_restart =
            resolve_trial_slot_capacity(preference, capabilities.available_parallelism);

        Self {
            capabilities: capabilities.into(),
            preference,
            active_trial_slot_capacity: count_for_typescript(active_trial_slot_capacity),
            trial_slot_capacity_after_restart: count_for_typescript(
                trial_slot_capacity_after_restart,
            ),
            memory_admission: memory_plan.into(),
        }
    }
}

/// A completed backup directory, suitable for displaying in the settings view.
#[derive(Debug, Clone, PartialEq, Eq, serde::Serialize, specta::Type)]
#[serde(rename_all = "camelCase")]
pub struct ResponseOfBackupCreation {
    pub directory_name: String,
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::infrastructure::jvm_memory::{
        SourceOfJvmHeapConfiguration, SourceOfJvmMemoryLimit, SourceOfTrialSlotMemoryBudget,
    };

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
            cgroup_memory: None,
        }
    }

    fn memory_plan(maximum_trial_slot_capacity_by_memory: usize) -> PlanOfLudiiRuntimeMemory {
        PlanOfLudiiRuntimeMemory {
            maximum_heap_bytes: u64::MAX,
            native_overhead_bytes: 512,
            estimated_jvm_memory_bytes: u64::MAX,
            per_trial_slot_memory_budget_bytes: u64::MAX,
            source_of_trial_slot_memory_budget: SourceOfTrialSlotMemoryBudget::Default,
            source_of_heap_configuration: SourceOfJvmHeapConfiguration::Environment,
            source_of_memory_limit: SourceOfJvmMemoryLimit::Cgroup,
            effective_memory_limit_bytes: Some(u64::MAX),
            available_memory_at_start_bytes: Some(u64::MAX - 1),
            system_application_reserve_bytes: Some(1_536),
            usable_memory_budget_bytes: u64::MAX,
            maximum_trial_slot_capacity_by_memory,
        }
    }

    #[test]
    fn settings_response_reports_session_capacity_preference_and_memory_admission() {
        let response = ResponseOfMachineSettings::new(
            capabilities(16),
            PreferenceOfTrialSlots::Limited { limit: 4 },
            1,
            &memory_plan(8),
        );

        assert_eq!(response.active_trial_slot_capacity, 1);
        assert_eq!(response.trial_slot_capacity_after_restart, 4);
        assert_eq!(
            response.memory_admission.maximum_heap_bytes,
            u64::MAX.to_string()
        );
        assert_eq!(response.memory_admission.native_overhead_bytes, "512");
        assert_eq!(response.memory_admission.source_of_memory_limit, "cgroup");
        assert_eq!(
            response.memory_admission.source_of_heap_configuration,
            "environment"
        );
        assert_eq!(
            response
                .memory_admission
                .maximum_trial_slot_capacity_by_memory,
            8
        );
    }

    #[test]
    fn response_clamps_user_preference_to_effective_cpu_parallelism() {
        let response = ResponseOfMachineSettings::new(
            capabilities(2),
            PreferenceOfTrialSlots::Limited { limit: 4 },
            1,
            &memory_plan(8),
        );

        assert_eq!(response.trial_slot_capacity_after_restart, 2);
    }

    #[test]
    fn all_available_uses_effective_cpu_parallelism() {
        let response = ResponseOfMachineSettings::new(
            capabilities(2),
            PreferenceOfTrialSlots::AllAvailable,
            1,
            &memory_plan(8),
        );

        assert_eq!(response.trial_slot_capacity_after_restart, 2);
    }

    #[test]
    fn memory_admission_remains_a_diagnostic_separate_from_cpu_concurrency() {
        let response = ResponseOfMachineSettings::new(
            capabilities(16),
            PreferenceOfTrialSlots::AllAvailable,
            16,
            &memory_plan(0),
        );

        assert_eq!(response.active_trial_slot_capacity, 16);
        assert_eq!(response.trial_slot_capacity_after_restart, 16);
        assert_eq!(
            response
                .memory_admission
                .maximum_trial_slot_capacity_by_memory,
            0
        );
    }

    #[test]
    fn memory_admission_capacity_is_clamped_while_trial_capacity_remains_cpu_limited() {
        let response = ResponseOfMachineSettings::new(
            capabilities(16),
            PreferenceOfTrialSlots::AllAvailable,
            usize::MAX,
            &memory_plan(usize::MAX),
        );

        assert_eq!(
            response
                .memory_admission
                .maximum_trial_slot_capacity_by_memory,
            i32::MAX as u32
        );
        assert_eq!(response.trial_slot_capacity_after_restart, 16);
    }

    #[test]
    fn settings_response_serializes_memory_measurements_as_exact_decimal_strings() {
        let response = ResponseOfMachineSettings::new(
            capabilities(16),
            PreferenceOfTrialSlots::AllAvailable,
            1,
            &memory_plan(8),
        );

        let serialized = serde_json::to_value(response)
            .expect("machine settings should serialize for the Tauri response");
        let memory_admission = &serialized["memoryAdmission"];

        assert_eq!(memory_admission["maximumHeapBytes"], u64::MAX.to_string());
        assert_eq!(
            memory_admission["estimatedJvmMemoryBytes"],
            u64::MAX.to_string()
        );
        assert_eq!(memory_admission["sourceOfMemoryLimit"], "cgroup");
        assert_eq!(memory_admission["maximumTrialSlotCapacityByMemory"], 8);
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
            cgroup_memory: None,
        };

        let projected = CapabilitiesOfMachineForSettings::from(capabilities);

        assert_eq!(projected.physical_core_count, Some(u32::MAX));
        assert_eq!(projected.logical_processor_count, u32::MAX);
        assert_eq!(projected.available_parallelism, u32::MAX);
        assert_eq!(projected.total_memory_bytes, u64::MAX.to_string());
        assert_eq!(projected.available_memory_bytes, (u64::MAX - 1).to_string());
    }
}
