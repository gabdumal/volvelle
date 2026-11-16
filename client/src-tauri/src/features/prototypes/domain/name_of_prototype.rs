use nutype::nutype;

use crate::shared::domain::{
    canonical_name::canonical_name_key,
    text::{NameValidationError, validate_name},
};

use super::{PrototypeTextEntity, RULES_OF_PROTOTYPE};

/// A trimmed Prototype name with Unicode-aware length validation.
#[nutype(
    sanitize(trim),
    validate(with = validate_name_of_prototype, error = ErrorOfNameOfPrototype),
    derive(Debug, Clone, PartialEq, Eq, Hash, Display, AsRef),
)]
pub struct NameOfPrototype(String);

/// Name validation error permanently configured for the Prototype entity.
pub type ErrorOfNameOfPrototype = NameValidationError<PrototypeTextEntity>;

impl NameOfPrototype {
    /// Returns the canonical caseless key used for scoped uniqueness.
    pub fn uniqueness_key(&self) -> String {
        canonical_name_key(self.as_ref())
    }
}

fn validate_name_of_prototype(value: &str) -> Result<(), ErrorOfNameOfPrototype> {
    validate_name::<PrototypeTextEntity>(value, RULES_OF_PROTOTYPE.name)
}

#[cfg(test)]
mod tests {
    use super::{NameOfPrototype, RULES_OF_PROTOTYPE};
    use crate::shared::domain::text::test_support::assert_name_value_object_contract;

    #[test]
    fn follows_the_shared_name_value_object_contract() {
        assert_name_value_object_contract(
            NameOfPrototype::try_new,
            |value: &NameOfPrototype| value.as_ref(),
            |value| value.uniqueness_key(),
            RULES_OF_PROTOTYPE.name,
        );
    }
}
