use crate::shared::domain::names_of_entity::NamesOfEntity;

pub type NamesOfPrototype = NamesOfEntity;

pub const NAMES_OF_PROTOTYPE: NamesOfPrototype = NamesOfEntity {
    singular: "prototype",
    plural: "prototypes",
    indefinite_article: "a",
};

#[cfg(test)]
mod tests {
    use super::NAMES_OF_PROTOTYPE;

    #[test]
    fn exposes_singular_plural_and_indefinite_article() {
        assert_eq!(NAMES_OF_PROTOTYPE.singular, "prototype");
        assert_eq!(NAMES_OF_PROTOTYPE.plural, "prototypes");
        assert_eq!(NAMES_OF_PROTOTYPE.indefinite_article, "a");
    }
}
