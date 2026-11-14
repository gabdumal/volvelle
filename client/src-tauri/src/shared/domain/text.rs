//! Unicode-aware text rules shared by domain value objects.

use serde::Serialize;
use unicode_segmentation::UnicodeSegmentation;

/// Minimum and maximum lengths measured in extended grapheme clusters.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GraphemeLengthRule {
    pub min_graphemes: usize,
    pub max_graphemes: usize,
}

/// Counts user-perceived characters using Unicode grapheme boundaries.
pub fn grapheme_count(value: &str) -> usize {
    value.graphemes(true).count()
}

/// Returns whether `value` exceeds the supplied grapheme limit.
pub fn exceeds_grapheme_limit(value: &str, max_graphemes: usize) -> bool {
    grapheme_count(value) > max_graphemes
}

/// Formats the standard message for a field that exceeds its length limit.
pub fn grapheme_limit_error_message(entity_name: &str, field_name: &str, limit: usize) -> String {
    format!(
        "{} {field_name} cannot exceed {limit} characters.",
        capitalize_first(entity_name)
    )
}

/// Formats the standard message for a duplicate entity field value.
pub fn duplicate_field_value_error_message(entity_name: &str, field_name: &str) -> String {
    format!("A {entity_name} with this {field_name} already exists.")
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
    fn formats_grapheme_limit_messages() {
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
    fn formats_duplicate_field_messages() {
        assert_eq!(
            duplicate_field_value_error_message("project", "name"),
            "A project with this name already exists."
        );
    }
}
