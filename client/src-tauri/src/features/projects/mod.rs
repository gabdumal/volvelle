//! Project feature.

pub mod application;
pub mod domain;
pub mod infrastructure;
pub mod interface;

pub use domain::{
    Project, ProjectDescription, ProjectDescriptionError, ProjectError, ProjectId, ProjectName,
    ProjectNameError,
};
