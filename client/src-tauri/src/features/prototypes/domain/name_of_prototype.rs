use nutype::nutype;

use crate::shared::domain::{
    canonical_name::canonical_name_key,
    text::{ValidationErrorOfName, validate_name},
};

use super::{RULES_OF_PROTOTYPE, TextValidationEntityOfPrototype};

#[nutype(
    sanitize(trim),
    validate(with = validate_name_of_prototype, error = ErrorOfNameOfPrototype),
    derive(Debug, Clone, PartialEq, Eq, Hash, Display, AsRef),
)]
pub struct NameOfPrototype(String);

pub type ErrorOfNameOfPrototype = ValidationErrorOfName<TextValidationEntityOfPrototype>;

impl NameOfPrototype {
    pub fn uniqueness_key(&self) -> String {
        canonical_name_key(self.as_ref())
    }
}

fn validate_name_of_prototype(text: &str) -> Result<(), ErrorOfNameOfPrototype> {
    validate_name::<TextValidationEntityOfPrototype>(text, RULES_OF_PROTOTYPE.name)
}

#[cfg(test)]
mod tests {
    use super::{NameOfPrototype, RULES_OF_PROTOTYPE};
    use crate::shared::domain::text::test_support::assert_contract_of_name_of_value_object;

    #[test]
    fn follows_the_shared_contract_of_name_of_value_object() {
        assert_contract_of_name_of_value_object(
            NameOfPrototype::try_new,
            |name_of_prototype| name_of_prototype.as_ref(),
            |name_of_prototype| name_of_prototype.uniqueness_key(),
            RULES_OF_PROTOTYPE.name,
        );
    }
}
