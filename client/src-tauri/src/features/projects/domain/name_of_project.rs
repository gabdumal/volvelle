use caseless::Caseless;
use nutype::nutype;
use thiserror::Error;
use unicode_normalization::UnicodeNormalization;

use crate::shared::domain::text::{exceeds_grapheme_limit, grapheme_count};

use super::RULES_OF_PROJECT;

/// A non-empty, trimmed project name.
///
/// Uniqueness uses Unicode canonical caseless matching. Length is measured in
/// extended grapheme clusters.
#[nutype(
    sanitize(trim),
    validate(with = validate_name_of_project, error = ErrorOfNameOfProject),
    derive(Debug, Clone, PartialEq, Eq, Hash, Display, AsRef),
)]
pub struct NameOfProject(String);

impl NameOfProject {
    /// Returns the Unicode canonical caseless key used for uniqueness checks.
    ///
    /// Keep the original value for display; this key is for comparison only.
    pub fn uniqueness_key(&self) -> String {
        let value: &str = self.as_ref();

        value.chars().nfd().default_case_fold().nfd().collect()
    }
}

fn validate_name_of_project(value: &str) -> Result<(), ErrorOfNameOfProject> {
    if grapheme_count(value) < RULES_OF_PROJECT.name.min_graphemes {
        return Err(ErrorOfNameOfProject::Empty);
    }

    if exceeds_grapheme_limit(value, RULES_OF_PROJECT.name.max_graphemes) {
        return Err(ErrorOfNameOfProject::TooLong {
            max_graphemes: RULES_OF_PROJECT.name.max_graphemes,
        });
    }

    Ok(())
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Error)]
pub enum ErrorOfNameOfProject {
    #[error(
        "The name field of the {entity_name} must not be empty.",
        entity_name = super::NAMES_OF_PROJECT.singular
    )]
    Empty,

    #[error(
        "The name field of the {entity_name} must not exceed {max_graphemes} characters.",
        entity_name = super::NAMES_OF_PROJECT.singular
    )]
    TooLong { max_graphemes: usize },
}

#[cfg(test)]
mod tests {
    use super::{ErrorOfNameOfProject, NameOfProject, RULES_OF_PROJECT};

    #[test]
    fn displays_field_errors_with_the_project_entity_name() {
        assert_eq!(
            ErrorOfNameOfProject::Empty.to_string(),
            "The name field of the project must not be empty."
        );
        assert_eq!(
            ErrorOfNameOfProject::TooLong {
                max_graphemes: RULES_OF_PROJECT.name.max_graphemes,
            }
            .to_string(),
            format!(
                "The name field of the project must not exceed {} characters.",
                RULES_OF_PROJECT.name.max_graphemes
            )
        );
    }

    #[test]
    fn trims_surrounding_whitespace() {
        let name = NameOfProject::try_new("  My project  ").expect("valid project name");

        assert_eq!(name.as_ref(), "My project");
    }

    #[test]
    fn rejects_a_name_that_is_empty_after_trimming() {
        assert_eq!(
            NameOfProject::try_new(" \t\n"),
            Err(ErrorOfNameOfProject::Empty)
        );
    }

    #[test]
    fn accepts_name_at_maximum_grapheme_length() {
        let value = "a".repeat(RULES_OF_PROJECT.name.max_graphemes);

        assert!(NameOfProject::try_new(value).is_ok());
    }

    #[test]
    fn rejects_name_over_maximum_grapheme_length() {
        let value = "a".repeat(RULES_OF_PROJECT.name.max_graphemes + 1);

        assert_eq!(
            NameOfProject::try_new(value),
            Err(ErrorOfNameOfProject::TooLong {
                max_graphemes: RULES_OF_PROJECT.name.max_graphemes,
            })
        );
    }

    #[test]
    fn counts_combining_sequences_as_one_character() {
        let value = "e\u{301}".repeat(RULES_OF_PROJECT.name.max_graphemes);

        assert!(NameOfProject::try_new(value).is_ok());
    }

    #[test]
    fn counts_joined_emoji_sequences_as_one_character() {
        let value = "👨‍👩‍👧‍👦".repeat(RULES_OF_PROJECT.name.max_graphemes);

        assert!(NameOfProject::try_new(value).is_ok());
    }

    #[test]
    fn uniqueness_key_ignores_case() {
        let first = NameOfProject::try_new("Chess Research").expect("valid name");
        let second = NameOfProject::try_new("chess research").expect("valid name");

        assert_eq!(first.uniqueness_key(), second.uniqueness_key());
    }

    #[test]
    fn uniqueness_key_uses_canonical_unicode_equivalence() {
        let composed = NameOfProject::try_new("Café").expect("valid name");
        let decomposed = NameOfProject::try_new("Cafe\u{301}").expect("valid name");

        assert_eq!(composed.uniqueness_key(), decomposed.uniqueness_key());
    }

    #[test]
    fn uniqueness_key_uses_full_unicode_case_folding() {
        let sharp_s = NameOfProject::try_new("Straße").expect("valid name");
        let expanded = NameOfProject::try_new("STRASSE").expect("valid name");

        assert_eq!(sharp_s.uniqueness_key(), expanded.uniqueness_key());
    }
}
