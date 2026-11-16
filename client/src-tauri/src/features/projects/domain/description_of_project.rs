use nutype::nutype;

use crate::shared::domain::text::{ValidationErrorOfDescription, validate_description};

use super::{RULES_OF_PROJECT, TextValidationEntityOfProject};

#[nutype(
    validate(with = validate_description_of_project, error = ErrorOfDescriptionOfProject),
    derive(Debug, Clone, PartialEq, Eq, Hash, Display, AsRef),
)]
pub struct DescriptionOfProject(String);

pub type ErrorOfDescriptionOfProject = ValidationErrorOfDescription<TextValidationEntityOfProject>;

fn validate_description_of_project(text: &str) -> Result<(), ErrorOfDescriptionOfProject> {
    validate_description::<TextValidationEntityOfProject>(text, RULES_OF_PROJECT.description)
}

#[cfg(test)]
mod tests {
    use super::{DescriptionOfProject, RULES_OF_PROJECT};
    use crate::shared::domain::text::test_support::assert_contract_of_description_of_value_object;

    #[test]
    fn follows_the_shared_description_value_object_contract() {
        assert_contract_of_description_of_value_object(
            DescriptionOfProject::try_new,
            |description_of_project| description_of_project.as_ref(),
            RULES_OF_PROJECT.description,
        );
    }
}
