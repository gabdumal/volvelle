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

#[cfg(test)]
mod tests {
    use super::grapheme_count;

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
}
