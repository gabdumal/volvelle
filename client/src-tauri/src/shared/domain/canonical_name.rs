use caseless::Caseless;
use unicode_normalization::UnicodeNormalization;

/// Produces a stable key for case-insensitive, canonically equivalent names.
/// The original user-facing name is retained separately.
pub fn key_of_canonical_name(name: &str) -> String {
    name.chars().nfd().default_case_fold().nfd().collect()
}

#[cfg(test)]
mod tests {
    use super::key_of_canonical_name;

    #[test]
    fn ignores_case() {
        assert_eq!(
            key_of_canonical_name("Chess"),
            key_of_canonical_name("chess")
        );
    }

    #[test]
    fn handles_canonical_unicode_equivalence() {
        assert_eq!(
            key_of_canonical_name("Café"),
            key_of_canonical_name("Cafe\u{301}")
        );
    }

    #[test]
    fn uses_full_unicode_case_folding() {
        assert_eq!(
            key_of_canonical_name("Straße"),
            key_of_canonical_name("STRASSE")
        );
    }
}
