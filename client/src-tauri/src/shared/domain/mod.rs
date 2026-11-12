//! Cross-feature domain primitives.

pub mod definitions;
pub mod ids;
pub mod safe_identifier;
pub mod text;

pub use definitions::{DefinitionsOfDomain, Entity, NameOfEntity};
pub use safe_identifier::SafeIdentifier;
