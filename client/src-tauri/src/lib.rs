pub mod features;
mod ludii;
pub mod shared;

use std::{
    fs,
    path::{Path, PathBuf},
    sync::Arc,
};

use features::projects::{
    application::ports::ProjectRepository,
    domain::DEFINITIONS_OF_PROJECT,
    infrastructure::SqliteProjectRepository,
    interface::{
        ProjectCommandState, projects_create, projects_delete, projects_get, projects_list,
        projects_update,
    },
};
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

/// Exports the frontend IPC bindings. Also called by the
/// `export_bindings` Cargo binary before TypeScript compilation.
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

    let path_of_project_domain_definitions = PathBuf::from(env!("CARGO_MANIFEST_DIR"))
        .join("../src/features/projects/lib/definitions-of-domain.ts");
    write_definitions_of_project_domain(&path_of_project_domain_definitions)
        .expect("could not export Project domain definitions");
}

fn write_definitions_of_project_domain(output_path: &Path) -> std::io::Result<()> {
    if let Some(parent) = output_path.parent() {
        fs::create_dir_all(parent)?;
    }

    let definitions = DEFINITIONS_OF_PROJECT;
    let entity_name_in_singular = serde_json::to_string(definitions.entity.name.singular)
        .expect("entity singular name should serialize");
    let entity_name_in_plural = serde_json::to_string(definitions.entity.name.plural)
        .expect("entity plural name should serialize");
    let table_name = serde_json::to_string(definitions.table_name.as_str())
        .expect("table name should serialize");
    let route_name = serde_json::to_string(definitions.route_name.as_str())
        .expect("route name should serialize");
    let name_field_name = serde_json::to_string(definitions.entity.fields.name.field_name)
        .expect("Project name field key should serialize");
    let description_field_name =
        serde_json::to_string(definitions.entity.fields.description.field_name)
            .expect("Project description field key should serialize");

    let typescript = format!(
        r#"// This file is generated from the Rust Project domain definitions.
// Do not edit manually; run `pnpm tauri:bindings` to regenerate it.

import type {{ DefinitionsOfDomain }} from "@/lib/definitions-of-domain";

const definitionsOfProjectDomain = {{
  entity: {{
    fields: {{
      description: {{
        name: {description_field_name},
        maxGraphemes: {max_description_graphemes},
      }},
      name: {{
        name: {name_field_name},
        maxGraphemes: {max_name_graphemes},
        minGraphemes: {min_name_graphemes},
      }},
    }},
    name: {{
      plural: {entity_name_in_plural},
      singular: {entity_name_in_singular},
    }},
  }},
  routeName: {route_name},
  tableName: {table_name},
}} as const satisfies DefinitionsOfDomain;

export {{ definitionsOfProjectDomain }};
"#,
        entity_name_in_plural = entity_name_in_plural,
        entity_name_in_singular = entity_name_in_singular,
        description_field_name = description_field_name,
        max_description_graphemes = definitions.entity.fields.description.max_graphemes,
        name_field_name = name_field_name,
        max_name_graphemes = definitions.entity.fields.name.max_graphemes,
        min_name_graphemes = definitions.entity.fields.name.min_graphemes,
        route_name = route_name,
        table_name = table_name,
    );

    fs::write(output_path, typescript)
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

            let projects_repository =
                tauri::async_runtime::block_on(SqliteProjectRepository::connect(&database_path))?;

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

    use super::{DEFINITIONS_OF_PROJECT, specta_builder, write_definitions_of_project_domain};

    #[test]
    fn exports_definitions_of_project_domain_from_rust_constants() {
        let directory = tempfile::tempdir().expect("temporary directory");
        let output = directory.path().join("definitions-of-domain.ts");

        write_definitions_of_project_domain(&output)
            .expect("Project domain definitions should be exported");

        let definitions = fs::read_to_string(output).expect("definitions should be written");

        assert!(definitions.contains("const definitionsOfProjectDomain = {"));
        assert!(definitions.contains(&format!(
            "entityNameInSingular: \"{}\"",
            DEFINITIONS_OF_PROJECT.entity.name.singular
        )));
        assert!(definitions.contains(&format!(
            "entityNameInPlural: \"{}\"",
            DEFINITIONS_OF_PROJECT.entity.name.plural
        )));
        assert!(definitions.contains(&format!(
            "tableName: \"{}\"",
            DEFINITIONS_OF_PROJECT.table_name.as_str()
        )));
        assert!(definitions.contains(&format!(
            "routeName: \"{}\"",
            DEFINITIONS_OF_PROJECT.route_name.as_str()
        )));
        assert!(definitions.contains(&format!(
            "maxGraphemes: {}",
            DEFINITIONS_OF_PROJECT.entity.fields.name.max_graphemes
        )));
        assert!(definitions.contains(&format!(
            "maxGraphemes: {}",
            DEFINITIONS_OF_PROJECT.entity.fields.description.max_graphemes
        )));
        assert!(definitions.contains(&format!(
            "fieldName: \"{}\"",
            DEFINITIONS_OF_PROJECT.entity.fields.name.field_name
        )));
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

        assert!(bindings.contains("PROJECT_NAME_ALREADY_EXISTS"));
        assert!(bindings.contains("PROJECT_NOT_FOUND"));
    }
}
