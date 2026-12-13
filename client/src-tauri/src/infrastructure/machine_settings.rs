//! Machine-local preferences that affect Volvelle's simulation execution.
//!
//! Hardware capabilities are detected at runtime and are deliberately not persisted.
//! Only application-controlled preferences, currently the global concurrent Trial-slot
//! ceiling, are stored in Tauri's local Store.

use std::sync::{Arc, RwLock};

use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use specta::Type;
use tauri::Wry;
use tauri_plugin_store::Store;

pub const FILE_NAME_OF_MACHINE_SETTINGS: &str = "machine-settings.json";
const VERSION_OF_MACHINE_SETTINGS: u64 = 1;
const KEY_OF_SETTINGS_VERSION: &str = "version";
const KEY_OF_SIMULATION_WORKER_PREFERENCE: &str = "simulationWorkers";

/// User preference for the maximum number of concurrently executing Trials.
///
/// Trial slots are a concurrency ceiling, not a JVM process count, CPU-thread,
/// CPU-utilization, or memory-allocation limit. Rust separately derives shard count
/// from the admitted process budget and the configured number of slots per JVM.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(tag = "mode", rename_all = "snake_case")]
#[derive(Default)]
pub enum PreferenceOfSimulationWorkers {
    #[default]
    AllAvailable,
    Limited {
        limit: u32,
    },
}

impl PreferenceOfSimulationWorkers {
    /// Resolve the preference against the parallelism currently available to the process.
    ///
    /// A saved custom limit can exceed today's available parallelism if the computer's
    /// resource restrictions change after the preference was saved. In that case the
    /// effective capacity is clamped to the current available parallelism.
    pub fn effective_capacity(self, available_parallelism: usize) -> usize {
        let available_parallelism = available_parallelism.max(1);
        match self {
            Self::AllAvailable => available_parallelism,
            Self::Limited { limit } => usize::try_from(limit)
                .unwrap_or(usize::MAX)
                .max(1)
                .min(available_parallelism),
        }
    }

    /// Validate a user-selected value against the parallelism currently available.
    pub fn validate_for_available_parallelism(
        self,
        available_parallelism: usize,
    ) -> Result<(), String> {
        let available_parallelism = available_parallelism.max(1);
        match self {
            Self::AllAvailable => Ok(()),
            Self::Limited { limit: 0 } => {
                Err("The concurrent Trial-slot limit must be at least one.".to_owned())
            }
            Self::Limited { limit } => {
                let limit = usize::try_from(limit).unwrap_or(usize::MAX);
                if limit > available_parallelism {
                    Err(format!(
                        "The concurrent Trial-slot limit cannot exceed the {available_parallelism} execution slots currently available."
                    ))
                } else {
                    Ok(())
                }
            }
        }
    }

    /// A persisted preference must never request zero Trial slots.
    fn is_valid(self) -> bool {
        match self {
            Self::AllAvailable => true,
            Self::Limited { limit } => limit > 0,
        }
    }
}

/// Rust-owned access to machine settings persisted outside the SQLite database.
///
/// The in-memory preference is loaded once at startup and is the source used to
/// configure the initial worker pool. Saving a later preference does not resize the
/// already-created pool; the next application launch applies it.
pub struct StateOfMachineSettings {
    store: Option<Arc<Store<Wry>>>,
    preference: RwLock<PreferenceOfSimulationWorkers>,
}

impl StateOfMachineSettings {
    /// Loads a preference from the Store, falling back to automatic parallelism if
    /// the store is unavailable, has an unsupported version, or contains invalid data.
    pub fn load(store: Option<Arc<Store<Wry>>>) -> Self {
        let preference = store
            .as_ref()
            .map(|store| load_preference_from_store(store))
            .unwrap_or_default();

        Self {
            store,
            preference: RwLock::new(preference),
        }
    }

    pub fn preference(&self) -> PreferenceOfSimulationWorkers {
        self.preference
            .read()
            .map_or_else(|_| PreferenceOfSimulationWorkers::default(), |value| *value)
    }

    /// Saves a preference immediately. The running worker pool is intentionally not
    /// resized; the saved value is applied when Volvelle is restarted.
    pub fn save_preference(
        &self,
        preference: PreferenceOfSimulationWorkers,
        available_parallelism: usize,
    ) -> Result<(), String> {
        preference.validate_for_available_parallelism(available_parallelism)?;

        let store = self.store.as_ref().ok_or_else(|| {
            "Machine settings storage is unavailable; the preference could not be saved.".to_owned()
        })?;
        let mut current_preference = self
            .preference
            .write()
            .map_err(|_| "The machine settings lock was poisoned.".to_owned())?;
        write_preference_to_store(store, preference)?;
        *current_preference = preference;
        Ok(())
    }
}

fn load_preference_from_store(store: &Store<Wry>) -> PreferenceOfSimulationWorkers {
    let version = store
        .get(KEY_OF_SETTINGS_VERSION)
        .and_then(|value| value.as_u64());

    if version.is_none() && store.is_empty() {
        let preference = PreferenceOfSimulationWorkers::default();
        if let Err(error) = write_preference_to_store(store, preference) {
            tracing::warn!(%error, "Could not initialize the machine settings store; using automatic Trial-slot allocation");
        }
        return preference;
    }

    match parse_preference(version, store.get(KEY_OF_SIMULATION_WORKER_PREFERENCE)) {
        Ok(preference) => preference,
        Err(error) => {
            tracing::warn!(%error, "Machine settings are invalid; using automatic Trial-slot allocation");
            PreferenceOfSimulationWorkers::default()
        }
    }
}

fn write_preference_to_store(
    store: &Store<Wry>,
    preference: PreferenceOfSimulationWorkers,
) -> Result<(), String> {
    let value = serde_json::to_value(preference).map_err(|error| {
        format!("Could not serialize the simulation worker preference: {error}")
    })?;
    store.set(KEY_OF_SETTINGS_VERSION, json!(VERSION_OF_MACHINE_SETTINGS));
    store.set(KEY_OF_SIMULATION_WORKER_PREFERENCE, value);
    store
        .save()
        .map_err(|error| format!("Could not save machine settings: {error}"))
}

/// Pure parser used by tests and by migration/validation paths.
fn parse_preference(
    version: Option<u64>,
    value: Option<Value>,
) -> Result<PreferenceOfSimulationWorkers, String> {
    if version != Some(VERSION_OF_MACHINE_SETTINGS) {
        return Err(format!(
            "Unsupported machine settings version: {version:?}."
        ));
    }

    let value = value.ok_or_else(|| "The simulation worker preference is missing.".to_owned())?;
    let preference = serde_json::from_value::<PreferenceOfSimulationWorkers>(value)
        .map_err(|error| format!("Could not parse the simulation worker preference: {error}"))?;
    if !preference.is_valid() {
        return Err("The saved concurrent Trial-slot limit must be at least one.".to_owned());
    }

    Ok(preference)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn automatic_mode_uses_all_available_parallelism() {
        assert_eq!(
            PreferenceOfSimulationWorkers::AllAvailable.effective_capacity(16),
            16
        );
    }

    #[test]
    fn custom_mode_reduces_parallelism_without_an_arbitrary_upper_bound() {
        assert_eq!(
            PreferenceOfSimulationWorkers::Limited { limit: 4 }.effective_capacity(16),
            4
        );
        assert_eq!(
            PreferenceOfSimulationWorkers::Limited { limit: 64 }.effective_capacity(128),
            64
        );
    }

    #[test]
    fn custom_mode_is_clamped_when_available_parallelism_decreases() {
        assert_eq!(
            PreferenceOfSimulationWorkers::Limited { limit: 12 }.effective_capacity(4),
            4
        );
    }

    #[test]
    fn custom_limit_validation_rejects_zero_and_values_above_current_parallelism() {
        assert!(
            PreferenceOfSimulationWorkers::Limited { limit: 0 }
                .validate_for_available_parallelism(8)
                .is_err()
        );
        assert!(
            PreferenceOfSimulationWorkers::Limited { limit: 9 }
                .validate_for_available_parallelism(8)
                .is_err()
        );
        assert!(
            PreferenceOfSimulationWorkers::Limited { limit: 8 }
                .validate_for_available_parallelism(8)
                .is_ok()
        );
    }

    #[test]
    fn effective_capacity_always_contains_at_least_one_worker() {
        assert_eq!(
            PreferenceOfSimulationWorkers::AllAvailable.effective_capacity(0),
            1
        );
        assert_eq!(
            PreferenceOfSimulationWorkers::Limited { limit: 0 }.effective_capacity(0),
            1
        );
    }

    #[test]
    fn unavailable_store_uses_automatic_mode_and_rejects_persistence() {
        let settings = StateOfMachineSettings::load(None);

        assert_eq!(
            settings.preference(),
            PreferenceOfSimulationWorkers::AllAvailable
        );
        assert!(
            settings
                .save_preference(PreferenceOfSimulationWorkers::Limited { limit: 2 }, 8)
                .is_err()
        );
        assert_eq!(
            settings.preference(),
            PreferenceOfSimulationWorkers::AllAvailable
        );
    }

    #[test]
    fn preference_serialization_matches_the_local_store_schema() {
        assert_eq!(
            serde_json::to_value(PreferenceOfSimulationWorkers::AllAvailable).unwrap(),
            json!({ "mode": "all_available" })
        );
        assert_eq!(
            serde_json::to_value(PreferenceOfSimulationWorkers::Limited { limit: 4 }).unwrap(),
            json!({ "mode": "limited", "limit": 4 })
        );
    }

    #[test]
    fn parsing_uses_automatic_mode_for_missing_unsupported_or_invalid_values() {
        assert_eq!(
            parse_preference(None, None).unwrap_or_default(),
            PreferenceOfSimulationWorkers::AllAvailable
        );
        assert_eq!(
            parse_preference(Some(2), Some(json!({ "mode": "limited", "limit": 4 })))
                .unwrap_or_default(),
            PreferenceOfSimulationWorkers::AllAvailable
        );
        assert_eq!(
            parse_preference(Some(1), Some(json!({ "mode": "limited", "limit": 0 })))
                .unwrap_or_default(),
            PreferenceOfSimulationWorkers::AllAvailable
        );
        assert_eq!(
            parse_preference(Some(1), None).unwrap_or_default(),
            PreferenceOfSimulationWorkers::AllAvailable
        );
    }

    #[test]
    fn parsing_restores_supported_custom_preferences() {
        assert_eq!(
            parse_preference(Some(1), Some(json!({ "mode": "limited", "limit": 4 }))).unwrap(),
            PreferenceOfSimulationWorkers::Limited { limit: 4 }
        );
    }
}
