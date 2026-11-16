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
    prototypes::{
        application::ports::RepositoryOfPrototype,
        domain::{NAMES_OF_PROTOTYPE, RULES_OF_PROTOTYPE},
        infrastructure::SqliteRepositoryOfPrototype,
        interface::{
            CommandStateOfPrototype, prototypes_create, prototypes_delete, prototypes_get,
            prototypes_list, prototypes_update,
        },
    },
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
            prototypes_create,
            prototypes_get,
            prototypes_list,
            prototypes_update,
            prototypes_delete,
            ludii::ludii_ping,
        ])
        .error_handling(ErrorHandlingMode::Result)
}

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
        .expect("could not export prototype domain constants");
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
    use std::fs;

    use specta_typescript::Typescript;

    use super::{
        export_project_domain_constants, export_prototype_domain_constants, specta_builder,
    };

    #[test]
    fn exports_project_domain_constants_to_typescript() {
        let temporary_directory = tempfile::tempdir().expect("temporary directory");
        let names_output_path = temporary_directory.path().join("names-of-project.ts");
        let rules_output_path = temporary_directory.path().join("rules-of-project.ts");

        export_project_domain_constants(temporary_directory.path())
            .expect("Project domain constants should be exportable");

        assert_eq!(
            fs::read_to_string(names_output_path).expect("names export should be readable"),
            include_str!("../../src/features/projects/domain/names-of-project.ts")
        );
        assert_eq!(
            fs::read_to_string(rules_output_path).expect("rules export should be readable"),
            include_str!("../../src/features/projects/domain/rules-of-project.ts")
        );
    }

    #[test]
    fn exports_prototype_domain_constants_to_typescript() {
        let temporary_directory = tempfile::tempdir().expect("temporary directory");
        let names_output_path = temporary_directory.path().join("names-of-prototype.ts");
        let rules_output_path = temporary_directory.path().join("rules-of-prototype.ts");

        export_prototype_domain_constants(temporary_directory.path())
            .expect("Prototype domain constants should be exportable");

        assert_eq!(
            fs::read_to_string(names_output_path).expect("names export should be readable"),
            include_str!("../../src/features/prototypes/domain/names-of-prototype.ts")
        );
        assert_eq!(
            fs::read_to_string(rules_output_path).expect("rules export should be readable"),
            include_str!("../../src/features/prototypes/domain/rules-of-prototype.ts")
        );
    }

    #[test]
    fn exports_project_prototype_and_ludii_command_bindings() {
        let temporary_directory = tempfile::tempdir().expect("temporary directory");
        let bindings_output_path = temporary_directory.path().join("tauri.ts");

        specta_builder()
            .export(Typescript::default(), &bindings_output_path)
            .expect("Specta should export the command bindings");

        let generated_bindings =
            fs::read_to_string(bindings_output_path).expect("bindings should be written");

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
            "ludiiPing",
        ] {
            assert!(
                generated_bindings.contains(command),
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
            "CreateRequestOfPrototype",
            "UpdateRequestOfPrototype",
            "DtoOfPrototype",
            "DtoOfPrototypeSummary",
            "FieldOfPrototype",
            "CommandErrorOfPrototype",
            "CommandErrorCodeOfPrototype",
        ] {
            assert!(
                generated_bindings.contains(exported_type),
                "generated TypeScript should contain {exported_type}"
            );
        }

        assert!(generated_bindings.contains("NAME_OF_PROJECT_ALREADY_EXISTS"));
        assert!(generated_bindings.contains("PROJECT_NOT_FOUND"));
        assert!(generated_bindings.contains("PROTOTYPE_NOT_FOUND"));
        assert!(generated_bindings.contains("INVALID_ID_OF_PROJECT"));
        assert!(generated_bindings.contains("INVALID_ID_OF_PROTOTYPE"));
        assert!(generated_bindings.contains("NAME_OF_PROTOTYPE_ALREADY_EXISTS"));
        assert!(generated_bindings.contains("idOfProject"));
    }
}
