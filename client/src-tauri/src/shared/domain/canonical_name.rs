use caseless::Caseless;
use unicode_normalization::UnicodeNormalization;

pub fn canonical_name_key(name_text: &str) -> String {
    name_text.chars().nfd().default_case_fold().nfd().collect()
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
