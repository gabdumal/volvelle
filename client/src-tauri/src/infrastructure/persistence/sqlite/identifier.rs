//! Validated identifiers for SQLite statements.

/// A lowercase ASCII identifier safe to interpolate in an SQLite identifier
/// position, such as a table name.
///
/// Accepted values match `[a-z_][a-z0-9_]*`. This type is intentionally
/// SQLite-specific; it must not be used for URLs or frontend route segments.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
pub struct SqliteIdentifier(&'static str);

impl SqliteIdentifier {
    /// Creates an identifier after validating its characters.
    ///
    /// When called from a constant definition, validation happens at compile time.
    pub const fn new(value: &'static str) -> Self {
        let bytes = value.as_bytes();
        assert!(!bytes.is_empty(), "SQLite identifier cannot be empty");

        let first = bytes[0];
        assert!(
            (first >= b'a' && first <= b'z') || first == b'_',
            "SQLite identifier must begin with a lowercase ASCII letter or underscore"
        );

        let mut index = 1;
        while index < bytes.len() {
            let byte = bytes[index];
            assert!(
                (byte >= b'a' && byte <= b'z') || (byte >= b'0' && byte <= b'9') || byte == b'_',
                "SQLite identifier may contain only lowercase ASCII letters, digits, and underscores"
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
    use super::SqliteIdentifier;

    #[test]
    fn accepts_identifiers_safe_for_sqlite() {
        assert_eq!(
            SqliteIdentifier::new("project_records").as_str(),
            "project_records"
        );
        assert_eq!(SqliteIdentifier::new("projects2").as_str(), "projects2");
    }

    #[test]
    fn rejects_identifiers_that_could_change_sql_syntax() {
        for value in [
            "",
            "Projects",
            "project/items",
            "1projects",
            "project-name",
            "projects; DROP TABLE projects",
        ] {
            assert!(
                std::panic::catch_unwind(|| SqliteIdentifier::new(value)).is_err(),
                "{value:?} should not be accepted as an SQLite identifier"
            );
        }
    }
}
