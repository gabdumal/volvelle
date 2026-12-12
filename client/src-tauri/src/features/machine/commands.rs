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

/// Returns current machine capabilities and the saved/running simulation worker settings.
#[tauri::command]
#[specta::specta]
pub fn get_machine_settings(
    coordinator: State<'_, CoordinatorOfSimulations>,
    settings: State<'_, StateOfMachineSettings>,
) -> ResponseOfMachineSettings {
    response_of_machine_settings(coordinator.worker_capacity(), settings.preference())
}

/// Persists a machine-local simulation worker preference for the next application launch.
/// The existing worker pool is not resized during the current session.
#[tauri::command]
#[specta::specta]
pub fn update_simulation_worker_preference(
    request: RequestToUpdateSimulationWorkerPreference,
    coordinator: State<'_, CoordinatorOfSimulations>,
    settings: State<'_, StateOfMachineSettings>,
) -> Result<ResponseOfMachineSettings, CommandErrorOfMachineSettings> {
    let capabilities = CapabilitiesOfMachine::detect();
    request
        .preference
        .validate_for_available_parallelism(capabilities.available_parallelism)
        .map_err(CommandErrorOfMachineSettings::invalid_worker_preference)?;

    settings
        .save_preference(request.preference, capabilities.available_parallelism)
        .map_err(CommandErrorOfMachineSettings::storage)?;

    Ok(ResponseOfMachineSettings::new(
        capabilities,
        request.preference,
        coordinator.worker_capacity(),
    ))
}

fn response_of_machine_settings(
    active_worker_capacity: usize,
    preference: PreferenceOfSimulationWorkers,
) -> ResponseOfMachineSettings {
    ResponseOfMachineSettings::new(
        CapabilitiesOfMachine::detect(),
        preference,
        active_worker_capacity,
    )
}
