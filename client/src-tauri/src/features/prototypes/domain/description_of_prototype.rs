use nutype::nutype;

use crate::shared::domain::text::{ValidationErrorOfDescription, validate_description};

use super::{RULES_OF_PROTOTYPE, TextValidationEntityOfPrototype};

#[nutype(
    validate(with = validate_description_of_prototype, error = ErrorOfDescriptionOfPrototype),
    derive(Debug, Clone, PartialEq, Eq, Hash, Display, AsRef),
)]
pub struct DescriptionOfPrototype(String);

pub type ErrorOfDescriptionOfPrototype =
    ValidationErrorOfDescription<TextValidationEntityOfPrototype>;

fn validate_description_of_prototype(text: &str) -> Result<(), ErrorOfDescriptionOfPrototype> {
    validate_description::<TextValidationEntityOfPrototype>(text, RULES_OF_PROTOTYPE.description)
}

#[cfg(test)]
mod tests {
    use super::{DescriptionOfPrototype, RULES_OF_PROTOTYPE};
    use crate::shared::domain::text::test_support::assert_contract_of_description_of_value_object;

    #[test]
    fn follows_the_shared_contract_of_description_of_value_object() {
        assert_contract_of_description_of_value_object(
            DescriptionOfPrototype::try_new,
            |description_of_prototype| description_of_prototype.as_ref(),
            RULES_OF_PROTOTYPE.description,
        );
    }
}
