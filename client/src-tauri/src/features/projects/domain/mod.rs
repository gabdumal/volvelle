//! Domain model for game-development projects.

mod description_of_project;
mod id_of_project;
mod name_of_project;
mod project;

pub use description_of_project::{DescriptionOfProject, DescriptionOfProjectError};
pub use id_of_project::IdOfProject;
pub use name_of_project::{NameOfProject, NameOfProjectError};
pub use project::{Project, ProjectError};
