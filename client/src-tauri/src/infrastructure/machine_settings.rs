//! Machine-local preferences that affect Volvelle's simulation execution.
//!
//! Hardware capabilities are detected at runtime and are deliberately not persisted.
//! Only application-controlled preferences, currently the global concurrent trial-slot
//! ceiling, are stored in Tauri's local Store.

use std::sync::{Arc, RwLock};

use serde::{Deserialize, Serialize};
use serde_json::Value;
use specta::Type;
use tauri::Wry;
use tauri_plugin_store::Store;

pub const FILE_NAME_OF_MACHINE_SETTINGS: &str = "machine-settings.json";
const KEY_OF_TRIAL_SLOT_PREFERENCE: &str = "trialSlots";

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct DiagnosticsOfTrialSlotCapacity {
    pub cpu_capacity: usize,
    pub memory_capacity: usize,
    pub maximum_resource_capacity: usize,
    pub limiting_constraint: &'static str,
    pub explanation: String,
}

/// Explains the resource-derived ceiling before applying the operator preference.
pub fn diagnose_resource_capacity(
    cpu_capacity: usize,
    memory_capacity: usize,
) -> DiagnosticsOfTrialSlotCapacity {
    let cpu_capacity = cpu_capacity.min(i32::MAX as usize);
    let memory_capacity = memory_capacity.min(i32::MAX as usize);
    let maximum_resource_capacity = cpu_capacity.min(memory_capacity);
    let limiting_constraint = match cpu_capacity.cmp(&memory_capacity) {
        std::cmp::Ordering::Less => "cpu",
        std::cmp::Ordering::Greater => "memory",
        std::cmp::Ordering::Equal => "cpu_and_memory",
    };
    let explanation = format!(
        "CPU supports {cpu_capacity} Trial slots and the selected memory budget supports \
         {memory_capacity}; the resource-derived maximum is {maximum_resource_capacity}, \
         limited by {limiting_constraint}.",
    );

    DiagnosticsOfTrialSlotCapacity {
        cpu_capacity,
        memory_capacity,
        maximum_resource_capacity,
        limiting_constraint,
        explanation,
    }
}

/// Resolves the next-launch runtime allocator capacity from user preference and
/// independently measured machine constraints. Every valid Simulation may use this
/// resource-admitted pool; benchmark workload limits do not participate in admission.
pub fn resolve_trial_slot_capacity(
    preference: PreferenceOfTrialSlots,
    available_parallelism: usize,
    maximum_capacity_by_memory: usize,
) -> usize {
    preference
        .effective_capacity(available_parallelism)
        .min(maximum_capacity_by_memory)
        // Kotlin's runtime admission and execution dispatcher use signed Int capacities.
        .min(i32::MAX as usize)
}

/// User preference for the maximum number of concurrently executing Trials.
///
/// Trial slots are a concurrency ceiling in the single Ludii JVM, not a JVM process
/// count, CPU-thread, CPU-utilization, or memory-allocation limit. Resource admission
/// determines the global pool; every valid Simulation may use the resource-admitted slots.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(tag = "mode", rename_all = "snake_case")]
#[derive(Default)]
pub enum PreferenceOfTrialSlots {
    #[default]
    AllAvailable,
    Limited {
        limit: u32,
    },
}

impl PreferenceOfTrialSlots {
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
                Err("The concurrent trial-slot limit must be at least one.".to_owned())
            }
            Self::Limited { limit } => {
                let limit = usize::try_from(limit).unwrap_or(usize::MAX);
                if limit > available_parallelism {
                    Err(format!(
                        "The concurrent trial-slot limit cannot exceed the \
                         {available_parallelism} execution slots currently available."
                    ))
                } else {
                    Ok(())
                }
            }
        }
    }

    /// A persisted preference must never request zero trial slots.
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
/// configure the initial single-JVM runtime and its logical Trial-slot allocator. Saving a later
/// preference does not resize the allocator; the next application launch applies it.
pub struct StateOfMachineSettings {
    store: Option<Arc<Store<Wry>>>,
    preference: RwLock<PreferenceOfTrialSlots>,
}

impl StateOfMachineSettings {
    /// Loads the canonical preference, defaulting to automatic parallelism when
    /// the store is unavailable or the stored value is invalid.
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

    pub fn preference(&self) -> PreferenceOfTrialSlots {
        self.preference
            .read()
            .map_or_else(|_| PreferenceOfTrialSlots::default(), |value| *value)
    }

    /// Saves a preference immediately. The running JVM and Trial-slot allocator are
    /// intentionally not resized; the saved value is applied when Volvelle is restarted.
    pub fn save_preference(
        &self,
        preference: PreferenceOfTrialSlots,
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

fn load_preference_from_store(store: &Store<Wry>) -> PreferenceOfTrialSlots {
    if store.is_empty() {
        let preference = PreferenceOfTrialSlots::default();
        if let Err(error) = write_preference_to_store(store, preference) {
            tracing::warn!(
                %error,
                "Could not initialize machine settings; using automatic trial-slot allocation"
            );
        }
        return preference;
    }

    match parse_preference(store.get(KEY_OF_TRIAL_SLOT_PREFERENCE)) {
        Ok(preference) => preference,
        Err(error) => {
            tracing::warn!(%error, "Machine settings are invalid; using automatic trial-slot allocation");
            PreferenceOfTrialSlots::default()
        }
    }
}

fn write_preference_to_store(
    store: &Store<Wry>,
    preference: PreferenceOfTrialSlots,
) -> Result<(), String> {
    let value = serde_json::to_value(preference)
        .map_err(|error| format!("Could not serialize the trial-slot preference: {error}"))?;
    store.set(KEY_OF_TRIAL_SLOT_PREFERENCE, value);
    store
        .save()
        .map_err(|error| format!("Could not save machine settings: {error}"))
}

/// Parses the one canonical machine preference shape.
fn parse_preference(value: Option<Value>) -> Result<PreferenceOfTrialSlots, String> {
    let value = value.ok_or_else(|| "The trial-slot preference is missing.".to_owned())?;
    let preference = serde_json::from_value::<PreferenceOfTrialSlots>(value)
        .map_err(|error| format!("Could not parse the trial-slot preference: {error}"))?;
    if !preference.is_valid() {
        return Err("The saved concurrent trial-slot limit must be at least one.".to_owned());
    }
    Ok(preference)
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::*;

    #[test]
    fn resource_capacity_diagnostic_explains_the_limiting_constraint() {
        let cpu_limited = diagnose_resource_capacity(6, 12);
        assert_eq!(cpu_limited.maximum_resource_capacity, 6);
        assert_eq!(cpu_limited.limiting_constraint, "cpu");
        assert!(cpu_limited.explanation.contains("CPU supports 6"));

        let memory_limited = diagnose_resource_capacity(12, 4);
        assert_eq!(memory_limited.maximum_resource_capacity, 4);
        assert_eq!(memory_limited.limiting_constraint, "memory");

        let jointly_limited = diagnose_resource_capacity(8, 8);
        assert_eq!(jointly_limited.limiting_constraint, "cpu_and_memory");
    }

    #[test]
    fn resource_capacity_diagnostic_clamps_runtime_representation_overflow() {
        let diagnostic = diagnose_resource_capacity(usize::MAX, usize::MAX);
        assert_eq!(diagnostic.maximum_resource_capacity, i32::MAX as usize);
        assert_eq!(diagnostic.cpu_capacity, i32::MAX as usize);
        assert_eq!(diagnostic.memory_capacity, i32::MAX as usize);
    }

    #[test]
    fn automatic_mode_uses_all_available_parallelism() {
        assert_eq!(
            PreferenceOfTrialSlots::AllAvailable.effective_capacity(16),
            16
        );
    }

    #[test]
    fn custom_mode_reduces_parallelism_without_an_arbitrary_upper_bound() {
        assert_eq!(
            PreferenceOfTrialSlots::Limited { limit: 4 }.effective_capacity(16),
            4
        );
        assert_eq!(
            PreferenceOfTrialSlots::Limited { limit: 64 }.effective_capacity(128),
            64
        );
    }

    #[test]
    fn custom_mode_is_clamped_when_available_parallelism_decreases() {
        assert_eq!(
            PreferenceOfTrialSlots::Limited { limit: 12 }.effective_capacity(4),
            4
        );
    }

    #[test]
    fn resolved_capacity_is_the_minimum_of_preference_cpu_and_memory() {
        assert_eq!(
            resolve_trial_slot_capacity(PreferenceOfTrialSlots::AllAvailable, 16, 8),
            8
        );
        assert_eq!(
            resolve_trial_slot_capacity(PreferenceOfTrialSlots::Limited { limit: 8 }, 16, 12),
            8
        );
        assert_eq!(
            resolve_trial_slot_capacity(PreferenceOfTrialSlots::Limited { limit: 8 }, 4, 12),
            4
        );
        assert_eq!(
            resolve_trial_slot_capacity(PreferenceOfTrialSlots::AllAvailable, 16, 0),
            0
        );
    }

    #[test]
    fn custom_limit_validation_rejects_zero_and_values_above_current_parallelism() {
        assert!(
            PreferenceOfTrialSlots::Limited { limit: 0 }
                .validate_for_available_parallelism(8)
                .is_err()
        );
        assert!(
            PreferenceOfTrialSlots::Limited { limit: 9 }
                .validate_for_available_parallelism(8)
                .is_err()
        );
        assert!(
            PreferenceOfTrialSlots::Limited { limit: 8 }
                .validate_for_available_parallelism(8)
                .is_ok()
        );
    }

    #[test]
    fn effective_capacity_always_contains_at_least_one_slot() {
        assert_eq!(
            PreferenceOfTrialSlots::AllAvailable.effective_capacity(0),
            1
        );
        assert_eq!(
            PreferenceOfTrialSlots::Limited { limit: 0 }.effective_capacity(0),
            1
        );
    }

    #[test]
    fn unavailable_store_uses_automatic_mode_and_rejects_persistence() {
        let settings = StateOfMachineSettings::load(None);

        assert_eq!(settings.preference(), PreferenceOfTrialSlots::AllAvailable);
        assert!(
            settings
                .save_preference(PreferenceOfTrialSlots::Limited { limit: 2 }, 8)
                .is_err()
        );
        assert_eq!(settings.preference(), PreferenceOfTrialSlots::AllAvailable);
    }

    #[test]
    fn preference_serialization_matches_the_local_store_schema() {
        assert_eq!(
            serde_json::to_value(PreferenceOfTrialSlots::AllAvailable).unwrap(),
            json!({ "mode": "all_available" })
        );
        assert_eq!(
            serde_json::to_value(PreferenceOfTrialSlots::Limited { limit: 4 }).unwrap(),
            json!({ "mode": "limited", "limit": 4 })
        );
    }

    #[test]
    fn parsing_rejects_missing_or_invalid_preferences() {
        assert!(parse_preference(None).is_err());
        assert!(parse_preference(Some(json!({ "mode": "limited", "limit": 0 }))).is_err());
        assert!(parse_preference(Some(json!({ "mode": "unknown" }))).is_err());
    }

    #[test]
    fn parsing_restores_the_canonical_trial_slot_preference() {
        assert_eq!(
            parse_preference(Some(json!({ "mode": "limited", "limit": 4 }))).unwrap(),
            PreferenceOfTrialSlots::Limited { limit: 4 }
        );
    }
}
