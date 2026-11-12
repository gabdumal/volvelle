use serde::Serialize;

/// A lowercase, ASCII identifier safe to interpolate as an SQLite identifier
/// or a single URL path segment.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize)]
#[serde(transparent)]
pub struct SafeIdentifier(&'static str);

impl SafeIdentifier {
    /// Creates an identifier after validating its characters.
    ///
    /// When called from a constant definition, validation happens at compile time.
    ///
    /// Accepted values match `[a-z_][a-z0-9_]*`.
    pub const fn new(value: &'static str) -> Self {
        let bytes = value.as_bytes();
        assert!(!bytes.is_empty(), "identifier cannot be empty");

        let first = bytes[0];
        assert!(
            (first >= b'a' && first <= b'z') || first == b'_',
            "identifier must begin with a lowercase ASCII letter or underscore"
        );

        let mut index = 1;
        while index < bytes.len() {
            let byte = bytes[index];
            assert!(
                (byte >= b'a' && byte <= b'z') || (byte >= b'0' && byte <= b'9') || byte == b'_',
                "identifier may contain only lowercase ASCII letters, digits, and underscores"
            );
            index += 1;
        }

        Self(value)
    }

    pub const fn as_str(&self) -> &'static str {
        self.0
    }
}

#[cfg(test)]
mod tests {
    use super::SafeIdentifier;

    #[test]
    fn creates_a_safe_identifier() {
        assert_eq!(
            SafeIdentifier::new("project_records").as_str(),
            "project_records"
        );
        assert_eq!(SafeIdentifier::new("projects2").as_str(), "projects2");
    }

    #[test]
    fn rejects_identifiers_that_are_not_safe_for_tables_or_routes() {
        assert!(std::panic::catch_unwind(|| SafeIdentifier::new("Projects")).is_err());
        assert!(std::panic::catch_unwind(|| SafeIdentifier::new("project/items")).is_err());
        assert!(std::panic::catch_unwind(|| SafeIdentifier::new("1projects")).is_err());
        assert!(std::panic::catch_unwind(|| SafeIdentifier::new("project-name")).is_err());
    }
}
