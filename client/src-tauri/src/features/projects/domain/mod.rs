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

#[doc(hidden)]
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct TextValidationEntityOfProject;

impl crate::shared::domain::text::TextValidationEntity for TextValidationEntityOfProject {
    const ENTITY_SINGULAR_NAME: &'static str = NAMES_OF_PROJECT.singular;
}
