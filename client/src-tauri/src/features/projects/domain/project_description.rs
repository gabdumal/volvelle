use nutype::nutype;
use thiserror::Error;

use crate::shared::domain::text::exceeds_grapheme_limit;

use super::ProjectDefinitions;

/// A validated project description.
///
/// Unlike a project name, a description is not trimmed: whitespace and
/// line breaks are meaningful content. An empty description is valid.
#[nutype(
    validate(with = validate_project_description, error = ProjectDescriptionError),
    derive(Debug, Clone, PartialEq, Eq, Hash, Display, AsRef),
)]
pub struct ProjectDescription(String);

fn validate_project_description(value: &str) -> Result<(), ProjectDescriptionError> {
    if exceeds_grapheme_limit(value, ProjectDefinitions::MAX_DESCRIPTION_GRAPHEMES) {
        return Err(ProjectDescriptionError::TooLong {
            max_graphemes: ProjectDefinitions::MAX_DESCRIPTION_GRAPHEMES,
        });
    }

    Ok(())
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Error)]
pub enum ProjectDescriptionError {
    #[error(
        "The {entity_name} description cannot exceed {max_graphemes} characters.",
        entity_name = ProjectDefinitions::ENTITY_NAME_IN_SINGULAR
    )]
    TooLong { max_graphemes: usize },
}

#[cfg(test)]
mod tests {
    use super::{ProjectDefinitions, ProjectDescription, ProjectDescriptionError};

    #[test]
    fn allows_an_empty_description() {
        let description = ProjectDescription::try_new("").expect("empty description is valid");

        assert_eq!(description.as_ref(), "");
    }

    #[test]
    fn preserves_whitespace_and_line_breaks() {
        let value = "  First line\n  Second line  ";
        let description = ProjectDescription::try_new(value).expect("valid description");

        assert_eq!(description.as_ref(), value);
    }

    #[test]
    fn accepts_description_at_maximum_grapheme_length() {
        let value = "a".repeat(ProjectDefinitions::MAX_DESCRIPTION_GRAPHEMES);

        assert!(ProjectDescription::try_new(value).is_ok());
    }

    #[test]
    fn rejects_description_over_maximum_grapheme_length() {
        let value = "a".repeat(ProjectDefinitions::MAX_DESCRIPTION_GRAPHEMES + 1);

        assert_eq!(
            ProjectDescription::try_new(value),
            Err(ProjectDescriptionError::TooLong {
                max_graphemes: ProjectDefinitions::MAX_DESCRIPTION_GRAPHEMES,
            })
        );
    }

    #[test]
    fn counts_combining_sequences_as_one_character() {
        let value = "e\u{301}".repeat(ProjectDefinitions::MAX_DESCRIPTION_GRAPHEMES);

        assert!(ProjectDescription::try_new(value).is_ok());
    }
}
