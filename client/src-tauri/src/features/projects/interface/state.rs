//! Tauri-managed state required by Project command handlers.

use std::sync::Arc;

use crate::features::projects::application::ports::ProjectRepository;

/// Application repository exposed to Project IPC commands.
///
/// The concrete SQLite implementation is hidden behind the application
/// repository port.
pub struct ProjectCommandState {
    pub(super) repository: Arc<dyn ProjectRepository>,
}

impl ProjectCommandState {
    pub fn new(repository: Arc<dyn ProjectRepository>) -> Self {
        Self { repository }
    }
}
