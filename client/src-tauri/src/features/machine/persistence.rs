//! Persistence of machine execution preferences in the application Tauri Store.

use serde::Serialize;
use tauri::Wry;
use tauri_plugin_store::Store;

use super::model::{
    DEFAULT_JVM_MAX_HEAP_MEBIBYTES, PreferenceOfTrialSlots, validate_maximum_jvm_heap_mebibytes,
};

const KEY_OF_TRIAL_SLOT_PREFERENCE: &str = "machine.settings";
const KEY_OF_MAXIMUM_JVM_HEAP_MEBIBYTES: &str = "machine.jvm.maximumHeapMebibytes";

/// Reads the user's trial-slot preference directly from the shared Tauri Store.
pub fn load_trial_slot_preference(store: &Store<Wry>) -> PreferenceOfTrialSlots {
    match store.get(KEY_OF_TRIAL_SLOT_PREFERENCE) {
        Some(value) => parse_trial_slot_preference(value).unwrap_or_else(|error| {
            tracing::warn!(%error, "Trial-slot preference is invalid; using all available CPU parallelism");
            PreferenceOfTrialSlots::default()
        }),
        None => PreferenceOfTrialSlots::default(),
    }
}

/// Reads the saved maximum heap for the shared Ludii JVM.
pub fn load_maximum_jvm_heap_mebibytes(store: &Store<Wry>) -> u32 {
    match store.get(KEY_OF_MAXIMUM_JVM_HEAP_MEBIBYTES) {
        Some(value) => parse_maximum_jvm_heap_mebibytes(value).unwrap_or_else(|error| {
            tracing::warn!(
                %error,
                default_heap_mebibytes = DEFAULT_JVM_MAX_HEAP_MEBIBYTES,
                "JVM maximum heap preference is invalid; using the default"
            );
            DEFAULT_JVM_MAX_HEAP_MEBIBYTES
        }),
        None => DEFAULT_JVM_MAX_HEAP_MEBIBYTES,
    }
}

/// Saves the user's optional lower trial-slot ceiling.
pub fn save_trial_slot_preference(
    store: &Store<Wry>,
    preference: PreferenceOfTrialSlots,
) -> Result<(), String> {
    save_store_value(
        store,
        KEY_OF_TRIAL_SLOT_PREFERENCE,
        preference,
        "trial-slot preference",
    )
}

/// Saves the maximum heap used when the Ludii JVM is next spawned.
pub fn save_maximum_jvm_heap_mebibytes(
    store: &Store<Wry>,
    maximum_heap_mebibytes: u32,
) -> Result<(), String> {
    save_store_value(
        store,
        KEY_OF_MAXIMUM_JVM_HEAP_MEBIBYTES,
        maximum_heap_mebibytes,
        "maximum JVM heap preference",
    )
}

fn save_store_value<T: Serialize>(
    store: &Store<Wry>,
    key: &str,
    value: T,
    description: &str,
) -> Result<(), String> {
    let serialized = serde_json::to_value(value)
        .map_err(|error| format!("Could not serialize the {description}: {error}"))?;
    let previous_value = store.get(key);

    store.set(key, serialized);
    if let Err(error) = store.save() {
        match previous_value {
            Some(value) => store.set(key, value),
            None => {
                store.delete(key);
            }
        }
        if let Err(rollback_error) = store.save() {
            return Err(format!(
                "Could not save the {description} in Tauri Store: {error}; restoring the previous value also failed: {rollback_error}"
            ));
        }
        return Err(format!(
            "Could not save the {description} in Tauri Store: {error}"
        ));
    }

    Ok(())
}

fn parse_trial_slot_preference(value: serde_json::Value) -> Result<PreferenceOfTrialSlots, String> {
    let preference = serde_json::from_value::<PreferenceOfTrialSlots>(value)
        .map_err(|error| error.to_string())?;
    if !preference.is_valid() {
        return Err("The trial-slot preference is invalid.".to_owned());
    }
    Ok(preference)
}

fn parse_maximum_jvm_heap_mebibytes(value: serde_json::Value) -> Result<u32, String> {
    let maximum_heap_mebibytes =
        serde_json::from_value::<u32>(value).map_err(|error| error.to_string())?;
    validate_maximum_jvm_heap_mebibytes(maximum_heap_mebibytes)?;
    Ok(maximum_heap_mebibytes)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn trial_slot_preference_uses_its_typed_shape_and_rejects_unknown_fields() {
        assert_eq!(
            parse_trial_slot_preference(serde_json::json!({"mode": "all_available"})),
            Ok(PreferenceOfTrialSlots::AllAvailable {})
        );
        assert_eq!(
            parse_trial_slot_preference(serde_json::json!({"mode": "limited", "limit": 2})),
            Ok(PreferenceOfTrialSlots::Limited { limit: 2 })
        );
        assert!(
            parse_trial_slot_preference(serde_json::json!({
                "mode": "all_available",
                "unexpectedField": true
            }))
            .is_err()
        );
        assert!(
            parse_trial_slot_preference(serde_json::json!({
                "mode": "limited",
                "limit": 2,
                "legacyField": true
            }))
            .is_err()
        );
    }
}
