//! Unicode-aware text measurement shared by domain value objects.
//!
//! User-facing maximum lengths are measured in extended grapheme clusters
//! (the closest standard approximation of user-perceived characters), not
//! UTF-8 bytes, Unicode scalar values, or UTF-16 code units.

use unicode_segmentation::UnicodeSegmentation;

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
