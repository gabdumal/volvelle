//! Project aggregate, value objects, and domain-owned rules and names.

mod description_of_project;
mod name_of_project;
mod names_of_project;
mod project;
mod rules_of_project;

pub use crate::shared::domain::ids::IdOfProject;
pub use description_of_project::{DescriptionOfProject, ErrorOfDescriptionOfProject};
pub use name_of_project::{ErrorOfNameOfProject, NameOfProject};
pub use names_of_project::{NAMES_OF_PROJECT, NamesOfProject};
pub use project::{ErrorOfProject, Project};
pub use rules_of_project::{RULES_OF_PROJECT, RulesOfProject};

/// Marker that binds shared text-validation errors to the Project entity.
#[doc(hidden)]
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct ProjectTextEntity;

impl crate::shared::domain::text::TextEntity for ProjectTextEntity {
    const SINGULAR: &'static str = NAMES_OF_PROJECT.singular;
}
