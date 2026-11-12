//! Project feature.

pub mod application;
pub mod domain;
pub mod infrastructure;
pub mod interface;
pub mod registry;

pub use domain::{
    Project, ProjectDescription, ProjectDescriptionError, ProjectError, ProjectId, ProjectName,
    ProjectNameError,
};
pub use registry::{
    DEFINITIONS_OF_PROJECT, DefinitionsOfProject, DefinitionsOfProjectDescription,
    DefinitionsOfProjectName, FieldsOfProject,
};
