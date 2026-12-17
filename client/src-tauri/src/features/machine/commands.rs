use tauri::State;

use crate::{
    features::simulations::coordinator::CoordinatorOfSimulations,
    infrastructure::{
        jvm_memory::AdmissionOfLudiiRuntime,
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
    memory_admission: State<'_, AdmissionOfLudiiRuntime>,
) -> ResponseOfMachineSettings {
    response_of_machine_settings(
        capabilities.inner().clone(),
        coordinator.execution_slot_capacity(),
        settings.preference(),
        memory_admission.plan(),
    )
}

/// Saves the user's optional lower trial-slot ceiling for the next application launch.
/// The running JVM allocator is intentionally not resized during the current session.
#[tauri::command]
pub fn update_trial_slot_preference(
    request: RequestToUpdateTrialSlotPreference,
    capabilities: State<'_, CapabilitiesOfMachine>,
    coordinator: State<'_, CoordinatorOfSimulations>,
    settings: State<'_, StateOfMachineSettings>,
    memory_admission: State<'_, AdmissionOfLudiiRuntime>,
) -> Result<ResponseOfMachineSettings, CommandErrorOfMachineSettings> {
    let maximum_hard_capacity = memory_admission
        .maximum_trial_slot_capacity_by_memory()
        .min(i32::MAX as usize);

    request
        .preference
        .validate_for_hard_capacity(maximum_hard_capacity)
        .map_err(CommandErrorOfMachineSettings::invalid_trial_slot_preference)?;

    settings
        .save_preference(request.preference, maximum_hard_capacity)
        .map_err(CommandErrorOfMachineSettings::storage)?;

    Ok(response_of_machine_settings(
        capabilities.inner().clone(),
        coordinator.execution_slot_capacity(),
        request.preference,
        memory_admission.plan(),
    ))
}

fn response_of_machine_settings(
    capabilities: CapabilitiesOfMachine,
    active_trial_slot_capacity: usize,
    preference: PreferenceOfTrialSlots,
    memory_plan: &crate::infrastructure::jvm_memory::PlanOfLudiiRuntimeMemory,
) -> ResponseOfMachineSettings {
    ResponseOfMachineSettings::new(
        capabilities,
        preference,
        active_trial_slot_capacity,
        memory_plan,
    )
}
