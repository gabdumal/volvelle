use nutype::nutype;

use crate::shared::domain::text::{DescriptionValidationError, validate_description};

use super::{ProjectTextEntity, RULES_OF_PROJECT};

/// A project description. Whitespace is preserved and an empty value is valid.
#[nutype(
    validate(with = validate_description_of_project, error = ErrorOfDescriptionOfProject),
    derive(Debug, Clone, PartialEq, Eq, Hash, Display, AsRef),
)]
pub struct DescriptionOfProject(String);

/// Description validation error permanently configured for the Project entity.
pub type ErrorOfDescriptionOfProject = DescriptionValidationError<ProjectTextEntity>;

fn validate_description_of_project(value: &str) -> Result<(), ErrorOfDescriptionOfProject> {
    validate_description::<ProjectTextEntity>(value, RULES_OF_PROJECT.description)
}

#[cfg(test)]
mod tests {
    use super::{DescriptionOfProject, RULES_OF_PROJECT};
    use crate::shared::domain::text::test_support::assert_description_value_object_contract;

    #[test]
    fn follows_the_shared_description_value_object_contract() {
        assert_description_value_object_contract(
            DescriptionOfProject::try_new,
            |value: &DescriptionOfProject| value.as_ref(),
            RULES_OF_PROJECT.description,
        );
    }
}
