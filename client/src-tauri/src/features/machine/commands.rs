use tauri::State;

use crate::{
    features::simulations::coordinator::CoordinatorOfSimulations,
    infrastructure::{
        jvm_memory::AdmissionOfJvmProcesses,
        machine_resources::CapabilitiesOfMachine,
        machine_settings::{PreferenceOfSimulationWorkers, StateOfMachineSettings},
    },
};

use super::{
    dto::{RequestToUpdateSimulationWorkerPreference, ResponseOfMachineSettings},
    errors::CommandErrorOfMachineSettings,
};

/// Returns the startup machine-capability snapshot and the saved/running Trial-slot settings.
#[tauri::command]
pub fn get_machine_settings(
    capabilities: State<'_, CapabilitiesOfMachine>,
    coordinator: State<'_, CoordinatorOfSimulations>,
    settings: State<'_, StateOfMachineSettings>,
    memory_admission: State<'_, AdmissionOfJvmProcesses>,
) -> ResponseOfMachineSettings {
    response_of_machine_settings(
        capabilities.inner().clone(),
        coordinator.execution_slot_capacity(),
        settings.preference(),
        memory_admission.maximum_simulation_worker_process_count(),
        coordinator.slots_per_process(),
    )
}

/// Persists a machine-local Trial-slot preference for the next application launch.
/// The existing worker pool is not resized during the current session.
#[tauri::command]
pub fn update_simulation_worker_preference(
    request: RequestToUpdateSimulationWorkerPreference,
    capabilities: State<'_, CapabilitiesOfMachine>,
    coordinator: State<'_, CoordinatorOfSimulations>,
    settings: State<'_, StateOfMachineSettings>,
    memory_admission: State<'_, AdmissionOfJvmProcesses>,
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
        coordinator.execution_slot_capacity(),
        request.preference,
        memory_admission.maximum_simulation_worker_process_count(),
        coordinator.slots_per_process(),
    ))
}

fn response_of_machine_settings(
    capabilities: CapabilitiesOfMachine,
    active_worker_capacity: usize,
    preference: PreferenceOfSimulationWorkers,
    maximum_worker_process_count: usize,
    slots_per_process: usize,
) -> ResponseOfMachineSettings {
    ResponseOfMachineSettings::new(
        capabilities,
        preference,
        active_worker_capacity,
        maximum_worker_process_count,
        slots_per_process,
    )
}
