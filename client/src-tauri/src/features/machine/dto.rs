use serde::{Deserialize, Serialize};
use specta::Type;

use crate::{
    features::machine::model::{
        PreferenceOfTrialSlots, maximum_jvm_heap_capacity_mebibytes,
        resolve_maximum_jvm_heap_mebibytes, resolve_trial_slot_capacity,
    },
    infrastructure::machine_resources::CapabilitiesOfMachine,
};

/// Machine capability values captured when the application starts and projected into
/// types that are safe for the TypeScript API.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct CapabilitiesOfMachineForSettings {
    pub cpu_model: String,
    pub physical_core_count: Option<u32>,
    pub logical_processor_count: Option<u32>,
    pub available_parallelism: u32,
    pub total_memory_bytes: Option<String>,
    pub available_memory_bytes: Option<String>,
    pub maximum_jvm_heap_capacity_mebibytes: Option<u32>,
    pub operating_system: String,
    pub architecture: String,
}

impl From<CapabilitiesOfMachine> for CapabilitiesOfMachineForSettings {
    fn from(capabilities: CapabilitiesOfMachine) -> Self {
        let maximum_jvm_heap_capacity_mebibytes =
            maximum_jvm_heap_capacity_mebibytes(capabilities.total_memory_bytes);

        Self {
            cpu_model: capabilities.cpu_model,
            physical_core_count: capabilities.physical_core_count.map(count_for_typescript),
            logical_processor_count: capabilities
                .logical_processor_count
                .map(count_for_typescript),
            available_parallelism: capabilities.available_parallelism,
            total_memory_bytes: capabilities
                .total_memory_bytes
                .map(|bytes| bytes.to_string()),
            available_memory_bytes: capabilities
                .available_memory_bytes
                .map(|bytes| bytes.to_string()),
            maximum_jvm_heap_capacity_mebibytes,
            operating_system: capabilities.operating_system,
            architecture: capabilities.architecture,
        }
    }
}

fn count_for_typescript(count: usize) -> u32 {
    u32::try_from(count).unwrap_or(u32::MAX)
}

/// Machine capabilities and the execution settings active now or saved for the next launch.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct ResponseOfMachineSettings {
    pub capabilities: CapabilitiesOfMachineForSettings,
    pub preference: PreferenceOfTrialSlots,
    pub active_trial_slot_capacity: u32,
    pub trial_slot_capacity_after_restart: u32,
    pub active_maximum_heap_mebibytes: u32,
    pub maximum_heap_preference_mebibytes: u32,
    pub maximum_heap_mebibytes_after_restart: u32,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize, Type)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct RequestToUpdateTrialSlotPreference {
    pub preference: PreferenceOfTrialSlots,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize, Type)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct RequestToUpdateMaximumJvmHeap {
    pub maximum_heap_mebibytes: u32,
}

impl ResponseOfMachineSettings {
    pub fn new(
        capabilities: CapabilitiesOfMachine,
        preference: PreferenceOfTrialSlots,
        active_trial_slot_capacity: u32,
        active_maximum_heap_mebibytes: u32,
        maximum_heap_preference_mebibytes: u32,
    ) -> Self {
        let trial_slot_capacity_after_restart =
            resolve_trial_slot_capacity(preference, capabilities.available_parallelism);
        let maximum_heap_mebibytes_after_restart = resolve_maximum_jvm_heap_mebibytes(
            maximum_heap_preference_mebibytes,
            capabilities.total_memory_bytes,
        );

        Self {
            capabilities: capabilities.into(),
            preference,
            active_trial_slot_capacity,
            trial_slot_capacity_after_restart,
            active_maximum_heap_mebibytes,
            maximum_heap_preference_mebibytes,
            maximum_heap_mebibytes_after_restart,
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn capabilities(available_parallelism: u32) -> CapabilitiesOfMachine {
        CapabilitiesOfMachine {
            cpu_model: "Test CPU".to_owned(),
            physical_core_count: Some(4),
            logical_processor_count: Some(8),
            available_parallelism,
            total_memory_bytes: Some(32 * 1_024 * 1_024 * 1_024),
            available_memory_bytes: Some(16 * 1_024 * 1_024 * 1_024),
            operating_system: "Test OS".to_owned(),
            architecture: "test-architecture".to_owned(),
        }
    }

    #[test]
    fn settings_response_reports_session_capacity_and_saved_preference() {
        let response = ResponseOfMachineSettings::new(
            capabilities(16),
            PreferenceOfTrialSlots::Limited { limit: 4 },
            8,
            1_536,
            1_536,
        );

        assert_eq!(response.active_trial_slot_capacity, 8);
        assert_eq!(response.trial_slot_capacity_after_restart, 4);
        assert_eq!(response.active_maximum_heap_mebibytes, 1_536);
        assert_eq!(response.maximum_heap_preference_mebibytes, 1_536);
        assert_eq!(response.maximum_heap_mebibytes_after_restart, 1_536);
    }

    #[test]
    fn saved_preference_is_clamped_to_effective_cpu_parallelism() {
        let response = ResponseOfMachineSettings::new(
            capabilities(2),
            PreferenceOfTrialSlots::Limited { limit: 4 },
            2,
            1_536,
            1_536,
        );

        assert_eq!(response.trial_slot_capacity_after_restart, 2);
    }

    #[test]
    fn all_available_uses_effective_cpu_parallelism() {
        let response = ResponseOfMachineSettings::new(
            capabilities(2),
            PreferenceOfTrialSlots::AllAvailable {},
            2,
            1_536,
            1_536,
        );

        assert_eq!(response.trial_slot_capacity_after_restart, 2);
    }

    #[test]
    fn settings_capabilities_project_platform_integers_into_typescript_safe_values() {
        let capabilities = CapabilitiesOfMachine {
            cpu_model: "Test CPU".to_owned(),
            physical_core_count: Some(usize::MAX),
            logical_processor_count: Some(usize::MAX),
            available_parallelism: u32::MAX,
            total_memory_bytes: Some(u64::MAX),
            available_memory_bytes: Some(u64::MAX - 1),
            operating_system: "Test OS".to_owned(),
            architecture: "test-architecture".to_owned(),
        };

        let projected = CapabilitiesOfMachineForSettings::from(capabilities);

        assert_eq!(projected.physical_core_count, Some(u32::MAX));
        assert_eq!(projected.logical_processor_count, Some(u32::MAX));
        assert_eq!(projected.available_parallelism, u32::MAX);
        assert_eq!(projected.maximum_jvm_heap_capacity_mebibytes, Some(65_536));
        assert_eq!(projected.total_memory_bytes, Some(u64::MAX.to_string()));
        assert_eq!(
            projected.available_memory_bytes,
            Some((u64::MAX - 1).to_string())
        );
    }
}
