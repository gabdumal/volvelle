use tauri::State;

use crate::{
    features::simulations::coordinator::CoordinatorOfSimulations,
    infrastructure::{
        machine_resources::CapabilitiesOfMachine,
        machine_settings::{PreferenceOfSimulationWorkers, StateOfMachineSettings},
    },
};

use super::{
    dto::{RequestToUpdateSimulationWorkerPreference, ResponseOfMachineSettings},
    errors::CommandErrorOfMachineSettings,
};

/// Returns the startup machine-capability snapshot and the saved/running worker settings.
#[tauri::command]
#[specta::specta]
pub fn get_machine_settings(
    capabilities: State<'_, CapabilitiesOfMachine>,
    coordinator: State<'_, CoordinatorOfSimulations>,
    settings: State<'_, StateOfMachineSettings>,
) -> ResponseOfMachineSettings {
    response_of_machine_settings(
        capabilities.inner().clone(),
        coordinator.worker_capacity(),
        settings.preference(),
    )
}

/// Persists a machine-local simulation worker preference for the next application launch.
/// The existing worker pool is not resized during the current session.
#[tauri::command]
#[specta::specta]
pub fn update_simulation_worker_preference(
    request: RequestToUpdateSimulationWorkerPreference,
    capabilities: State<'_, CapabilitiesOfMachine>,
    coordinator: State<'_, CoordinatorOfSimulations>,
    settings: State<'_, StateOfMachineSettings>,
) -> Result<ResponseOfMachineSettings, CommandErrorOfMachineSettings> {
    request
        .preference
        .validate_for_available_parallelism(capabilities.available_parallelism)
        .map_err(CommandErrorOfMachineSettings::invalid_worker_preference)?;

    settings
        .save_preference(request.preference, capabilities.available_parallelism)
        .map_err(CommandErrorOfMachineSettings::storage)?;

    Ok(response_of_machine_settings(
        capabilities.inner().clone(),
        coordinator.worker_capacity(),
        request.preference,
    ))
}

fn response_of_machine_settings(
    capabilities: CapabilitiesOfMachine,
    active_worker_capacity: usize,
    preference: PreferenceOfSimulationWorkers,
) -> ResponseOfMachineSettings {
    ResponseOfMachineSettings::new(capabilities, preference, active_worker_capacity)
}
