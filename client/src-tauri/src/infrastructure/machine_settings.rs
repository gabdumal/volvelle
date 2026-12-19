//! Machine-local user preferences that reduce, but never increase, effective CPU parallelism.
//!
//! Hardware limits are detected at runtime and are never persisted. The optional user
//! preference is a lower concurrency ceiling selected by the user; execution capacity is
//! determined only by process-available CPU parallelism and this preference.

use std::{
    fs,
    path::{Path, PathBuf},
    sync::RwLock,
};

use serde::{Deserialize, Serialize};
use specta::Type;

pub const FILE_NAME_OF_MACHINE_SETTINGS: &str = "machine-settings.json";
const VERSION_OF_MACHINE_SETTINGS_SCHEMA: u32 = 1;

/// Optional user-selected ceiling for concurrently executing trials.
///
/// `AllAvailable` means use all effective CPU parallelism. `Limited` expresses
/// the user's own lower ceiling; it is not inferred from performance.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Type, Default)]
#[serde(tag = "mode", rename_all = "snake_case", deny_unknown_fields)]
pub enum PreferenceOfTrialSlots {
    #[default]
    AllAvailable,
    Limited {
        limit: u32,
    },
}

impl PreferenceOfTrialSlots {
    /// Validates a custom limit against effective CPU parallelism.
    pub fn validate_for_maximum_capacity(self, maximum_capacity: u32) -> Result<(), String> {
        match self {
            Self::AllAvailable => Ok(()),
            Self::Limited { limit: 0 } => {
                Err("The concurrent trial-slot limit must be at least one.".to_owned())
            }
            Self::Limited { limit } => {
                if limit > maximum_capacity {
                    Err(format!(
                        "The custom trial-slot limit cannot exceed effective CPU parallelism ({maximum_capacity})."
                    ))
                } else {
                    Ok(())
                }
            }
        }
    }

    fn is_valid(self) -> bool {
        match self {
            Self::AllAvailable => true,
            Self::Limited { limit } => limit > 0,
        }
    }
}

/// Resolves the trial concurrency ceiling from CPU parallelism and the optional user cap.
pub fn resolve_trial_slot_capacity(
    preference: PreferenceOfTrialSlots,
    maximum_capacity: u32,
) -> u32 {
    match preference {
        PreferenceOfTrialSlots::AllAvailable => maximum_capacity,
        PreferenceOfTrialSlots::Limited { limit } => limit.max(1).min(maximum_capacity),
    }
}

#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct FileOfMachineSettings {
    schema_version: u32,
    trial_slots: PreferenceOfTrialSlots,
}

/// Rust-owned, machine-local user preference storage.
///
/// A saved preference is applied at the next application launch because the execution
/// semaphore is created once during startup. Saving it never resizes or interrupts the
/// current runtime. If effective CPU parallelism later decreases, the saved value is safely
/// clamped at startup and the UI explains the changed maximum.
pub struct StateOfMachineSettings {
    path: PathBuf,
    preference: RwLock<PreferenceOfTrialSlots>,
}

impl StateOfMachineSettings {
    pub fn load(path: PathBuf) -> Self {
        let preference = load_preference(&path);
        Self {
            path,
            preference: RwLock::new(preference),
        }
    }

    pub fn preference(&self) -> PreferenceOfTrialSlots {
        self.preference
            .read()
            .map_or_else(|_| PreferenceOfTrialSlots::default(), |value| *value)
    }

    pub fn save_preference(
        &self,
        preference: PreferenceOfTrialSlots,
        maximum_capacity: u32,
    ) -> Result<(), String> {
        preference.validate_for_maximum_capacity(maximum_capacity)?;

        let mut current_preference = self
            .preference
            .write()
            .map_err(|_| "The machine settings lock was poisoned.".to_owned())?;
        let file = FileOfMachineSettings {
            schema_version: VERSION_OF_MACHINE_SETTINGS_SCHEMA,
            trial_slots: preference,
        };
        let serialized = serde_json::to_vec_pretty(&file)
            .map_err(|error| format!("Could not serialize machine settings: {error}"))?;
        fs::write(&self.path, serialized)
            .map_err(|error| format!("Could not save machine settings: {error}"))?;
        *current_preference = preference;
        Ok(())
    }
}

pub(crate) fn serialize_backup(preference: PreferenceOfTrialSlots) -> Result<Vec<u8>, String> {
    serde_json::to_vec_pretty(&FileOfMachineSettings {
        schema_version: VERSION_OF_MACHINE_SETTINGS_SCHEMA,
        trial_slots: preference,
    })
    .map_err(|error| format!("Could not serialize machine settings for backup: {error}"))
}

pub(crate) fn validate_backup(contents: &[u8]) -> Result<(), String> {
    parse_machine_settings(contents)
        .map(|_| ())
        .map_err(|error| format!("The machine-settings backup is invalid: {error}"))
}

fn parse_machine_settings(contents: &[u8]) -> Result<PreferenceOfTrialSlots, String> {
    let file = serde_json::from_slice::<FileOfMachineSettings>(contents)
        .map_err(|error| error.to_string())?;
    if file.schema_version != VERSION_OF_MACHINE_SETTINGS_SCHEMA {
        return Err(format!(
            "Unsupported machine-settings schema version {} (expected {}).",
            file.schema_version, VERSION_OF_MACHINE_SETTINGS_SCHEMA
        ));
    }
    if !file.trial_slots.is_valid() {
        return Err("The Trial-slot preference is invalid.".to_owned());
    }
    Ok(file.trial_slots)
}

fn load_preference(path: &Path) -> PreferenceOfTrialSlots {
    let contents = match fs::read(path) {
        Ok(contents) => contents,
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => {
            return PreferenceOfTrialSlots::default();
        }
        Err(error) => {
            tracing::warn!(%error, "Could not read machine settings; using all available CPU parallelism");
            return PreferenceOfTrialSlots::default();
        }
    };

    match parse_machine_settings(&contents) {
        Ok(preference) => preference,
        Err(error) => {
            tracing::warn!(%error, "Machine settings are invalid; using all available CPU parallelism");
            PreferenceOfTrialSlots::default()
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn all_available_uses_effective_cpu_parallelism() {
        assert_eq!(
            resolve_trial_slot_capacity(PreferenceOfTrialSlots::AllAvailable, 10),
            10
        );
    }

    #[test]
    fn user_custom_limit_reduces_cpu_parallelism() {
        assert_eq!(
            resolve_trial_slot_capacity(PreferenceOfTrialSlots::Limited { limit: 4 }, 10),
            4
        );
    }

    #[test]
    fn stored_custom_limit_is_clamped_when_cpu_parallelism_falls() {
        assert_eq!(
            resolve_trial_slot_capacity(PreferenceOfTrialSlots::Limited { limit: 8 }, 6),
            6
        );
    }

    #[test]
    fn runtime_capacity_uses_the_unsigned_application_representation() {
        assert_eq!(
            resolve_trial_slot_capacity(PreferenceOfTrialSlots::AllAvailable, u32::MAX),
            u32::MAX
        );
    }

    #[test]
    fn user_custom_limit_is_validated_against_cpu_parallelism() {
        assert!(
            PreferenceOfTrialSlots::Limited { limit: 10 }
                .validate_for_maximum_capacity(10_u32)
                .is_ok()
        );
        assert!(
            PreferenceOfTrialSlots::Limited { limit: 11 }
                .validate_for_maximum_capacity(10_u32)
                .is_err()
        );
        assert!(
            PreferenceOfTrialSlots::Limited { limit: 0 }
                .validate_for_maximum_capacity(10_u32)
                .is_err()
        );
    }

    #[test]
    fn preference_is_saved_and_reloaded_from_machine_settings_file() {
        let directory = tempfile::tempdir().expect("temporary settings directory");
        let path = directory.path().join(FILE_NAME_OF_MACHINE_SETTINGS);
        let settings = StateOfMachineSettings::load(path.clone());

        assert_eq!(settings.preference(), PreferenceOfTrialSlots::AllAvailable);
        settings
            .save_preference(PreferenceOfTrialSlots::Limited { limit: 3 }, 10_u32)
            .expect("custom trial-slot preference should be saved");

        let reloaded = StateOfMachineSettings::load(path);
        assert_eq!(
            reloaded.preference(),
            PreferenceOfTrialSlots::Limited { limit: 3 }
        );
    }

    #[test]
    fn machine_settings_require_schema_v1_and_reject_unknown_fields() {
        assert!(
            parse_machine_settings(br#"{"schemaVersion":2,"trialSlots":{"mode":"all_available"}}"#)
                .is_err()
        );
        assert!(
            parse_machine_settings(
                br#"{"schemaVersion":1,"trialSlots":{"mode":"all_available"},"legacyField":true}"#
            )
            .is_err()
        );
        assert!(
            parse_machine_settings(
                br#"{"schemaVersion":1,"trialSlots":{"mode":"limited","limit":2,"legacyField":true}}"#
            )
            .is_err()
        );
    }

    #[test]
    fn saved_preference_file_round_trips_the_expected_json_shape() {
        let directory = tempfile::tempdir().expect("temporary settings directory");
        let path = directory.path().join(FILE_NAME_OF_MACHINE_SETTINGS);
        fs::write(
            &path,
            br#"{"schemaVersion":1,"trialSlots":{"mode":"limited","limit":5}}"#,
        )
        .expect("settings file should be written");

        let settings = StateOfMachineSettings::load(path);
        assert_eq!(
            settings.preference(),
            PreferenceOfTrialSlots::Limited { limit: 5 }
        );
    }
}
