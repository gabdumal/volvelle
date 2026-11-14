//! Tauri commands and IPC contracts for Project.

mod dto;
mod errors;
mod state;
mod tauri_commands;

pub use dto::{CreateRequestOfProject, DtoOfProject, FieldOfProject, UpdateRequestOfProject};
pub use errors::{CommandErrorCodeOfProject, CommandErrorOfProject};
pub use state::CommandStateOfProject;
pub use tauri_commands::{
    projects_create, projects_delete, projects_get, projects_list, projects_update,
};
