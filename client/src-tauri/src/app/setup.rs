use std::{
    fs,
    path::{Path, PathBuf},
    sync::Mutex,
    time::Duration,
};

use specta_typescript::{Layout, Typescript};
use sqlx::SqlitePool;
use tauri::{Emitter, Manager};
use tauri_plugin_store::StoreBuilder;
use tauri_specta::{Builder, ErrorHandlingMode, collect_commands};

use crate::features::simulations::coordinator::CoordinatorOfSimulations;
use crate::{
    features::{
        machine::{
            self,
            model::{
                maximum_jvm_heap_capacity_mebibytes, resolve_maximum_jvm_heap_mebibytes,
                resolve_trial_slot_capacity,
            },
            persistence::{load_maximum_jvm_heap_mebibytes, load_trial_slot_preference},
        },
        projects, prototypes, simulations, variants,
    },
    infrastructure::{
        database::{DIRECTORY_NAME_OF_DATABASE, connect_database},
        database_changes::PublisherOfDatabaseChanges,
        jvm_memory::ConfigurationOfLudiiJvm,
        logging::initialize_logging,
        machine_resources::{
            CapabilitiesOfMachine, EVENT_OF_MACHINE_RESOURCE_USAGE,
            INTERVAL_OF_MACHINE_RESOURCE_SAMPLING_IN_SECONDS,
        },
    },
    integrations::ludii::RuntimeOfLudii,
};

type BuilderOfSpecta = Builder<tauri::Wry>;

const FILE_NAME_OF_APPLICATION_PREFERENCES: &str = "preferences.json";

#[cfg(desktop)]
static NEXT_ID_OF_ADDITIONAL_WINDOW: std::sync::atomic::AtomicUsize =
    std::sync::atomic::AtomicUsize::new(1);

#[cfg(desktop)]
fn open_additional_window(application: &tauri::AppHandle) {
    let Some(mut configuration) = application.config().app.windows.first().cloned() else {
        tracing::error!("Could not open another Volvelle window: no window configuration exists");
        return;
    };

    configuration.label = format!(
        "volvelle{}",
        NEXT_ID_OF_ADDITIONAL_WINDOW.fetch_add(1, std::sync::atomic::Ordering::Relaxed)
    );
    let application = application.clone();

    // Window creation runs on another thread because WebView2 can deadlock when a
    // window is built directly inside the single-instance event callback.
    std::thread::spawn(move || {
        if let Err(error) =
            tauri::webview::WebviewWindowBuilder::from_config(&application, &configuration)
                .and_then(|builder| builder.build())
        {
            tracing::error!(%error, "Could not open an additional Volvelle window");
        }
    });
}

macro_rules! define_command_builders {
    (
        $(
            $builder_name:ident => [$($command:path),+ $(,)?]
        ),+ $(,)?
    ) => {
        $(
            fn $builder_name() -> BuilderOfSpecta {
                Builder::<tauri::Wry>::new().commands(collect_commands![$($command),+])
            }
        )+

        fn commands_builder() -> BuilderOfSpecta {
            // Keep one source of truth for each feature's command list. Tauri Specta's
            // Builder::commands replaces its collection, so the runtime builder must
            // collect the flattened feature lists in one call.
            Builder::<tauri::Wry>::new()
                .commands(collect_commands![$($($command),+),+])
                .error_handling(ErrorHandlingMode::Result)
        }
    };
}

define_command_builders! {
    builder_with_project_commands => [
        projects::commands::create_project,
        projects::commands::get_project,
        projects::commands::list_projects,
        projects::commands::update_project,
        projects::commands::delete_project,
    ],
    builder_with_prototype_commands => [
        prototypes::commands::create_prototype_in_project,
        prototypes::commands::get_prototype_in_project,
        prototypes::commands::list_prototypes_in_project,
        prototypes::commands::update_prototype_in_project,
        prototypes::commands::delete_prototype_in_project,
    ],
    builder_with_variant_commands => [
        variants::commands::create_variant_in_prototype,
        variants::commands::get_configuration_of_prototype,
        variants::commands::get_variant_in_prototype,
        variants::commands::list_variants_in_prototype,
        variants::commands::delete_variant_in_prototype,
        variants::commands::get_requirements_for_variant_creation,
        variants::commands::update_activation_of_variants,
        variants::commands::update_annotations_of_variant,
    ],
    builder_with_simulation_commands => [
        simulations::commands::list_ludii_agents_for_variant,
        simulations::commands::create_simulation,
        simulations::commands::update_annotations_of_simulation,
        simulations::commands::delete_simulation,
        simulations::commands::get_simulation,
        simulations::commands::list_simulations_of_variant,
        simulations::commands::list_queued_simulations,
        simulations::commands::get_simulation_queue_status,
        simulations::commands::list_trials_of_simulation,
        simulations::commands::get_trial_result,
        simulations::commands::get_simulation_progress,
        simulations::commands::get_simulation_summary,
        simulations::commands::pause_simulation,
        simulations::commands::resume_simulation,
        simulations::commands::cancel_simulation,
    ],
    builder_with_machine_commands => [
        machine::commands::get_machine_settings,
        machine::commands::update_trial_slot_preference,
        machine::commands::update_maximum_jvm_heap,
    ],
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
        builder_with_project_commands().error_handling(ErrorHandlingMode::Result),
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
        builder_with_prototype_commands().error_handling(ErrorHandlingMode::Result),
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
        builder_with_variant_commands().error_handling(ErrorHandlingMode::Result),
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
        builder_with_simulation_commands().error_handling(ErrorHandlingMode::Result),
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

    // Keep one backend process as the owner of SQLite, the scheduler, and the Ludii worker.
    // A repeated launch opens another native window in this process instead of focusing `main`.
    let builder_of_application = tauri::Builder::default();
    #[cfg(desktop)]
    let builder_of_application = builder_of_application.plugin(tauri_plugin_single_instance::init(
        |application, _arguments, _working_directory| open_additional_window(application),
    ));
    let builder_of_application = builder_of_application
        .plugin(tauri_plugin_shell::init())
        .plugin(tauri_plugin_store::Builder::default().build());

    // Dev Invoke is intentionally restricted to debug builds.
    #[cfg(debug_assertions)]
    let builder_of_application = builder_of_application.plugin(tauri_plugin_dev_invoke::init());

    let application = builder_of_application
        .setup(|application| {
            let directory_of_application_data = application
                .path()
                .app_data_dir()?
                .join(DIRECTORY_NAME_OF_DATABASE);
            fs::create_dir_all(&directory_of_application_data)?;
            let path_of_database = directory_of_application_data.join("volvelle.sqlite3");
            let store_of_application_preferences =
                StoreBuilder::new(application, FILE_NAME_OF_APPLICATION_PREFERENCES)
                    .disable_auto_save()
                    .build()?;

            let (capabilities_of_machine, monitor_of_machine_resources) =
                CapabilitiesOfMachine::detect();
            let maximum_capacity_by_cpu = capabilities_of_machine.available_parallelism;
            let trial_slot_preference =
                load_trial_slot_preference(&store_of_application_preferences);
            let maximum_heap_preference_mebibytes =
                load_maximum_jvm_heap_mebibytes(&store_of_application_preferences);
            let maximum_heap_capacity_mebibytes =
                maximum_jvm_heap_capacity_mebibytes(capabilities_of_machine.total_memory_bytes);
            let maximum_heap_mebibytes_for_next_launch = resolve_maximum_jvm_heap_mebibytes(
                maximum_heap_preference_mebibytes,
                capabilities_of_machine.total_memory_bytes,
            );
            match (
                capabilities_of_machine.total_memory_bytes,
                maximum_heap_capacity_mebibytes,
            ) {
                (Some(_), Some(maximum_capacity))
                    if maximum_heap_preference_mebibytes > maximum_capacity =>
                {
                    tracing::warn!(
                        saved_heap_mebibytes = maximum_heap_preference_mebibytes,
                        applied_heap_mebibytes = maximum_heap_mebibytes_for_next_launch,
                        maximum_heap_capacity_mebibytes = maximum_capacity,
                        "Saved JVM heap preference exceeds the detected capacity and was clamped"
                    );
                }
                (Some(_), None) => {
                    tracing::warn!(
                        saved_heap_mebibytes = maximum_heap_preference_mebibytes,
                        applied_heap_mebibytes = maximum_heap_mebibytes_for_next_launch,
                        "Insufficient detected memory for the minimum JVM heap and reserve; using the minimum heap"
                    );
                }
                (None, _)
                    if maximum_heap_preference_mebibytes != maximum_heap_mebibytes_for_next_launch =>
                {
                    tracing::warn!(
                        saved_heap_mebibytes = maximum_heap_preference_mebibytes,
                        applied_heap_mebibytes = maximum_heap_mebibytes_for_next_launch,
                        "System memory could not be detected; using the default JVM heap"
                    );
                }
                _ => {}
            }
            let configuration_of_ludii_jvm =
                ConfigurationOfLudiiJvm::new(maximum_heap_mebibytes_for_next_launch);
            let execution_slot_capacity =
                resolve_trial_slot_capacity(trial_slot_preference, maximum_capacity_by_cpu);
            tracing::info!(
                available_parallelism = capabilities_of_machine.available_parallelism,
                physical_core_count = ?capabilities_of_machine.physical_core_count,
                logical_processor_count = capabilities_of_machine.logical_processor_count,
                trial_slot_preference = ?trial_slot_preference,
                maximum_heap_preference_mebibytes,
                maximum_heap_capacity_mebibytes = ?maximum_heap_capacity_mebibytes,
                maximum_heap_mebibytes_for_next_launch,
                execution_slot_capacity,
                maximum_capacity_by_cpu,
                "Configured trial concurrency and the Ludii JVM heap from machine settings"
            );
            application.manage(capabilities_of_machine);
            application.manage(store_of_application_preferences);
            // Serialize the Store write/save pair without retaining a second preference value.
            application.manage(Mutex::new(()));

            let database = tauri::async_runtime::block_on(connect_database(&path_of_database))?;
            let publisher_of_database_changes =
                PublisherOfDatabaseChanges::new(application.handle().clone());
            application.manage(database.clone());

            // One lazy runtime serves prototype inspection, compilation, agent discovery,
            // and trial execution. Merely launching the desktop application does not start Java.
            let ludii_runtime =
                RuntimeOfLudii::new(application.handle(), configuration_of_ludii_jvm);
            application.manage(ludii_runtime.clone());

            // Prime sysinfo's CPU counters before the first published measurement.
            monitor_of_machine_resources.sample();

            let coordinator = CoordinatorOfSimulations::new(
                ludii_runtime,
                database.clone(),
                publisher_of_database_changes.clone(),
                execution_slot_capacity,
            );
            tauri::async_runtime::block_on(coordinator.recover_interrupted())?;
            application.manage(coordinator.clone());

            let handle_of_application = application.handle().clone();
            tauri::async_runtime::spawn(async move {
                let mut interval = tokio::time::interval(Duration::from_secs(
                    INTERVAL_OF_MACHINE_RESOURCE_SAMPLING_IN_SECONDS,
                ));
                // The first interval tick is immediate; consume it so the first
                // event is emitted only after a complete sampling window.
                interval.tick().await;

                loop {
                    interval.tick().await;
                    let usage = monitor_of_machine_resources.sample();
                    if let Err(error) =
                        handle_of_application.emit(EVENT_OF_MACHINE_RESOURCE_USAGE, usage)
                    {
                        tracing::debug!(%error, "Could not publish machine resource usage");
                    }
                }
            });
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
            if let Some(ludii_runtime) = application_handle.try_state::<RuntimeOfLudii>() {
                ludii_runtime.shutdown_and_wait();
            }
            if let Some(state) = application_handle.try_state::<SqlitePool>() {
                tauri::async_runtime::block_on(async {
                    state.inner().close().await;
                });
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
            "getVariantInPrototype:",
            "listVariantsInPrototype:",
            "deleteVariantInPrototype:",
            "getRequirementsForVariantCreation:",
            "updateActivationOfVariants:",
            "updateAnnotationsOfVariant:",
            "listLudiiAgentsForVariant:",
            "createSimulation:",
            "updateAnnotationsOfSimulation:",
            "deleteSimulation:",
            "getSimulation:",
            "listSimulationsOfVariant:",
            "listQueuedSimulations:",
            "getSimulationQueueStatus:",
            "listTrialsOfSimulation:",
            "getTrialResult:",
            "getSimulationSummary:",
            "pauseSimulation:",
            "resumeSimulation:",
            "cancelSimulation:",
            "getMachineSettings:",
            "updateTrialSlotPreference:",
        ] {
            assert!(
                bindings.contains(command_accessor),
                "runtime command builder is missing {command_accessor}"
            );
        }
    }
}
