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

#[cfg(test)]
mod tests {
    use super::{exceeds_grapheme_limit, grapheme_count};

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
}
