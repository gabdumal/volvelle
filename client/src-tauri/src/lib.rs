pub mod features;
pub mod infrastructure;
mod ludii;
pub mod shared;

use std::{
    fs,
    path::{Path, PathBuf},
    sync::Arc,
};

use features::{
    projects::{
        application::ports::RepositoryOfProject,
        domain::{NAMES_OF_PROJECT, RULES_OF_PROJECT},
        infrastructure::SqliteRepositoryOfProject,
        interface::{
            CommandStateOfProject, projects_create, projects_delete, projects_get, projects_list,
            projects_update,
        },
    },
    prototypes::domain::{NAMES_OF_PROTOTYPE, RULES_OF_PROTOTYPE},
};
use infrastructure::persistence::sqlite::connect_database;
use shared::code_generation::typescript_constant_exporter::write_typescript_constant;
use specta_typescript::Typescript;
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
            ludii::ludii_ping,
        ])
        .error_handling(ErrorHandlingMode::Result)
}

/// Generates frontend IPC bindings and Project domain constants.
pub fn export_typescript_bindings() {
    let output_path = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../src/shared/api/tauri.ts");

    fs::create_dir_all(
        output_path
            .parent()
            .expect("binding output path should have a parent"),
    )
    .expect("could not create TypeScript binding directory");

    specta_builder()
        .export(Typescript::default(), &output_path)
        .expect("could not export Tauri TypeScript bindings");

    let project_domain_path =
        PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../src/features/projects/domain");

    export_project_domain_constants(&project_domain_path)
        .expect("could not export Project domain constants");

    let prototype_domain_path =
        PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../src/features/prototypes/domain");

    export_prototype_domain_constants(&prototype_domain_path)
        .expect("could not export Prototype domain constants");
}

fn export_project_domain_constants(output_directory: &Path) -> std::io::Result<()> {
    write_typescript_constant(
        &output_directory.join("names-of-project.ts"),
        "namesOfProject",
        &NAMES_OF_PROJECT,
    )?;
    write_typescript_constant(
        &output_directory.join("rules-of-project.ts"),
        "rulesOfProject",
        &RULES_OF_PROJECT,
    )
}

fn export_prototype_domain_constants(output_directory: &Path) -> std::io::Result<()> {
    write_typescript_constant(
        &output_directory.join("names-of-prototype.ts"),
        "namesOfPrototype",
        &NAMES_OF_PROTOTYPE,
    )?;
    write_typescript_constant(
        &output_directory.join("rules-of-prototype.ts"),
        "rulesOfPrototype",
        &RULES_OF_PROTOTYPE,
    )
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    #[cfg(debug_assertions)]
    export_typescript_bindings();

    let command_builder = specta_builder();

    let app = tauri::Builder::default()
        .plugin(tauri_plugin_dev_invoke::init())
        .plugin(tauri_plugin_shell::init())
        .plugin(tauri_plugin_opener::init())
        .setup(|app| {
            let app_data_dir = app.path().app_data_dir()?;
            let database_path = app_data_dir.join("volvelle.sqlite3");

            let pool = tauri::async_runtime::block_on(connect_database(&database_path))?;
            let sqlite_repository_of_project = SqliteRepositoryOfProject::from_pool(pool);

            let repository_of_project: Arc<dyn RepositoryOfProject> =
                Arc::new(sqlite_repository_of_project);
            app.manage(CommandStateOfProject::new(repository_of_project));

            let runtime = ludii::LudiiRuntime::start(app.handle());

            if let Some(reason) = runtime.unavailable_reason() {
                // Keep the desktop app usable so the UI can explain the
                // missing/incompatible Java runtime to the user.
                eprintln!("Ludii adapter is unavailable: {reason}");
            }

            app.manage(runtime);
            Ok(())
        })
        .invoke_handler(command_builder.invoke_handler())
        .build(tauri::generate_context!())
        .expect("failed to build Tauri application");

    app.run(|app_handle, event| {
        if let tauri::RunEvent::Exit = event
            && let Some(runtime) = app_handle.try_state::<ludii::LudiiRuntime>()
        {
            runtime.shutdown();
        }
    });
}

#[cfg(test)]
mod binding_tests {
    use std::fs;

    use specta_typescript::Typescript;

    use super::{export_project_domain_constants, export_prototype_domain_constants, specta_builder};

    #[test]
    fn exports_project_domain_constants_to_typescript() {
        let directory = tempfile::tempdir().expect("temporary directory");
        let names_output = directory.path().join("names-of-project.ts");
        let rules_output = directory.path().join("rules-of-project.ts");

        export_project_domain_constants(directory.path())
            .expect("Project domain constants should be exportable");

        assert_eq!(
            fs::read_to_string(names_output).expect("names export should be readable"),
            include_str!("../../src/features/projects/domain/names-of-project.ts")
        );
        assert_eq!(
            fs::read_to_string(rules_output).expect("rules export should be readable"),
            include_str!("../../src/features/projects/domain/rules-of-project.ts")
        );
    }

    #[test]
    fn exports_prototype_domain_constants_to_typescript() {
        let directory = tempfile::tempdir().expect("temporary directory");
        let names_output = directory.path().join("names-of-prototype.ts");
        let rules_output = directory.path().join("rules-of-prototype.ts");

        export_prototype_domain_constants(directory.path())
            .expect("Prototype domain constants should be exportable");

        assert_eq!(
            fs::read_to_string(names_output).expect("names export should be readable"),
            include_str!("../../src/features/prototypes/domain/names-of-prototype.ts")
        );
        assert_eq!(
            fs::read_to_string(rules_output).expect("rules export should be readable"),
            include_str!("../../src/features/prototypes/domain/rules-of-prototype.ts")
        );
    }

    #[test]
    fn exports_project_and_ludii_command_bindings() {
        let directory = tempfile::tempdir().expect("temporary directory");
        let output = directory.path().join("tauri.ts");

        specta_builder()
            .export(Typescript::default(), &output)
            .expect("Specta should export the command bindings");

        let bindings = fs::read_to_string(output).expect("bindings should be written");

        for command in [
            "projectsCreate",
            "projectsGet",
            "projectsList",
            "projectsUpdate",
            "projectsDelete",
            "ludiiPing",
        ] {
            assert!(
                bindings.contains(command),
                "generated TypeScript should contain {command}"
            );
        }

        for exported_type in [
            "CreateRequestOfProject",
            "UpdateRequestOfProject",
            "DtoOfProject",
            "FieldOfProject",
            "CommandErrorOfProject",
            "CommandErrorCodeOfProject",
        ] {
            assert!(
                bindings.contains(exported_type),
                "generated TypeScript should contain {exported_type}"
            );
        }

        assert!(bindings.contains("NAME_OF_PROJECT_ALREADY_EXISTS"));
        assert!(bindings.contains("PROJECT_NOT_FOUND"));
    }
}
