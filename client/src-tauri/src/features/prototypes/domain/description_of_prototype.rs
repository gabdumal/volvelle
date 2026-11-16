use nutype::nutype;

use crate::shared::domain::text::{DescriptionValidationError, validate_description};

use super::{PrototypeTextEntity, RULES_OF_PROTOTYPE};

/// Prototype description; empty content is allowed and whitespace is preserved.
#[nutype(
    validate(with = validate_description_of_prototype, error = ErrorOfDescriptionOfPrototype),
    derive(Debug, Clone, PartialEq, Eq, Hash, Display, AsRef),
)]
pub struct DescriptionOfPrototype(String);

/// Description validation error permanently configured for the Prototype entity.
pub type ErrorOfDescriptionOfPrototype = DescriptionValidationError<PrototypeTextEntity>;

fn validate_description_of_prototype(value: &str) -> Result<(), ErrorOfDescriptionOfPrototype> {
    validate_description::<PrototypeTextEntity>(value, RULES_OF_PROTOTYPE.description)
}

#[cfg(test)]
mod tests {
    use super::{DescriptionOfPrototype, RULES_OF_PROTOTYPE};
    use crate::shared::domain::text::test_support::assert_description_value_object_contract;

    #[test]
    fn follows_the_shared_description_value_object_contract() {
        assert_description_value_object_contract(
            DescriptionOfPrototype::try_new,
            |value: &DescriptionOfPrototype| value.as_ref(),
            RULES_OF_PROTOTYPE.description,
        );
    }
}
