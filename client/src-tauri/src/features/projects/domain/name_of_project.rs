use nutype::nutype;

use crate::shared::domain::{
    canonical_name::canonical_name_key,
    text::{NameValidationError, validate_name},
};

use super::{ProjectTextEntity, RULES_OF_PROJECT};

/// A trimmed project name.
///
/// Uniqueness uses Unicode canonical caseless matching. Length is measured in
/// extended grapheme clusters.
#[nutype(
    sanitize(trim),
    validate(with = validate_name_of_project, error = ErrorOfNameOfProject),
    derive(Debug, Clone, PartialEq, Eq, Hash, Display, AsRef),
)]
pub struct NameOfProject(String);

/// Name validation error permanently configured for the Project entity.
pub type ErrorOfNameOfProject = NameValidationError<ProjectTextEntity>;

impl NameOfProject {
    /// Returns the Unicode canonical caseless key used for uniqueness checks.
    ///
    /// Keep the original value for display; this key is for comparison only.
    pub fn uniqueness_key(&self) -> String {
        canonical_name_key(self.as_ref())
    }
}

fn validate_name_of_project(value: &str) -> Result<(), ErrorOfNameOfProject> {
    validate_name::<ProjectTextEntity>(value, RULES_OF_PROJECT.name)
}

#[cfg(test)]
mod tests {
    use super::{NameOfProject, RULES_OF_PROJECT};
    use crate::shared::domain::text::test_support::assert_name_value_object_contract;

    #[test]
    fn follows_the_shared_name_value_object_contract() {
        assert_name_value_object_contract(
            NameOfProject::try_new,
            |value: &NameOfProject| value.as_ref(),
            |value| value.uniqueness_key(),
            RULES_OF_PROJECT.name,
        );
    }
}
