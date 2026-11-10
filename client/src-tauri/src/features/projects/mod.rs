//! Project feature.

pub mod application;
pub mod domain;

pub use domain::{
    Project, ProjectDescription, ProjectDescriptionError, ProjectError, ProjectId, ProjectName,
    ProjectNameError,
};
