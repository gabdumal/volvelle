//! Prototype aggregate and its validated domain value objects.

mod description_of_prototype;
mod ludeme_of_prototype;
mod name_of_prototype;
mod names_of_prototype;
mod prototype;
mod rules_of_prototype;

pub use crate::shared::domain::ids::IdOfPrototype;
pub use description_of_prototype::{DescriptionOfPrototype, ErrorOfDescriptionOfPrototype};
pub use ludeme_of_prototype::LudemeOfPrototype;
pub use name_of_prototype::{ErrorOfNameOfPrototype, NameOfPrototype};
pub use names_of_prototype::{NAMES_OF_PROTOTYPE, NamesOfPrototype};
pub use prototype::{ErrorOfPrototype, Prototype};
pub use rules_of_prototype::{RULES_OF_PROTOTYPE, RulesOfPrototype};

/// Marker that binds shared text-validation errors to the Prototype entity.
#[doc(hidden)]
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct PrototypeTextEntity;

impl crate::shared::domain::text::TextEntity for PrototypeTextEntity {
    const SINGULAR: &'static str = NAMES_OF_PROTOTYPE.singular;
}
