//! Persistence of machine execution preferences in the application Tauri Store.

use tauri::Wry;
use tauri_plugin_store::Store;

use super::model::PreferenceOfTrialSlots;

const KEY_OF_TRIAL_SLOT_PREFERENCE: &str = "machine.settings";

/// Reads the user's machine preference directly from the shared Tauri Store.
pub fn load_trial_slot_preference(store: &Store<Wry>) -> PreferenceOfTrialSlots {
    match store.get(KEY_OF_TRIAL_SLOT_PREFERENCE) {
        Some(value) => parse_trial_slot_preference(value).unwrap_or_else(|error| {
            tracing::warn!(%error, "Trial-slot preference is invalid; using all available CPU parallelism");
            PreferenceOfTrialSlots::default()
        }),
        None => PreferenceOfTrialSlots::default(),
    }
}

/// Saves the user's machine preference directly to the shared Tauri Store.
/// The caller validates the requested limit against current machine capacity.
pub fn save_trial_slot_preference(
    store: &Store<Wry>,
    preference: PreferenceOfTrialSlots,
) -> Result<(), String> {
    let serialized = serde_json::to_value(preference)
        .map_err(|error| format!("Could not serialize the trial-slot preference: {error}"))?;
    let previous_value = store.get(KEY_OF_TRIAL_SLOT_PREFERENCE);

    store.set(KEY_OF_TRIAL_SLOT_PREFERENCE, serialized);
    if let Err(error) = store.save() {
        match previous_value {
            Some(value) => store.set(KEY_OF_TRIAL_SLOT_PREFERENCE, value),
            None => {
                store.delete(KEY_OF_TRIAL_SLOT_PREFERENCE);
            }
        }
        if let Err(rollback_error) = store.save() {
            return Err(format!(
                "Could not save the trial-slot preference in Tauri Store: {error}; restoring the previous value also failed: {rollback_error}"
            ));
        }
        return Err(format!(
            "Could not save the trial-slot preference in Tauri Store: {error}"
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
