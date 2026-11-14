//! Backend-owned names used in Project messages and frontend copy.

use crate::shared::domain::names_of_entity::NamesOfEntity;

pub type NamesOfProject = NamesOfEntity;

pub const NAMES_OF_PROJECT: NamesOfProject = NamesOfEntity {
    singular: "project",
    plural: "projects",
};

#[cfg(test)]
mod tests {
    use super::NAMES_OF_PROJECT;

    #[test]
    fn defines_singular_and_plural_names_of_entity() {
        assert_eq!(NAMES_OF_PROJECT.singular, "project");
        assert_eq!(NAMES_OF_PROJECT.plural, "projects");
    }
}
