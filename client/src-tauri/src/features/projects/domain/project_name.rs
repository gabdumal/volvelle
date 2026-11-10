use std::fmt;

use thiserror::Error;

/// A validated project name.
///
/// Names are trimmed at construction. Length is measured in Unicode scalar
/// values (Rust `char`s), not UTF-8 bytes.
#[derive(Debug, Clone, PartialEq, Eq, Hash)]
pub struct ProjectName(String);

impl ProjectName {
    /// Maximum number of Unicode scalar values in a project name.
    pub const MAX_LENGTH: usize = 120;

    /// Creates a project name after applying its domain validation rules.
    pub fn new(value: impl AsRef<str>) -> Result<Self, ProjectNameError> {
        let value = value.as_ref().trim();

        if value.is_empty() {
            return Err(ProjectNameError::Empty);
        }

        if value.chars().count() > Self::MAX_LENGTH {
            return Err(ProjectNameError::TooLong {
                max_chars: Self::MAX_LENGTH,
            });
        }

        Ok(Self(value.to_owned()))
    }

    /// Returns the validated name as a string slice.
    pub fn as_str(&self) -> &str {
        &self.0
    }

    /// Consumes the value object and returns its inner string.
    pub fn into_string(self) -> String {
        self.0
    }
}

impl fmt::Display for ProjectName {
    fn fmt(&self, formatter: &mut fmt::Formatter<'_>) -> fmt::Result {
        formatter.write_str(&self.0)
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Error)]
pub enum ProjectNameError {
    #[error("Project name cannot be empty.")]
    Empty,

    #[error("Project name cannot exceed {max_chars} characters.")]
    TooLong { max_chars: usize },
}

#[cfg(test)]
mod tests {
    use super::{ProjectName, ProjectNameError};

    #[test]
    fn trims_surrounding_whitespace() {
        let name = ProjectName::new("  My project  ").expect("valid project name");

        assert_eq!(name.as_str(), "My project");
    }

    #[test]
    fn rejects_an_empty_name() {
        assert_eq!(ProjectName::new(" \t\n"), Err(ProjectNameError::Empty));
    }

    #[test]
    fn accepts_name_at_maximum_length() {
        let value = "a".repeat(ProjectName::MAX_LENGTH);

        assert!(ProjectName::new(value).is_ok());
    }

    #[test]
    fn rejects_name_over_maximum_length() {
        let value = "a".repeat(ProjectName::MAX_LENGTH + 1);

        assert_eq!(
            ProjectName::new(value),
            Err(ProjectNameError::TooLong {
                max_chars: ProjectName::MAX_LENGTH,
            })
        );
    }

    #[test]
    fn counts_unicode_characters_instead_of_bytes() {
        let value = "界".repeat(ProjectName::MAX_LENGTH);

        assert!(ProjectName::new(value).is_ok());
    }
}
