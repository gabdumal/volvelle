//! Tauri IPC boundary for the Projects feature.

mod dto;
mod errors;
mod state;
mod tauri_commands;

pub use dto::{CreateProjectRequest, FieldOfProject, ProjectDto, UpdateProjectRequest};
pub use errors::{ProjectCommandError, ProjectCommandErrorCode};
pub use state::ProjectCommandState;
pub use tauri_commands::{
    projects_create, projects_delete, projects_get, projects_list, projects_update,
};
