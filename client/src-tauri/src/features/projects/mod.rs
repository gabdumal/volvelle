//! Project feature modules and their layer boundaries.

pub mod application;
pub mod domain;
pub mod infrastructure;
pub mod interface;

pub use domain::{
    DescriptionOfProject, ErrorOfDescriptionOfProject, ErrorOfNameOfProject, ErrorOfProject,
    IdOfProject, NAMES_OF_PROJECT, NameOfProject, NamesOfProject, Project, RULES_OF_PROJECT,
    RulesOfProject,
};
