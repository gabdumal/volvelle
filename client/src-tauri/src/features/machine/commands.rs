use std::sync::{Arc, Mutex};

use tauri::{State, Wry};
use tauri_plugin_store::Store;

use crate::{
    features::{
        machine::{
            model::{
                PreferenceOfTrialSlots, maximum_jvm_heap_capacity_mebibytes,
                validate_maximum_jvm_heap_mebibytes_for_capacity,
            },
            persistence::{
                load_maximum_jvm_heap_mebibytes, load_trial_slot_preference,
                save_maximum_jvm_heap_mebibytes, save_trial_slot_preference,
            },
        },
        simulations::coordinator::CoordinatorOfSimulations,
    },
    infrastructure::machine_resources::CapabilitiesOfMachine,
    integrations::ludii::RuntimeOfLudii,
};

use super::{
    dto::{
        RequestToUpdateMaximumJvmHeap, RequestToUpdateTrialSlotPreference,
        ResponseOfMachineSettings,
    },
    errors::CommandErrorOfMachineSettings,
};

/// Returns the machine-capability snapshot and saved execution-resource settings.
#[tauri::command]
pub fn get_machine_settings(
    capabilities: State<'_, CapabilitiesOfMachine>,
    coordinator: State<'_, CoordinatorOfSimulations>,
    store: State<'_, Arc<Store<Wry>>>,
    write_lock: State<'_, Mutex<()>>,
    runtime_of_ludii: State<'_, RuntimeOfLudii>,
) -> ResponseOfMachineSettings {
    // Do not expose an in-progress Store mutation before its explicit save completes.
    let _read_guard = write_lock
        .lock()
        .unwrap_or_else(std::sync::PoisonError::into_inner);
    response_of_machine_settings(
        capabilities.inner().clone(),
        coordinator.execution_slot_capacity(),
        load_trial_slot_preference(store.inner()),
        runtime_of_ludii.maximum_heap_mebibytes(),
        load_maximum_jvm_heap_mebibytes(store.inner()),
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
    runtime_of_ludii: State<'_, RuntimeOfLudii>,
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
        runtime_of_ludii.maximum_heap_mebibytes(),
        load_maximum_jvm_heap_mebibytes(store.inner()),
    ))
}

/// Saves the heap limit used when Volvelle next spawns the shared Ludii JVM.
#[tauri::command]
pub fn update_maximum_jvm_heap(
    request: RequestToUpdateMaximumJvmHeap,
    capabilities: State<'_, CapabilitiesOfMachine>,
    coordinator: State<'_, CoordinatorOfSimulations>,
    store: State<'_, Arc<Store<Wry>>>,
    write_lock: State<'_, Mutex<()>>,
    runtime_of_ludii: State<'_, RuntimeOfLudii>,
) -> Result<ResponseOfMachineSettings, CommandErrorOfMachineSettings> {
    let maximum_heap_capacity_mebibytes =
        maximum_jvm_heap_capacity_mebibytes(capabilities.total_memory_bytes);
    validate_maximum_jvm_heap_mebibytes_for_capacity(
        request.maximum_heap_mebibytes,
        maximum_heap_capacity_mebibytes,
    )
    .map_err(CommandErrorOfMachineSettings::invalid_maximum_jvm_heap_preference)?;

    let _write_guard = write_lock.lock().map_err(|_| {
        CommandErrorOfMachineSettings::storage("Machine settings lock was poisoned.".to_owned())
    })?;
    save_maximum_jvm_heap_mebibytes(store.inner(), request.maximum_heap_mebibytes)
        .map_err(CommandErrorOfMachineSettings::storage)?;

    Ok(response_of_machine_settings(
        capabilities.inner().clone(),
        coordinator.execution_slot_capacity(),
        load_trial_slot_preference(store.inner()),
        runtime_of_ludii.maximum_heap_mebibytes(),
        request.maximum_heap_mebibytes,
    ))
}

fn response_of_machine_settings(
    capabilities: CapabilitiesOfMachine,
    active_trial_slot_capacity: u32,
    preference: PreferenceOfTrialSlots,
    active_maximum_heap_mebibytes: u32,
    maximum_heap_preference_mebibytes: u32,
) -> ResponseOfMachineSettings {
    ResponseOfMachineSettings::new(
        capabilities,
        preference,
        active_trial_slot_capacity,
        active_maximum_heap_mebibytes,
        maximum_heap_preference_mebibytes,
    )
}
