use std::path::Path;

use tauri::{Manager, State};

use crate::{
    features::simulations::coordinator::CoordinatorOfSimulations,
    infrastructure::{
        backup,
        jvm_memory::AdmissionOfLudiiRuntime,
        machine_resources::CapabilitiesOfMachine,
        machine_settings::{PreferenceOfTrialSlots, StateOfMachineSettings},
    },
};

use super::{
    dto::{
        RequestToUpdateTrialSlotPreference, ResponseOfBackupCreation, ResponseOfMachineSettings,
    },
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
/// The execution semaphore is intentionally not resized during the current session.
#[tauri::command]
pub fn update_trial_slot_preference(
    request: RequestToUpdateTrialSlotPreference,
    capabilities: State<'_, CapabilitiesOfMachine>,
    coordinator: State<'_, CoordinatorOfSimulations>,
    settings: State<'_, StateOfMachineSettings>,
    memory_admission: State<'_, AdmissionOfLudiiRuntime>,
) -> Result<ResponseOfMachineSettings, CommandErrorOfMachineSettings> {
    let maximum_capacity = capabilities.available_parallelism.min(i32::MAX as usize);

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

/// Creates a consistent backup in a new folder under the user-selected parent directory.
#[tauri::command]
pub async fn create_backup(
    application: tauri::AppHandle,
    path_of_parent_directory: String,
    state: State<'_, crate::app::state::StateOfApp>,
    settings: State<'_, StateOfMachineSettings>,
) -> Result<ResponseOfBackupCreation, CommandErrorOfMachineSettings> {
    let application_data_parent = application
        .path()
        .app_data_dir()
        .map_err(|error| CommandErrorOfMachineSettings::backup(error.to_string()))?;
    let live_data_directory = application_data_parent.join("volvelle-v1");
    let path_of_parent_directory = Path::new(&path_of_parent_directory);
    std::fs::create_dir_all(path_of_parent_directory)
        .map_err(|error| CommandErrorOfMachineSettings::backup(error.to_string()))?;
    backup::ensure_backup_is_outside_live_data(path_of_parent_directory, &live_data_directory)
        .map_err(|error| CommandErrorOfMachineSettings::backup(error.to_string()))?;

    // Keep cross-database Simulation creation/deletion on one side of this snapshot.
    let _guard = state.workspace_execution_lock.lock().await;
    let receipt = backup::create_backup(
        path_of_parent_directory,
        &state.workspace_database,
        &state.execution_database,
        settings.preference(),
    )
    .await
    .map_err(|error| CommandErrorOfMachineSettings::backup(error.to_string()))?;

    Ok(ResponseOfBackupCreation {
        directory_name: receipt.directory_name,
    })
}

/// Validates and stages a backup, then restarts Volvelle. Startup installs the staged files
/// before opening either SQLite database, so no live connection can observe partial restore.
#[tauri::command]
pub async fn restore_backup(
    application: tauri::AppHandle,
    path_of_backup_directory: String,
) -> Result<(), CommandErrorOfMachineSettings> {
    let parent_directory_of_application_data = application
        .path()
        .app_data_dir()
        .map_err(|error| CommandErrorOfMachineSettings::backup(error.to_string()))?;

    backup::ensure_backup_is_outside_live_data(
        Path::new(&path_of_backup_directory),
        &parent_directory_of_application_data.join("volvelle-v1"),
    )
    .map_err(|error| CommandErrorOfMachineSettings::backup(error.to_string()))?;

    backup::stage_restore(
        Path::new(&path_of_backup_directory),
        &parent_directory_of_application_data,
    )
    .await
    .map_err(|error| CommandErrorOfMachineSettings::backup(error.to_string()))?;

    tracing::warn!(
        backup_directory = %path_of_backup_directory,
        "A validated Volvelle backup is staged; restarting to apply it"
    );
    // Ask Tauri's event loop to restart so RunEvent::Exit is delivered and the existing
    // coordinator/worker/database shutdown path runs before the process is replaced.
    application.request_restart();
    Ok(())
}
