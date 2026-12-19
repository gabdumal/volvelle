use std::sync::{Arc, Mutex};

use tauri::{State, Wry};
use tauri_plugin_store::Store;

use crate::{
    features::{
        machine::{
            model::PreferenceOfTrialSlots,
            persistence::{load_trial_slot_preference, save_trial_slot_preference},
        },
        simulations::coordinator::CoordinatorOfSimulations,
    },
    infrastructure::machine_resources::CapabilitiesOfMachine,
};

use super::{
    dto::{RequestToUpdateTrialSlotPreference, ResponseOfMachineSettings},
    errors::CommandErrorOfMachineSettings,
};

/// Returns the startup machine-capability snapshot and saved/current trial-slot settings.
#[tauri::command]
pub fn get_machine_settings(
    capabilities: State<'_, CapabilitiesOfMachine>,
    coordinator: State<'_, CoordinatorOfSimulations>,
    store: State<'_, Arc<Store<Wry>>>,
    write_lock: State<'_, Mutex<()>>,
) -> ResponseOfMachineSettings {
    // Do not expose an in-progress Store mutation before its explicit save completes.
    let _read_guard = write_lock
        .lock()
        .unwrap_or_else(std::sync::PoisonError::into_inner);
    response_of_machine_settings(
        capabilities.inner().clone(),
        coordinator.execution_slot_capacity(),
        load_trial_slot_preference(store.inner()),
    )
}

/// Saves the user's optional lower trial-slot ceiling for the next application launch.
/// The execution semaphore is intentionally not resized during the current session.
#[tauri::command]
pub fn update_trial_slot_preference(
    request: RequestToUpdateTrialSlotPreference,
    capabilities: State<'_, CapabilitiesOfMachine>,
    coordinator: State<'_, CoordinatorOfSimulations>,
    store: State<'_, Arc<Store<Wry>>>,
    write_lock: State<'_, Mutex<()>>,
) -> Result<ResponseOfMachineSettings, CommandErrorOfMachineSettings> {
    let maximum_capacity = capabilities.available_parallelism;

    request
        .preference
        .validate_for_maximum_capacity(maximum_capacity)
        .map_err(CommandErrorOfMachineSettings::invalid_trial_slot_preference)?;

    let _write_guard = write_lock.lock().map_err(|_| {
        CommandErrorOfMachineSettings::storage("Machine settings lock was poisoned.".to_owned())
    })?;
    save_trial_slot_preference(store.inner(), request.preference)
        .map_err(CommandErrorOfMachineSettings::storage)?;

    Ok(response_of_machine_settings(
        capabilities.inner().clone(),
        coordinator.execution_slot_capacity(),
        request.preference,
    ))
}

fn response_of_machine_settings(
    capabilities: CapabilitiesOfMachine,
    active_trial_slot_capacity: u32,
    preference: PreferenceOfTrialSlots,
) -> ResponseOfMachineSettings {
    ResponseOfMachineSettings::new(capabilities, preference, active_trial_slot_capacity)
}
