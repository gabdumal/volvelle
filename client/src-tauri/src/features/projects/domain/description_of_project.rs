use nutype::nutype;
use thiserror::Error;

use crate::shared::domain::text::exceeds_grapheme_limit;

use super::RULES_OF_PROJECT;

/// A project description. Whitespace is preserved and an empty value is valid.
#[nutype(
    validate(with = validate_description_of_project, error = ErrorOfDescriptionOfProject),
    derive(Debug, Clone, PartialEq, Eq, Hash, Display, AsRef),
)]
pub struct DescriptionOfProject(String);

fn validate_description_of_project(value: &str) -> Result<(), ErrorOfDescriptionOfProject> {
    if exceeds_grapheme_limit(value, RULES_OF_PROJECT.description.max_graphemes) {
        return Err(ErrorOfDescriptionOfProject::TooLong {
            max_graphemes: RULES_OF_PROJECT.description.max_graphemes,
        });
    }

    Ok(())
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Error)]
pub enum ErrorOfDescriptionOfProject {
    #[error(
        "The description field of the {entity_name} must not exceed {max_graphemes} characters.",
        entity_name = super::NAMES_OF_PROJECT.singular
    )]
    TooLong { max_graphemes: usize },
}

#[cfg(test)]
mod tests {
    use super::{DescriptionOfProject, ErrorOfDescriptionOfProject, RULES_OF_PROJECT};

    #[test]
    fn displays_field_errors_with_the_project_entity_name() {
        assert_eq!(
            ErrorOfDescriptionOfProject::TooLong {
                max_graphemes: RULES_OF_PROJECT.description.max_graphemes,
            }
            .to_string(),
            format!(
                "The description field of the project must not exceed {} characters.",
                RULES_OF_PROJECT.description.max_graphemes
            )
        );
    }

    #[test]
    fn allows_an_empty_description() {
        let description = DescriptionOfProject::try_new("").expect("empty description is valid");

        assert_eq!(description.as_ref(), "");
    }

    #[test]
    fn preserves_whitespace_and_line_breaks() {
        let value = "  First line\n  Second line  ";
        let description = DescriptionOfProject::try_new(value).expect("valid description");

        assert_eq!(description.as_ref(), value);
    }

    #[test]
    fn accepts_description_at_maximum_grapheme_length() {
        let value = "a".repeat(RULES_OF_PROJECT.description.max_graphemes);

        assert!(DescriptionOfProject::try_new(value).is_ok());
    }

    #[test]
    fn rejects_description_over_maximum_grapheme_length() {
        let value = "a".repeat(RULES_OF_PROJECT.description.max_graphemes + 1);

        assert_eq!(
            DescriptionOfProject::try_new(value),
            Err(ErrorOfDescriptionOfProject::TooLong {
                max_graphemes: RULES_OF_PROJECT.description.max_graphemes,
            })
        );
    }

    #[test]
    fn counts_combining_sequences_as_one_character() {
        let value = "e\u{301}".repeat(RULES_OF_PROJECT.description.max_graphemes);

        assert!(DescriptionOfProject::try_new(value).is_ok());
    }
}
