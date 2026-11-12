//! Domain model for game-development projects.

mod definitions;
mod project;
mod project_description;
mod project_id;
mod project_name;

pub use definitions::{
    DEFINITIONS_OF_PROJECT, DefinitionsOfProject, DefinitionsOfProjectDescription,
    DefinitionsOfProjectName, FieldsOfProject,
};
pub use project::{Project, ProjectError};
pub use project_description::{ProjectDescription, ProjectDescriptionError};
pub use project_id::ProjectId;
pub use project_name::{ProjectName, ProjectNameError};
