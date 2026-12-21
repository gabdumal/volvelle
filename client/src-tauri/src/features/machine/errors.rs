use serde::Serialize;
use specta::Type;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct ErrorCodesOfMachineSettings {
    pub invalid_trial_slot_preference: &'static str,
    pub invalid_maximum_jvm_heap_preference: &'static str,
    pub machine_settings_storage_error: &'static str,
}

pub const ERROR_CODES_OF_MACHINE_SETTINGS: ErrorCodesOfMachineSettings =
    ErrorCodesOfMachineSettings {
        invalid_trial_slot_preference: "INVALID_TRIAL_SLOT_PREFERENCE",
        invalid_maximum_jvm_heap_preference: "INVALID_MAXIMUM_JVM_HEAP_PREFERENCE",
        machine_settings_storage_error: "MACHINE_SETTINGS_STORAGE_ERROR",
    };

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct CommandErrorOfMachineSettings {
    pub code: String,
    pub message: String,
}

impl CommandErrorOfMachineSettings {
    pub fn invalid_trial_slot_preference(message: String) -> Self {
        Self {
            code: ERROR_CODES_OF_MACHINE_SETTINGS
                .invalid_trial_slot_preference
                .to_owned(),
            message,
        }
    }

    pub fn invalid_maximum_jvm_heap_preference(message: String) -> Self {
        Self {
            code: ERROR_CODES_OF_MACHINE_SETTINGS
                .invalid_maximum_jvm_heap_preference
                .to_owned(),
            message,
        }
    }

    pub fn storage(message: String) -> Self {
        tracing::error!(%message, "Could not persist machine settings");
        Self {
            code: ERROR_CODES_OF_MACHINE_SETTINGS
                .machine_settings_storage_error
                .to_owned(),
            message: "The machine settings could not be saved locally.".to_owned(),
        }
    }
}
