//! Validated identifiers for SQLite statements.

/// A validated SQLite identifier matching `[a-z_][a-z0-9_]*`.
///
/// This type is for SQL identifiers only, never URLs or route segments.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
pub struct SqliteIdentifier(&'static str);

impl SqliteIdentifier {
    /// Validates a lowercase ASCII identifier; invalid constants fail at compile
    /// time.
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

    /// Exposes the validated text for quoting in SQL statements.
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
