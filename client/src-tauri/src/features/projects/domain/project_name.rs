use caseless::Caseless;
use nutype::nutype;
use thiserror::Error;
use unicode_normalization::UnicodeNormalization;

use crate::shared::domain::text::{
    exceeds_grapheme_limit, grapheme_count, grapheme_limit_error_message,
};

use super::DEFINITIONS_OF_PROJECT;

/// A non-empty, trimmed, validated project name.
///
/// Names are unique according to [`Self::uniqueness_key`]: Unicode canonical
/// caseless matching, independent of the user's locale.
///
/// Length is measured in extended grapheme clusters, not bytes, code points,
/// or UTF-16 code units.
#[nutype(
    sanitize(trim),
    validate(with = validate_project_name, error = ProjectNameError),
    derive(Debug, Clone, PartialEq, Eq, Hash, Display, AsRef),
)]
pub struct ProjectName(String);

impl ProjectName {
    /// Returns the canonical, locale-independent key used to enforce name uniqueness.
    ///
    /// The key uses Unicode canonical caseless matching: names differing only by
    /// case or canonical Unicode representation are considered the same name.
    /// For example, `"Chess"` and `"chess"`, or composed and decomposed `é`,
    /// produce the same key. The key is for comparison/storage only; it must not
    /// replace the user-facing name.
    pub fn uniqueness_key(&self) -> String {
        let value: &str = self.as_ref();

        value.chars().nfd().default_case_fold().nfd().collect()
    }
}

fn validate_project_name(value: &str) -> Result<(), ProjectNameError> {
    if grapheme_count(value) < DEFINITIONS_OF_PROJECT.entity.fields.name.min_graphemes {
        return Err(ProjectNameError::Empty);
    }

    if exceeds_grapheme_limit(
        value,
        DEFINITIONS_OF_PROJECT.entity.fields.name.max_graphemes,
    ) {
        return Err(ProjectNameError::TooLong {
            max_graphemes: DEFINITIONS_OF_PROJECT.entity.fields.name.max_graphemes,
        });
    }

    Ok(())
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Error)]
pub enum ProjectNameError {
    #[error(
        "The {entity_name} {field_name} cannot be empty.",
        entity_name = DEFINITIONS_OF_PROJECT.entity.name.singular,
        field_name = DEFINITIONS_OF_PROJECT.entity.fields.name.field_name
    )]
    Empty,

    #[error(
        "{}",
        grapheme_limit_error_message(
            DEFINITIONS_OF_PROJECT.entity.name.singular,
            DEFINITIONS_OF_PROJECT.entity.fields.name.field_name,
            *(.max_graphemes),
        )
    )]
    TooLong { max_graphemes: usize },
}

#[cfg(test)]
mod tests {
    use super::{DEFINITIONS_OF_PROJECT, ProjectName, ProjectNameError};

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
        let value = "a".repeat(DEFINITIONS_OF_PROJECT.entity.fields.name.max_graphemes);

        assert!(ProjectName::try_new(value).is_ok());
    }

    #[test]
    fn rejects_name_over_maximum_grapheme_length() {
        let value = "a".repeat(DEFINITIONS_OF_PROJECT.entity.fields.name.max_graphemes + 1);

        assert_eq!(
            ProjectName::try_new(value),
            Err(ProjectNameError::TooLong {
                max_graphemes: DEFINITIONS_OF_PROJECT.entity.fields.name.max_graphemes,
            })
        );
    }

    #[test]
    fn counts_combining_sequences_as_one_character() {
        let value = "e\u{301}".repeat(DEFINITIONS_OF_PROJECT.entity.fields.name.max_graphemes);

        assert!(ProjectName::try_new(value).is_ok());
    }

    #[test]
    fn counts_joined_emoji_sequences_as_one_character() {
        let value = "👨‍👩‍👧‍👦".repeat(DEFINITIONS_OF_PROJECT.entity.fields.name.max_graphemes);

        assert!(ProjectName::try_new(value).is_ok());
    }

    #[test]
    fn uniqueness_key_ignores_case() {
        let first = ProjectName::try_new("Chess Research").expect("valid name");
        let second = ProjectName::try_new("chess research").expect("valid name");

        assert_eq!(first.uniqueness_key(), second.uniqueness_key());
    }

    #[test]
    fn uniqueness_key_uses_canonical_unicode_equivalence() {
        let composed = ProjectName::try_new("Café").expect("valid name");
        let decomposed = ProjectName::try_new("Cafe\u{301}").expect("valid name");

        assert_eq!(composed.uniqueness_key(), decomposed.uniqueness_key());
    }

    #[test]
    fn uniqueness_key_uses_full_unicode_case_folding() {
        let sharp_s = ProjectName::try_new("Straße").expect("valid name");
        let expanded = ProjectName::try_new("STRASSE").expect("valid name");

        assert_eq!(sharp_s.uniqueness_key(), expanded.uniqueness_key());
    }
}
