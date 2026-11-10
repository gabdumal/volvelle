use nutype::nutype;
use thiserror::Error;

use crate::shared::domain::text::grapheme_count;

/// Maximum number of user-perceived characters in a project name.
pub const MAX_PROJECT_NAME_GRAPHEMES: usize = 120;

/// A non-empty, trimmed, validated project name.
///
/// Length is measured in extended grapheme clusters, not bytes, code points,
/// or UTF-16 code units.
#[nutype(
    sanitize(trim),
    validate(with = validate_project_name, error = ProjectNameError),
    derive(Debug, Clone, PartialEq, Eq, Hash, Display, AsRef),
)]
pub struct ProjectName(String);

fn validate_project_name(value: &str) -> Result<(), ProjectNameError> {
    if value.is_empty() {
        return Err(ProjectNameError::Empty);
    }

    let length = grapheme_count(value);

    if length > MAX_PROJECT_NAME_GRAPHEMES {
        return Err(ProjectNameError::TooLong {
            max_graphemes: MAX_PROJECT_NAME_GRAPHEMES,
        });
    }

    Ok(())
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Error)]
pub enum ProjectNameError {
    #[error("Project name cannot be empty.")]
    Empty,

    #[error("Project name cannot exceed {max_graphemes} characters.")]
    TooLong { max_graphemes: usize },
}

#[cfg(test)]
mod tests {
    use super::{MAX_PROJECT_NAME_GRAPHEMES, ProjectName, ProjectNameError};

    #[test]
    fn trims_surrounding_whitespace() {
        let name = ProjectName::try_new("  My project  ").expect("valid project name");

        assert_eq!(name.as_ref(), "My project");
    }

    #[test]
    fn rejects_a_name_that_is_empty_after_trimming() {
        assert_eq!(ProjectName::try_new(" \t\n"), Err(ProjectNameError::Empty));
    }

    #[test]
    fn accepts_name_at_maximum_grapheme_length() {
        let value = "a".repeat(MAX_PROJECT_NAME_GRAPHEMES);

        assert!(ProjectName::try_new(value).is_ok());
    }

    #[test]
    fn rejects_name_over_maximum_grapheme_length() {
        let value = "a".repeat(MAX_PROJECT_NAME_GRAPHEMES + 1);

        assert_eq!(
            ProjectName::try_new(value),
            Err(ProjectNameError::TooLong {
                max_graphemes: MAX_PROJECT_NAME_GRAPHEMES,
            })
        );
    }

    #[test]
    fn counts_combining_sequences_as_one_character() {
        let value = "e\u{301}".repeat(MAX_PROJECT_NAME_GRAPHEMES);

        assert!(ProjectName::try_new(value).is_ok());
    }

    #[test]
    fn counts_joined_emoji_sequences_as_one_character() {
        let value = "👨‍👩‍👧‍👦".repeat(MAX_PROJECT_NAME_GRAPHEMES);

        assert!(ProjectName::try_new(value).is_ok());
    }
}
