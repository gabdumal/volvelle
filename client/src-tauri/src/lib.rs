pub mod features;
pub mod infrastructure;
mod ludii;
pub mod shared;

use std::{fs, path::PathBuf, sync::Arc};

use features::projects::{
    DEFINITIONS_OF_PROJECT,
    application::ports::ProjectRepository,
    infrastructure::SqliteProjectRepository,
    interface::{
        ProjectCommandState, projects_create, projects_delete, projects_get, projects_list,
        projects_update,
    },
};
use infrastructure::persistence::sqlite::connect_database;
use shared::registry::typescript_exporter::write_typescript_definitions;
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

/// Exports the frontend IPC bindings and the cross-layer entity registry.
/// Also called by the `export_bindings` Cargo binary before TypeScript compilation.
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

    let path_of_project_definitions = PathBuf::from(env!("CARGO_MANIFEST_DIR"))
        .join("../src/features/projects/lib/definitions-of-domain.ts");
    write_typescript_definitions(
        &path_of_project_definitions,
        "definitionsOfProjectDomain",
        &DEFINITIONS_OF_PROJECT,
    )
    .expect("could not export Project entity registry definitions");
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
            let projects_repository = SqliteProjectRepository::from_pool(pool);

            let project_repository: Arc<dyn ProjectRepository> = Arc::new(projects_repository);
            app.manage(ProjectCommandState::new(project_repository));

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

    use super::specta_builder;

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

        assert!(bindings.contains("NAME_OF_PROJECT_ALREADY_EXISTS"));
        assert!(bindings.contains("PROJECT_NOT_FOUND"));
    }
}
