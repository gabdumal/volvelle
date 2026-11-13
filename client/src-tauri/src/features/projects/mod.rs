//! Project feature.

pub mod application;
pub mod domain;
pub mod infrastructure;
pub mod interface;
pub mod registry;

pub use domain::{
    DescriptionOfProject, DescriptionOfProjectError, IdOfProject, NameOfProject,
    NameOfProjectError, Project, ProjectError,
};
pub use registry::{
    DEFINITIONS_OF_PROJECT, DefinitionsOfDescriptionOfProject, DefinitionsOfNameOfProject,
    DefinitionsOfProject, FieldsOfProject,
};
