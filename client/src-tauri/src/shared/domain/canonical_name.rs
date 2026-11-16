//! Canonical name keys used for caseless uniqueness comparisons.

use caseless::Caseless;
use unicode_normalization::UnicodeNormalization;

/// Produces a canonical caseless key without changing the display value.
pub fn canonical_name_key(value: &str) -> String {
    value.chars().nfd().default_case_fold().nfd().collect()
}

#[cfg(test)]
mod tests {
    use super::canonical_name_key;

    #[test]
    fn ignores_case() {
        assert_eq!(canonical_name_key("Chess"), canonical_name_key("chess"));
    }

    #[test]
    fn uses_canonical_unicode_equivalence() {
        assert_eq!(
            canonical_name_key("Café"),
            canonical_name_key("Cafe\u{301}")
        );
    }

    #[test]
    fn uses_full_unicode_case_folding() {
        assert_eq!(canonical_name_key("Straße"), canonical_name_key("STRASSE"));
    }
}
