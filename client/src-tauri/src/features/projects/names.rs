use crate::shared::domain::names_of_entity::NamesOfEntity;

pub type NamesOfProject = NamesOfEntity;

pub const NAMES_OF_PROJECT: NamesOfProject = NamesOfEntity {
    singular: "project",
    plural: "projects",
    indefinite_article: "a",
};

#[cfg(test)]
mod tests {
    use super::NAMES_OF_PROJECT;

    #[test]
    fn exposes_singular_plural_and_indefinite_article() {
        assert_eq!(NAMES_OF_PROJECT.singular, "project");
        assert_eq!(NAMES_OF_PROJECT.plural, "projects");
        assert_eq!(NAMES_OF_PROJECT.indefinite_article, "a");
    }
}
