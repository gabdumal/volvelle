//! User-facing names for the Project domain entity.

use crate::shared::domain::entity_names::EntityNames;

/// Backend-owned names used in messages and exported for frontend presentation.
pub type NamesOfProject = EntityNames;

pub const NAMES_OF_PROJECT: NamesOfProject = EntityNames {
    singular: "project",
    plural: "projects",
};

#[cfg(test)]
mod tests {
    use super::NAMES_OF_PROJECT;

    #[test]
    fn defines_singular_and_plural_entity_names_in_lowercase() {
        assert_eq!(NAMES_OF_PROJECT.singular, "project");
        assert_eq!(NAMES_OF_PROJECT.plural, "projects");
        assert_eq!(NAMES_OF_PROJECT.singular.to_uppercase(), "PROJECT");
    }
}
