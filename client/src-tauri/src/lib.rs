pub mod features;
pub mod infrastructure;
mod ludii;
pub mod shared;

use std::{fs, path::PathBuf, sync::Arc};

use features::{
    projects::{
        application::ports::RepositoryOfProject,
        domain::{NAMES_OF_PROJECT, RULES_OF_PROJECT},
        infrastructure::SqliteRepositoryOfProject,
        interface::{
            COMMAND_ERROR_CODES_OF_PROJECT, CommandStateOfProject, FIELD_OF_PROJECT,
            projects_create, projects_delete, projects_get, projects_list, projects_update,
        },
    },
    prototypes::{
        application::ports::RepositoryOfPrototype,
        domain::{NAMES_OF_PROTOTYPE, RULES_OF_PROTOTYPE},
        infrastructure::SqliteRepositoryOfPrototype,
        interface::{
            COMMAND_ERROR_CODES_OF_PROTOTYPE, CommandStateOfPrototype, FIELD_OF_PROTOTYPE,
            prototypes_create, prototypes_delete, prototypes_get, prototypes_list,
            prototypes_update,
        },
    },
};
use infrastructure::persistence::sqlite::connect_database;
use shared::domain::entity_key::ENTITY_KEY;
use specta_typescript::{Layout, Typescript};
use tauri::Manager;
use tauri_specta::{Builder, ErrorHandlingMode, collect_commands};

fn specta_builder() -> Builder<tauri::Wry> {
    Builder::<tauri::Wry>::new()
        .commands(collect_commands![
            projects_create,
            projects_get,
            projects_list,
            projects_update,
            projects_delete,
            prototypes_create,
            prototypes_get,
            prototypes_list,
            prototypes_update,
            prototypes_delete,
        ])
        .constant("NAMES_OF_PROJECT", NAMES_OF_PROJECT)
        .constant("RULES_OF_PROJECT", RULES_OF_PROJECT)
        .constant("NAMES_OF_PROTOTYPE", NAMES_OF_PROTOTYPE)
        .constant("RULES_OF_PROTOTYPE", RULES_OF_PROTOTYPE)
        .constant("ENTITY_KEY", ENTITY_KEY)
        .constant("FIELD_OF_PROJECT", FIELD_OF_PROJECT)
        .constant("FIELD_OF_PROTOTYPE", FIELD_OF_PROTOTYPE)
        .constant(
            "COMMAND_ERROR_CODES_OF_PROJECT",
            COMMAND_ERROR_CODES_OF_PROJECT,
        )
        .constant(
            "COMMAND_ERROR_CODES_OF_PROTOTYPE",
            COMMAND_ERROR_CODES_OF_PROTOTYPE,
        )
        .error_handling(ErrorHandlingMode::Result)
}

pub fn export_typescript_bindings() {
    let generated_directory =
        PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../src/shared/api/generated");
    fs::create_dir_all(&generated_directory)
        .expect("could not create TypeScript binding directory");

    let builder = specta_builder();
    builder
        .export(
            Typescript::default().layout(Layout::Files),
            &generated_directory,
        )
        .expect("could not export modular Tauri commands and contract types");
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let command_builder = specta_builder();

    let app_builder = tauri::Builder::default().plugin(tauri_plugin_shell::init());

    // Developer invoke support is not included in release builds.
    #[cfg(debug_assertions)]
    let app_builder = app_builder.plugin(tauri_plugin_dev_invoke::init());

    let app = app_builder
        .setup(|app| {
            let app_data_dir = app.path().app_data_dir()?;
            let database_path = app_data_dir.join("volvelle.sqlite3");

            let database_connection_pool =
                tauri::async_runtime::block_on(connect_database(&database_path))?;

            let repository_of_project: Arc<dyn RepositoryOfProject> = Arc::new(
                SqliteRepositoryOfProject::from_pool(database_connection_pool.clone()),
            );
            let repository_of_prototype: Arc<dyn RepositoryOfPrototype> = Arc::new(
                SqliteRepositoryOfPrototype::from_pool(database_connection_pool),
            );

            app.manage(CommandStateOfProject::new(Arc::clone(
                &repository_of_project,
            )));
            app.manage(CommandStateOfPrototype::new(
                repository_of_project,
                repository_of_prototype,
            ));

            let ludii_runtime = ludii::LudiiRuntime::start(app.handle());

            if let Some(reason) = ludii_runtime.unavailable_reason() {
                eprintln!("Ludii adapter is unavailable: {reason}");
            }

            app.manage(ludii_runtime);
            Ok(())
        })
        .invoke_handler(command_builder.invoke_handler())
        .build(tauri::generate_context!())
        .expect("failed to build Tauri application");

    app.run(|app_handle, event| {
        if let tauri::RunEvent::Exit = event
            && let Some(ludii_runtime) = app_handle.try_state::<ludii::LudiiRuntime>()
        {
            ludii_runtime.shutdown();
        }
    });
}

#[cfg(test)]
mod binding_tests {
    use super::specta_builder;
    use specta_typescript::{Layout, Typescript};
    use std::fs;

    #[test]
    fn exports_modular_commands_contracts_and_constant_objects() {
        let temporary_directory = tempfile::tempdir().expect("temporary directory");
        specta_builder()
            .export(
                Typescript::default().layout(Layout::Files),
                temporary_directory.path(),
            )
            .expect("Specta should export modular bindings");

        let generated = fs::read_to_string(temporary_directory.path().join("index.ts"))
            .expect("generated entry point should exist");
        for command in [
            "projectsCreate",
            "projectsGet",
            "projectsList",
            "projectsUpdate",
            "projectsDelete",
            "prototypesCreate",
            "prototypesGet",
            "prototypesList",
            "prototypesUpdate",
            "prototypesDelete",
        ] {
            assert!(generated.contains(command), "missing command {command}");
        }
        for constant in [
            "ENTITY_KEY",
            "NAMES_OF_PROJECT",
            "RULES_OF_PROJECT",
            "NAMES_OF_PROTOTYPE",
            "RULES_OF_PROTOTYPE",
            "COMMAND_ERROR_CODES_OF_PROJECT",
            "COMMAND_ERROR_CODES_OF_PROTOTYPE",
        ] {
            assert!(
                generated.contains(constant),
                "missing exported constant {constant}"
            );
        }

        let prototype_dto = fs::read_to_string(
            temporary_directory
                .path()
                .join("client_lib/features/prototypes/interface/dto.ts"),
        )
        .expect("prototype DTO module should exist");
        let update_request_start = prototype_dto
            .find("export type UpdateRequestOfPrototype")
            .expect("prototype update request should be exported");
        let update_request = &prototype_dto[update_request_start..];
        let update_request_end = update_request
            .find("};")
            .expect("prototype update request should be an object");
        assert!(
            !update_request[..update_request_end].contains("ludeme"),
            "prototype update request must not export Ludeme"
        );
        assert!(prototype_dto.contains("ludeme"));
    }
}
