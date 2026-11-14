//! Unicode-aware text measurement shared by domain value objects.
//!
//! User-facing maximum lengths are measured in extended grapheme clusters
//! (the closest standard approximation of user-perceived characters), not
//! UTF-8 bytes, Unicode scalar values, or UTF-16 code units.

use serde::Serialize;
use unicode_segmentation::UnicodeSegmentation;

/// Minimum and maximum text length measured in extended grapheme clusters.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GraphemeLengthRule {
    pub min_graphemes: usize,
    pub max_graphemes: usize,
}

/// Returns the number of extended grapheme clusters in `value`.
///
/// This follows the default grapheme-boundary rules from Unicode Standard
/// Annex #29. For example, a base letter plus a combining accent is counted
/// as one grapheme cluster, as is a joined emoji sequence.
pub fn grapheme_count(value: &str) -> usize {
    value.graphemes(true).count()
}

/// Returns whether `value` contains more than `max_graphemes` grapheme clusters.
pub fn exceeds_grapheme_limit(value: &str, max_graphemes: usize) -> bool {
    grapheme_count(value) > max_graphemes
}

/// Builds the standard message for a field exceeding its grapheme limit.
pub fn grapheme_limit_error_message(entity_name: &str, name: &str, max_graphemes: usize) -> String {
    format!(
        "{} {name} cannot exceed {max_graphemes} characters.",
        capitalize_first(entity_name)
    )
}

/// Builds a consistent message when an entity field value must be unique.
pub fn duplicate_field_value_error_message(entity_name: &str, name: &str) -> String {
    format!("A {entity_name} with this {name} already exists.")
}

fn capitalize_first(value: &str) -> String {
    let mut characters = value.chars();

    match characters.next() {
        Some(first) => first.to_uppercase().chain(characters).collect(),
        None => String::new(),
    }
}

#[cfg(test)]
mod tests {
    use super::{
        duplicate_field_value_error_message, exceeds_grapheme_limit, grapheme_count,
        grapheme_limit_error_message,
    };

    #[test]
    fn counts_ascii_characters() {
        assert_eq!(grapheme_count("Volvelle"), 8);
    }

    #[test]
    fn counts_a_combining_sequence_as_one_grapheme() {
        assert_eq!(grapheme_count("e\u{301}"), 1);
    }

    #[test]
    fn counts_a_joined_emoji_sequence_as_one_grapheme() {
        assert_eq!(grapheme_count("👨‍👩‍👧‍👦"), 1);
    }

    #[test]
    fn counts_a_flag_as_one_grapheme() {
        assert_eq!(grapheme_count("🇧🇷"), 1);
    }

    #[test]
    fn only_exceeds_the_limit_when_count_is_greater() {
        assert!(!exceeds_grapheme_limit("abc", 3));
        assert!(exceeds_grapheme_limit("abcd", 3));
    }

    #[test]
    fn builds_consistent_grapheme_limit_error_messages() {
        assert_eq!(
            grapheme_limit_error_message("project", "name", 120),
            "Project name cannot exceed 120 characters."
        );
        assert_eq!(
            grapheme_limit_error_message("project", "description", 4_000),
            "Project description cannot exceed 4000 characters."
        );
    }

    #[test]
    fn builds_a_consistent_duplicate_field_error_message() {
        assert_eq!(
            duplicate_field_value_error_message("project", "name"),
            "A project with this name already exists."
        );
    }
}
