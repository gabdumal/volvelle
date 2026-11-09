mod ludii;

use tauri::Manager;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let app = tauri::Builder::default()
        .plugin(tauri_plugin_dev_invoke::init())
        .plugin(tauri_plugin_shell::init())
        .plugin(tauri_plugin_opener::init())
        .setup(|app| {
            let ludii = ludii::LudiiState::start(app.handle())?;
            app.manage(ludii);
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![ludii::ludii_ping])
        .build(tauri::generate_context!())
        .expect("failed to build Tauri application");

    app.run(|app_handle, event| {
        if let tauri::RunEvent::Exit = event {
            if let Some(ludii) = app_handle.try_state::<ludii::LudiiState>() {
                ludii.shutdown();
            }
        }
    });
}
