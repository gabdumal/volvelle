use std::{
    fs,
    path::{Path, PathBuf},
    time::Duration,
};

use specta_typescript::{Layout, Typescript};
use tauri::{Emitter, Manager};
use tauri_plugin_store::StoreExt;
use tauri_specta::{Builder, ErrorHandlingMode, collect_commands};

use crate::features::simulations::coordinator::CoordinatorOfSimulations;
use crate::{
    app::{database_watcher::WatcherOfDatabase, state::StateOfApp},
    features::{machine, projects, prototypes, simulations, variants},
    infrastructure::{
        database::connect_database,
        database_changes::PublisherOfDatabaseChanges,
        jvm_memory::AdmissionOfLudiiRuntime,
        logging::initialize_logging,
        machine_resources::{
            CapabilitiesOfMachine, EVENT_OF_MACHINE_RESOURCE_USAGE,
            INTERVAL_OF_MACHINE_RESOURCE_SAMPLING_IN_SECONDS, MonitorOfMachineResources,
        },
        machine_settings::{
            FILE_NAME_OF_MACHINE_SETTINGS, StateOfMachineSettings, diagnose_resource_capacity,
            resolve_trial_slot_capacity,
        },
    },
    integrations::ludii::RuntimeOfLudii,
};

type BuilderOfSpecta = Builder<tauri::Wry>;

fn builder_with_project_commands() -> BuilderOfSpecta {
    Builder::<tauri::Wry>::new().commands(collect_commands![
        projects::commands::create_project,
        projects::commands::get_project,
        projects::commands::list_projects,
        projects::commands::update_project,
        projects::commands::delete_project,
    ])
}

fn builder_with_prototype_commands() -> BuilderOfSpecta {
    Builder::<tauri::Wry>::new().commands(collect_commands![
        prototypes::commands::create_prototype_in_project,
        prototypes::commands::get_prototype_in_project,
        prototypes::commands::list_prototypes_in_project,
        prototypes::commands::update_prototype_in_project,
        prototypes::commands::delete_prototype_in_project,
    ])
}

fn builder_with_variant_commands() -> BuilderOfSpecta {
    Builder::<tauri::Wry>::new().commands(collect_commands![
        variants::commands::create_variant_in_prototype,
        variants::commands::get_configuration_of_prototype,
        variants::commands::list_variants_in_prototype,
        variants::commands::delete_variant_in_prototype,
        variants::commands::get_requirements_for_variant_creation,
        variants::commands::update_activation_of_variants,
        variants::commands::update_annotations_of_variant,
    ])
}

fn builder_with_machine_commands() -> BuilderOfSpecta {
    Builder::<tauri::Wry>::new().commands(collect_commands![
        machine::commands::get_machine_settings,
        machine::commands::update_trial_slot_preference,
    ])
}

fn builder_with_simulation_commands() -> BuilderOfSpecta {
    Builder::<tauri::Wry>::new().commands(collect_commands![
        simulations::commands::list_ludii_agents_for_variant,
        simulations::commands::inspect_ludii_agents_for_variant,
        simulations::commands::create_simulation,
        simulations::commands::update_annotations_of_simulation,
        simulations::commands::delete_simulation,
        simulations::commands::get_simulation,
        simulations::commands::list_simulations_of_variant,
        simulations::commands::list_queued_simulations,
        simulations::commands::get_simulation_queue_status,
        simulations::commands::list_trials_of_simulation,
        simulations::commands::get_simulation_summary,
        simulations::commands::pause_simulation,
        simulations::commands::resume_simulation,
        simulations::commands::cancel_simulation,
    ])
}

fn commands_builder() -> BuilderOfSpecta {
    // Builder::commands replaces the previous command set. Register every feature in
    // this single call; chaining feature builders would leave only the final feature
    // available to the runtime invoke handler.
    Builder::<tauri::Wry>::new()
        .commands(collect_commands![
            projects::commands::create_project,
            projects::commands::get_project,
            projects::commands::list_projects,
            projects::commands::update_project,
            projects::commands::delete_project,
            prototypes::commands::create_prototype_in_project,
            prototypes::commands::get_prototype_in_project,
            prototypes::commands::list_prototypes_in_project,
            prototypes::commands::update_prototype_in_project,
            prototypes::commands::delete_prototype_in_project,
            variants::commands::create_variant_in_prototype,
            variants::commands::get_configuration_of_prototype,
            variants::commands::list_variants_in_prototype,
            variants::commands::delete_variant_in_prototype,
            variants::commands::get_requirements_for_variant_creation,
            variants::commands::update_activation_of_variants,
            variants::commands::update_annotations_of_variant,
            simulations::commands::list_ludii_agents_for_variant,
            simulations::commands::inspect_ludii_agents_for_variant,
            simulations::commands::create_simulation,
            simulations::commands::update_annotations_of_simulation,
            simulations::commands::delete_simulation,
            simulations::commands::get_simulation,
            simulations::commands::list_simulations_of_variant,
            simulations::commands::list_queued_simulations,
            simulations::commands::get_simulation_queue_status,
            simulations::commands::list_trials_of_simulation,
            simulations::commands::get_simulation_summary,
            simulations::commands::pause_simulation,
            simulations::commands::resume_simulation,
            simulations::commands::cancel_simulation,
            machine::commands::get_machine_settings,
            machine::commands::update_trial_slot_preference,
        ])
        .error_handling(ErrorHandlingMode::Result)
}

fn projects_commands_builder() -> BuilderOfSpecta {
    builder_with_project_commands().error_handling(ErrorHandlingMode::Result)
}

fn prototypes_commands_builder() -> BuilderOfSpecta {
    builder_with_prototype_commands().error_handling(ErrorHandlingMode::Result)
}

fn variants_commands_builder() -> BuilderOfSpecta {
    builder_with_variant_commands().error_handling(ErrorHandlingMode::Result)
}

fn simulations_commands_builder() -> BuilderOfSpecta {
    builder_with_simulation_commands().error_handling(ErrorHandlingMode::Result)
}

fn export_builder_file(builder: BuilderOfSpecta, path_of_generated_file: &Path) {
    if let Some(directory_of_generated_file) = path_of_generated_file.parent() {
        fs::create_dir_all(directory_of_generated_file)
            .expect("could not create feature binding directory");
    }

    // Each feature artifact is an independent, flat TypeScript module. The multi-file
    // layout treats the output as a generated directory and replaces its contents on
    // export; using it for several builders in one directory leaves only the last one.
    builder
        .export(
            Typescript::default().layout(Layout::FlatFile),
            path_of_generated_file,
        )
        .expect("could not export TypeScript bindings");
}

pub(crate) fn export_feature_bindings(directory_of_generated_bindings: &Path) {
    fs::create_dir_all(directory_of_generated_bindings)
        .expect("could not create generated TypeScript binding directory");

    let directory_of_project_bindings = directory_of_generated_bindings.join("projects");
    let directory_of_prototype_bindings = directory_of_generated_bindings.join("prototypes");
    let directory_of_variant_bindings = directory_of_generated_bindings.join("variants");
    let directory_of_simulation_bindings = directory_of_generated_bindings.join("simulations");
    let directory_of_machine_bindings = directory_of_generated_bindings.join("machine");

    export_builder_file(
        projects_commands_builder(),
        &directory_of_project_bindings.join("commands.ts"),
    );
    export_builder_file(
        Builder::<tauri::Wry>::new()
            .constant("RULES_OF_PROJECT", projects::rules::RULES_OF_PROJECT),
        &directory_of_project_bindings.join("rules.ts"),
    );
    export_builder_file(
        Builder::<tauri::Wry>::new()
            .constant("NAMES_OF_PROJECT", projects::names::NAMES_OF_PROJECT),
        &directory_of_project_bindings.join("names.ts"),
    );
    export_builder_file(
        Builder::<tauri::Wry>::new().constant(
            "ERROR_CODES_OF_PROJECT",
            projects::errors::ERROR_CODES_OF_PROJECT,
        ),
        &directory_of_project_bindings.join("errors.ts"),
    );

    export_builder_file(
        prototypes_commands_builder(),
        &directory_of_prototype_bindings.join("commands.ts"),
    );
    export_builder_file(
        Builder::<tauri::Wry>::new()
            .constant("RULES_OF_PROTOTYPE", prototypes::rules::RULES_OF_PROTOTYPE),
        &directory_of_prototype_bindings.join("rules.ts"),
    );
    export_builder_file(
        Builder::<tauri::Wry>::new()
            .constant("NAMES_OF_PROTOTYPE", prototypes::names::NAMES_OF_PROTOTYPE),
        &directory_of_prototype_bindings.join("names.ts"),
    );
    export_builder_file(
        Builder::<tauri::Wry>::new().constant(
            "ERROR_CODES_OF_PROTOTYPE",
            prototypes::errors::ERROR_CODES_OF_PROTOTYPE,
        ),
        &directory_of_prototype_bindings.join("errors.ts"),
    );

    export_builder_file(
        variants_commands_builder(),
        &directory_of_variant_bindings.join("commands.ts"),
    );
    export_builder_file(
        Builder::<tauri::Wry>::new()
            .constant("RULES_OF_VARIANT", variants::rules::RULES_OF_VARIANT),
        &directory_of_variant_bindings.join("rules.ts"),
    );
    export_builder_file(
        Builder::<tauri::Wry>::new()
            .constant("NAMES_OF_VARIANT", variants::names::NAMES_OF_VARIANT),
        &directory_of_variant_bindings.join("names.ts"),
    );
    export_builder_file(
        Builder::<tauri::Wry>::new().constant(
            "ERROR_CODES_OF_VARIANT",
            variants::errors::ERROR_CODES_OF_VARIANT,
        ),
        &directory_of_variant_bindings.join("errors.ts"),
    );
    export_builder_file(
        simulations_commands_builder(),
        &directory_of_simulation_bindings.join("commands.ts"),
    );
    export_builder_file(
        builder_with_machine_commands().error_handling(ErrorHandlingMode::Result),
        &directory_of_machine_bindings.join("commands.ts"),
    );
    export_builder_file(
        Builder::<tauri::Wry>::new().constant(
            "ERROR_CODES_OF_MACHINE_SETTINGS",
            machine::errors::ERROR_CODES_OF_MACHINE_SETTINGS,
        ),
        &directory_of_machine_bindings.join("errors.ts"),
    );
    export_builder_file(
        Builder::<tauri::Wry>::new().constant(
            "NAMES_OF_SIMULATION",
            simulations::names::NAMES_OF_SIMULATION,
        ),
        &directory_of_simulation_bindings.join("names.ts"),
    );
    export_builder_file(
        Builder::<tauri::Wry>::new().constant(
            "RULES_OF_SIMULATION",
            simulations::rules::RULES_OF_SIMULATION,
        ),
        &directory_of_simulation_bindings.join("rules.ts"),
    );
    export_builder_file(
        Builder::<tauri::Wry>::new().constant(
            "ERROR_CODES_OF_SIMULATION",
            simulations::errors::ERROR_CODES_OF_SIMULATION,
        ),
        &directory_of_simulation_bindings.join("errors.ts"),
    );
}

pub fn export_typescript_bindings() {
    let directory_of_generated_bindings =
        PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../src/shared/api/generated");

    if directory_of_generated_bindings.exists() {
        fs::remove_dir_all(&directory_of_generated_bindings)
            .expect("could not clean generated TypeScript binding directory");
    }

    export_feature_bindings(&directory_of_generated_bindings);
}

pub fn run() {
    initialize_logging();

    let builder_of_commands = commands_builder();

    let builder_of_application = tauri::Builder::default()
        .plugin(tauri_plugin_shell::init())
        .plugin(tauri_plugin_store::Builder::default().build());

    // Dev Invoke is intentionally restricted to debug builds.
    #[cfg(debug_assertions)]
    let builder_of_application = builder_of_application.plugin(tauri_plugin_dev_invoke::init());

    let application = builder_of_application
        .setup(|application| {
            let directory_of_application_data = application.path().app_data_dir()?;
            fs::create_dir_all(&directory_of_application_data)?;
            let path_of_database = directory_of_application_data.join("volvelle.sqlite3");

            let store_of_machine_settings = match application.store(FILE_NAME_OF_MACHINE_SETTINGS) {
                Ok(store) => Some(store),
                Err(error) => {
                    tracing::warn!(
                        %error,
                        concat!(
                            "Could not open machine settings store; automatic trial-slot ",
                            "allocation will be used",
                        )
                    );
                    None
                }
            };
            let capabilities_of_machine = CapabilitiesOfMachine::detect();
            let total_memory_bytes = capabilities_of_machine.total_memory_bytes;
            let admission_of_ludii_runtime =
                AdmissionOfLudiiRuntime::detect(&capabilities_of_machine);
            let state_of_machine_settings = StateOfMachineSettings::load(store_of_machine_settings);
            let requested_execution_slot_capacity = state_of_machine_settings
                .preference()
                .effective_capacity(capabilities_of_machine.available_parallelism);
            let maximum_capacity_by_memory =
                admission_of_ludii_runtime.maximum_trial_slot_capacity_by_memory();
            let resource_capacity_diagnostic = diagnose_resource_capacity(
                capabilities_of_machine.available_parallelism,
                maximum_capacity_by_memory,
            );
            let execution_slot_capacity = resolve_trial_slot_capacity(
                state_of_machine_settings.preference(),
                capabilities_of_machine.available_parallelism,
                maximum_capacity_by_memory,
            );
            tracing::info!(
                available_parallelism = capabilities_of_machine.available_parallelism,
                physical_core_count = ?capabilities_of_machine.physical_core_count,
                logical_processor_count = capabilities_of_machine.logical_processor_count,
                requested_execution_slot_capacity,
                execution_slot_capacity,
                maximum_capacity_by_memory,
                maximum_resource_safe_capacity =
                    resource_capacity_diagnostic.maximum_resource_capacity,
                limiting_constraint = resource_capacity_diagnostic.limiting_constraint,
                capacity_explanation = %resource_capacity_diagnostic.explanation,
                affinity_processor_count = ?capabilities_of_machine
                    .resource_diagnostics
                    .affinity_processor_count,
                cgroup_status = capabilities_of_machine.resource_diagnostics.cgroup_status,
                cgroup_version = ?capabilities_of_machine.resource_diagnostics.cgroup_version,
                cgroup_cpu_quota_millicores = ?capabilities_of_machine
                    .resource_diagnostics
                    .cgroup_cpu_quota_millicores,
                cgroup_memory_limit_bytes = ?capabilities_of_machine
                    .resource_diagnostics
                    .cgroup_memory_limit_bytes,
                cgroup_memory_current_bytes = ?capabilities_of_machine
                    .resource_diagnostics
                    .cgroup_memory_current_bytes,
                cgroup_memory_available_bytes = ?capabilities_of_machine
                    .resource_diagnostics
                    .cgroup_memory_available_bytes,
                swap_total_bytes = ?capabilities_of_machine.resource_diagnostics.swap_total_bytes,
                swap_free_bytes = ?capabilities_of_machine.resource_diagnostics.swap_free_bytes,
                memory_pressure_avg10_basis_points = ?capabilities_of_machine
                    .resource_diagnostics
                    .memory_pressure_avg10_basis_points,
                cgroup_memory_high_events = ?capabilities_of_machine
                    .resource_diagnostics
                    .cgroup_memory_high_events,
                cgroup_memory_max_events = ?capabilities_of_machine
                    .resource_diagnostics
                    .cgroup_memory_max_events,
                cgroup_memory_fail_count = ?capabilities_of_machine
                    .resource_diagnostics
                    .cgroup_memory_fail_count,
                cgroup_oom_events = ?capabilities_of_machine.resource_diagnostics.cgroup_oom_events,
                cgroup_oom_kill_events =
                    ?capabilities_of_machine.resource_diagnostics.cgroup_oom_kill_events,
                cgroup_under_oom = ?capabilities_of_machine.resource_diagnostics.cgroup_under_oom,
                cgroup_cpu_throttled_periods = ?capabilities_of_machine
                    .resource_diagnostics
                    .cgroup_cpu_throttled_periods,
                cgroup_cpu_throttled_usec = ?capabilities_of_machine
                    .resource_diagnostics
                    .cgroup_cpu_throttled_usec,
                runtime_memory_admission = admission_of_ludii_runtime.can_admit_ludii_runtime(),
                "Configured the single Ludii runtime and resource-admitted Trial-slot capacity"
            );
            if execution_slot_capacity < requested_execution_slot_capacity {
                tracing::warn!(
                    requested_execution_slot_capacity,
                    execution_slot_capacity,
                    "The requested Trial-slot capacity was reduced by CPU or memory admission"
                );
            }
            application.manage(capabilities_of_machine);
            application.manage(admission_of_ludii_runtime.clone());
            application.manage(state_of_machine_settings);

            let database = tauri::async_runtime::block_on(connect_database(&path_of_database))?;
            let publisher_of_database_changes =
                PublisherOfDatabaseChanges::new(application.handle().clone());
            application.manage(StateOfApp {
                database: database.clone(),
                database_changes: publisher_of_database_changes.clone(),
            });

            // One lazy runtime serves prototype inspection, compilation, agent discovery,
            // and Trial execution. Merely launching the desktop application does not start Java.
            let ludii_runtime = RuntimeOfLudii::start(
                application.handle(),
                admission_of_ludii_runtime.clone(),
                execution_slot_capacity,
            );
            application.manage(ludii_runtime.clone());

            // Prime sysinfo's CPU counters before the first published measurement and
            // seed the adaptive admission policy from the same current memory source
            // that produced the startup admission plan (host or cgroup).
            let monitor_of_machine_resources = MonitorOfMachineResources::new(total_memory_bytes);
            let initial_usage = monitor_of_machine_resources.sample();
            let admission_for_monitor = admission_of_ludii_runtime.clone();

            let coordinator = CoordinatorOfSimulations::new(
                ludii_runtime,
                database.clone(),
                publisher_of_database_changes.clone(),
                execution_slot_capacity,
                admission_of_ludii_runtime,
            );
            let initial_available_memory = admission_for_monitor.current_available_memory_bytes(
                initial_usage
                    .memory_measurement_is_available
                    .then_some(initial_usage.available_memory_bytes),
            );
            coordinator.observe_available_memory_for_admission(initial_available_memory);
            coordinator.observe_cpu_utilization_for_admission(initial_usage.cpu_usage_percent);
            tauri::async_runtime::block_on(coordinator.recover_interrupted())?;
            application.manage(coordinator.clone());

            let handle_of_application = application.handle().clone();
            let coordinator_for_monitor = coordinator.clone();
            tauri::async_runtime::spawn(async move {
                let mut interval = tokio::time::interval(Duration::from_secs(
                    INTERVAL_OF_MACHINE_RESOURCE_SAMPLING_IN_SECONDS,
                ));
                // The first interval tick is immediate; consume it so the first
                // event is emitted only after a complete sampling window.
                interval.tick().await;

                loop {
                    interval.tick().await;
                    let mut usage = monitor_of_machine_resources.sample();
                    let available_memory_for_admission = admission_for_monitor
                        .current_available_memory_bytes(
                            usage
                                .memory_measurement_is_available
                                .then_some(usage.available_memory_bytes),
                        );
                    coordinator_for_monitor
                        .observe_available_memory_for_admission(available_memory_for_admission);
                    coordinator_for_monitor
                        .observe_cpu_utilization_for_admission(usage.cpu_usage_percent);
                    usage.set_trial_slot_capacities(
                        coordinator_for_monitor.effective_execution_slot_capacity(),
                        coordinator_for_monitor.execution_slot_capacity(),
                    );
                    if let Err(error) =
                        handle_of_application.emit(EVENT_OF_MACHINE_RESOURCE_USAGE, usage)
                    {
                        tracing::debug!(%error, "Could not publish machine resource usage");
                    }
                }
            });

            // Watch the containing directory, not just the main file: SQLite uses
            // WAL and may create, rename, checkpoint, or remove sidecar files.
            let watcher_of_database = tauri::async_runtime::block_on(WatcherOfDatabase::start(
                &path_of_database,
                database,
                publisher_of_database_changes,
                coordinator.clone(),
            ))?;
            application.manage(watcher_of_database);
            coordinator.start_scheduler();

            Ok(())
        })
        .invoke_handler(builder_of_commands.invoke_handler())
        .build(tauri::generate_context!())
        .expect("failed to build Tauri application");

    application.run(|application_handle, event| {
        if let tauri::RunEvent::Exit = event {
            if let Some(coordinator) = application_handle.try_state::<CoordinatorOfSimulations>() {
                let coordinator = coordinator.inner().clone();
                tauri::async_runtime::block_on(coordinator.shutdown_all());
            }
            if let Some(watcher_of_database) = application_handle.try_state::<WatcherOfDatabase>() {
                tauri::async_runtime::block_on(watcher_of_database.shutdown());
            }
            if let Some(ludii_runtime) = application_handle.try_state::<RuntimeOfLudii>() {
                ludii_runtime.shutdown_and_wait();
            }
        }
    });
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn runtime_command_builder_registers_commands_from_every_feature() {
        let directory = tempfile::tempdir().expect("could not create temporary directory");
        let path_of_bindings = directory.path().join("commands.ts");

        commands_builder()
            .export(
                Typescript::default().layout(Layout::FlatFile),
                &path_of_bindings,
            )
            .expect("could not export runtime command bindings");

        let bindings =
            fs::read_to_string(path_of_bindings).expect("could not read runtime command bindings");

        for command_accessor in [
            "createProject:",
            "getProject:",
            "listProjects:",
            "updateProject:",
            "deleteProject:",
            "createPrototypeInProject:",
            "getPrototypeInProject:",
            "listPrototypesInProject:",
            "updatePrototypeInProject:",
            "deletePrototypeInProject:",
            "createVariantInPrototype:",
            "getConfigurationOfPrototype:",
            "listVariantsInPrototype:",
            "deleteVariantInPrototype:",
            "getRequirementsForVariantCreation:",
            "updateActivationOfVariants:",
            "updateAnnotationsOfVariant:",
            "listLudiiAgentsForVariant:",
            "inspectLudiiAgentsForVariant:",
            "createSimulation:",
            "updateAnnotationsOfSimulation:",
            "deleteSimulation:",
            "getSimulation:",
            "listSimulationsOfVariant:",
            "listQueuedSimulations:",
            "getSimulationQueueStatus:",
            "listTrialsOfSimulation:",
            "getSimulationSummary:",
            "pauseSimulation:",
            "resumeSimulation:",
            "cancelSimulation:",
        ] {
            assert!(
                bindings.contains(command_accessor),
                "runtime command builder is missing {command_accessor}"
            );
        }
    }
}
