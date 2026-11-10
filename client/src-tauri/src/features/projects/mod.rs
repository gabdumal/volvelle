//! Project feature.

pub mod application;
pub mod domain;
pub mod infrastructure;

pub use domain::{
    Project, ProjectDescription, ProjectDescriptionError, ProjectError, ProjectId, ProjectName,
    ProjectNameError,
};
