//! Tauri-managed state shared by Project command handlers.

use std::sync::Arc;

use crate::features::projects::application::ports::RepositoryOfProject;

/// Exposes the application repository through Tauri-managed state.
pub struct CommandStateOfProject {
    pub(super) repository: Arc<dyn RepositoryOfProject>,
}

impl CommandStateOfProject {
    pub fn new(repository: Arc<dyn RepositoryOfProject>) -> Self {
        Self { repository }
    }
}
