use crate::shared::domain::names_of_entity::NamesOfEntity;

pub type NamesOfVariant = NamesOfEntity;

pub const NAMES_OF_VARIANT: NamesOfVariant = NamesOfEntity {
    singular: "variant",
    plural: "variants",
    indefinite_article: "a",
};

#[cfg(test)]
mod tests {
    use super::NAMES_OF_VARIANT;

    #[test]
    fn exposes_singular_plural_and_indefinite_article() {
        assert_eq!(NAMES_OF_VARIANT.singular, "variant");
        assert_eq!(NAMES_OF_VARIANT.plural, "variants");
        assert_eq!(NAMES_OF_VARIANT.indefinite_article, "a");
    }
}
