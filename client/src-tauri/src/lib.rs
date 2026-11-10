pub mod features;
mod ludii;
pub mod shared;

use crate::features::projects::infrastructure::SqliteProjectRepository;
use tauri::Manager;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let app = tauri::Builder::default()
        .plugin(tauri_plugin_dev_invoke::init())
        .plugin(tauri_plugin_shell::init())
        .plugin(tauri_plugin_opener::init())
        .setup(|app| {
            let app_data_dir = app.path().app_data_dir()?;
            let database_path = app_data_dir.join("volvelle.sqlite3");

            let projects_repository =
                tauri::async_runtime::block_on(SqliteProjectRepository::connect(&database_path))?;

            app.manage(projects_repository);

            let runtime = ludii::LudiiRuntime::start(app.handle());

            if let Some(reason) = runtime.unavailable_reason() {
                // Keep the desktop app usable so the UI can explain the
                // missing/incompatible Java runtime to the user.
                eprintln!("Ludii adapter is unavailable: {reason}");
            }

            app.manage(runtime);
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![ludii::ludii_ping])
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
