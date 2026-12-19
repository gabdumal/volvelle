use tauri::State;

use crate::{
    features::simulations::coordinator::CoordinatorOfSimulations,
    infrastructure::{
        machine_resources::CapabilitiesOfMachine,
        machine_settings::{PreferenceOfTrialSlots, StateOfMachineSettings},
    },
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
    settings: State<'_, StateOfMachineSettings>,
) -> ResponseOfMachineSettings {
    response_of_machine_settings(
        capabilities.inner().clone(),
        coordinator.execution_slot_capacity(),
        settings.preference(),
    )
}

/// Saves the user's optional lower trial-slot ceiling for the next application launch.
/// The execution semaphore is intentionally not resized during the current session.
#[tauri::command]
pub fn update_trial_slot_preference(
    request: RequestToUpdateTrialSlotPreference,
    capabilities: State<'_, CapabilitiesOfMachine>,
    coordinator: State<'_, CoordinatorOfSimulations>,
    settings: State<'_, StateOfMachineSettings>,
) -> Result<ResponseOfMachineSettings, CommandErrorOfMachineSettings> {
    let maximum_capacity = capabilities.available_parallelism;

    request
        .preference
        .validate_for_maximum_capacity(maximum_capacity)
        .map_err(CommandErrorOfMachineSettings::invalid_trial_slot_preference)?;

    settings
        .save_preference(request.preference, maximum_capacity)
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
