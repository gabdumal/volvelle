use serde::Serialize;
use specta::Type;

use crate::infrastructure::{
    machine_resources::CapabilitiesOfMachine,
    machine_settings::{PreferenceOfTrialSlots, resolve_trial_slot_capacity},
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
    pub operating_system: String,
    pub architecture: String,
}

impl From<CapabilitiesOfMachine> for CapabilitiesOfMachineForSettings {
    fn from(capabilities: CapabilitiesOfMachine) -> Self {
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
            operating_system: capabilities.operating_system,
            architecture: capabilities.architecture,
        }
    }
}

fn count_for_typescript(count: usize) -> u32 {
    u32::try_from(count).unwrap_or(u32::MAX)
}

/// The machine-capability snapshot and the Trial-slot configuration used by this and the
/// next session.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct ResponseOfMachineSettings {
    pub capabilities: CapabilitiesOfMachineForSettings,
    pub preference: PreferenceOfTrialSlots,
    pub active_trial_slot_capacity: u32,
    pub trial_slot_capacity_after_restart: u32,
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
        active_trial_slot_capacity: u32,
    ) -> Self {
        let trial_slot_capacity_after_restart =
            resolve_trial_slot_capacity(preference, capabilities.available_parallelism);

        Self {
            capabilities: capabilities.into(),
            preference,
            active_trial_slot_capacity,
            trial_slot_capacity_after_restart,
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

    fn capabilities(available_parallelism: u32) -> CapabilitiesOfMachine {
        CapabilitiesOfMachine {
            cpu_model: "Test CPU".to_owned(),
            physical_core_count: Some(4),
            logical_processor_count: Some(8),
            available_parallelism,
            total_memory_bytes: Some(32_000),
            available_memory_bytes: Some(16_000),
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
        );

        assert_eq!(response.active_trial_slot_capacity, 8);
        assert_eq!(response.trial_slot_capacity_after_restart, 4);
    }

    #[test]
    fn saved_preference_is_clamped_to_effective_cpu_parallelism() {
        let response = ResponseOfMachineSettings::new(
            capabilities(2),
            PreferenceOfTrialSlots::Limited { limit: 4 },
            2,
        );

        assert_eq!(response.trial_slot_capacity_after_restart, 2);
    }

    #[test]
    fn all_available_uses_effective_cpu_parallelism() {
        let response = ResponseOfMachineSettings::new(
            capabilities(2),
            PreferenceOfTrialSlots::AllAvailable,
            2,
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
        assert_eq!(projected.total_memory_bytes, Some(u64::MAX.to_string()));
        assert_eq!(
            projected.available_memory_bytes,
            Some((u64::MAX - 1).to_string())
        );
    }
}
