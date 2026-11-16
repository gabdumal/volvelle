use nutype::nutype;

use crate::shared::domain::{
    canonical_name::canonical_name_key,
    text::{ValidationErrorOfName, validate_name},
};

use super::{RULES_OF_PROJECT, TextValidationEntityOfProject};

#[nutype(
    sanitize(trim),
    validate(with = validate_name_of_project, error = ErrorOfNameOfProject),
    derive(Debug, Clone, PartialEq, Eq, Hash, Display, AsRef),
)]
pub struct NameOfProject(String);

pub type ErrorOfNameOfProject = ValidationErrorOfName<TextValidationEntityOfProject>;

impl NameOfProject {
    pub fn uniqueness_key(&self) -> String {
        canonical_name_key(self.as_ref())
    }
}

fn validate_name_of_project(text: &str) -> Result<(), ErrorOfNameOfProject> {
    validate_name::<TextValidationEntityOfProject>(text, RULES_OF_PROJECT.name)
}

#[cfg(test)]
mod tests {
    use super::{NameOfProject, RULES_OF_PROJECT};
    use crate::shared::domain::text::test_support::assert_contract_of_name_of_value_object;

    #[test]
    fn follows_the_shared_name_value_object_contract() {
        assert_contract_of_name_of_value_object(
            NameOfProject::try_new,
            |name_of_project| name_of_project.as_ref(),
            |name_of_project| name_of_project.uniqueness_key(),
            RULES_OF_PROJECT.name,
        );
    }
}
