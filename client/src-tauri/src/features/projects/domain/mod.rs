//! Domain model for game-development projects.

mod description_of_project;
mod id_of_project;
mod name_of_project;
mod names_of_project;
mod project;
mod rules_of_project;

pub use description_of_project::{DescriptionOfProject, DescriptionOfProjectError};
pub use id_of_project::IdOfProject;
pub use name_of_project::{NameOfProject, NameOfProjectError};
pub use names_of_project::{NAMES_OF_PROJECT, NamesOfProject};
pub use project::{Project, ProjectError};
pub use rules_of_project::{RULES_OF_PROJECT, RulesOfProject};
