//! Project feature.

pub mod application;
pub mod domain;
pub mod infrastructure;
pub mod interface;

pub use domain::{
    DescriptionOfProject, DescriptionOfProjectError, IdOfProject, NAMES_OF_PROJECT,
    NameOfProject, NameOfProjectError, NamesOfProject, Project, ProjectError,
    RULES_OF_PROJECT, RulesOfProject,
};
