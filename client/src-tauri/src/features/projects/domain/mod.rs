//! Domain model for game-development projects.

mod definitions;
mod project;
mod project_description;
mod project_id;
mod project_name;

pub use definitions::{MAX_DESCRIPTION_GRAPHEMES, MAX_NAME_GRAPHEMES, ProjectDefinitions};
pub use project::{Project, ProjectError};
pub use project_description::{ProjectDescription, ProjectDescriptionError};
pub use project_id::ProjectId;
pub use project_name::{ProjectName, ProjectNameError};
