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
use serde_json::Value;
use specta::Type;

pub const FILE_NAME_OF_MACHINE_SETTINGS: &str = "machine-settings.json";
const KEY_OF_TRIAL_SLOT_PREFERENCE: &str = "trialSlots";

/// Optional user-selected ceiling for concurrently executing trials.
///
/// `AllAvailable` means use all effective CPU parallelism. `Limited` expresses
/// the user's own lower ceiling; it is not inferred from performance.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Type, Default)]
#[serde(tag = "mode", rename_all = "snake_case")]
pub enum PreferenceOfTrialSlots {
    #[default]
    AllAvailable,
    Limited {
        limit: u32,
    },
}

impl PreferenceOfTrialSlots {
    /// Applies the optional user ceiling to effective CPU parallelism.
    pub fn effective_capacity(self, maximum_capacity: usize) -> usize {
        let maximum_capacity = maximum_capacity.min(i32::MAX as usize);
        match self {
            Self::AllAvailable => maximum_capacity,
            Self::Limited { limit } => usize::try_from(limit)
                .unwrap_or(usize::MAX)
                .max(1)
                .min(maximum_capacity),
        }
    }

    /// Validates a custom limit against effective CPU parallelism.
    pub fn validate_for_maximum_capacity(self, maximum_capacity: usize) -> Result<(), String> {
        let maximum_capacity = maximum_capacity.min(i32::MAX as usize);
        match self {
            Self::AllAvailable => Ok(()),
            Self::Limited { limit: 0 } => {
                Err("The concurrent trial-slot limit must be at least one.".to_owned())
            }
            Self::Limited { limit } => {
                let limit = usize::try_from(limit).unwrap_or(usize::MAX);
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
    maximum_capacity: usize,
) -> usize {
    preference.effective_capacity(maximum_capacity)
}

#[derive(Debug, Serialize, Deserialize)]
struct FileOfMachineSettings {
    #[serde(rename = "trialSlots")]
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
        maximum_capacity: usize,
    ) -> Result<(), String> {
        preference.validate_for_maximum_capacity(maximum_capacity)?;

        let mut current_preference = self
            .preference
            .write()
            .map_err(|_| "The machine settings lock was poisoned.".to_owned())?;
        let file = FileOfMachineSettings {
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
        trial_slots: preference,
    })
    .map_err(|error| format!("Could not serialize machine settings for backup: {error}"))
}

pub(crate) fn validate_backup(contents: &[u8]) -> Result<(), String> {
    let file = serde_json::from_slice::<FileOfMachineSettings>(contents)
        .map_err(|error| format!("The machine-settings backup is invalid: {error}"))?;
    if !file.trial_slots.is_valid() {
        return Err(
            "The machine-settings backup contains an invalid Trial-slot preference.".to_owned(),
        );
    }
    Ok(())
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

    let value = match serde_json::from_slice::<Value>(&contents) {
        Ok(value) => value,
        Err(error) => {
            tracing::warn!(%error, "Machine settings are invalid; using all available CPU parallelism");
            return PreferenceOfTrialSlots::default();
        }
    };

    match value
        .get(KEY_OF_TRIAL_SLOT_PREFERENCE)
        .cloned()
        .ok_or("The saved Trial-slot preference is missing.".to_owned())
        .and_then(|preference| {
            serde_json::from_value::<PreferenceOfTrialSlots>(preference).map_err(|error| {
                format!("Could not parse the saved Trial-slot preference: {error}")
            })
        }) {
        Ok(preference) if preference.is_valid() => preference,
        Ok(_) => {
            tracing::warn!("Saved trial-slot limit is zero; using all available CPU parallelism");
            PreferenceOfTrialSlots::default()
        }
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
    fn runtime_capacity_respects_kotlin_signed_integer_representation() {
        assert_eq!(
            resolve_trial_slot_capacity(PreferenceOfTrialSlots::AllAvailable, usize::MAX),
            i32::MAX as usize
        );
    }

    #[test]
    fn user_custom_limit_is_validated_against_cpu_parallelism() {
        assert!(
            PreferenceOfTrialSlots::Limited { limit: 10 }
                .validate_for_maximum_capacity(10)
                .is_ok()
        );
        assert!(
            PreferenceOfTrialSlots::Limited { limit: 11 }
                .validate_for_maximum_capacity(10)
                .is_err()
        );
        assert!(
            PreferenceOfTrialSlots::Limited { limit: 0 }
                .validate_for_maximum_capacity(10)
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
            .save_preference(PreferenceOfTrialSlots::Limited { limit: 3 }, 10)
            .expect("custom trial-slot preference should be saved");

        let reloaded = StateOfMachineSettings::load(path);
        assert_eq!(
            reloaded.preference(),
            PreferenceOfTrialSlots::Limited { limit: 3 }
        );
    }

    #[test]
    fn saved_preference_file_round_trips_the_expected_json_shape() {
        let directory = tempfile::tempdir().expect("temporary settings directory");
        let path = directory.path().join(FILE_NAME_OF_MACHINE_SETTINGS);
        fs::write(&path, br#"{"trialSlots":{"mode":"limited","limit":5}}"#)
            .expect("settings file should be written");

        let settings = StateOfMachineSettings::load(path);
        assert_eq!(
            settings.preference(),
            PreferenceOfTrialSlots::Limited { limit: 5 }
        );
    }
}
