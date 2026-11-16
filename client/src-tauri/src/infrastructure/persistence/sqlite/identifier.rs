#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
pub struct SqliteIdentifier(&'static str);

impl SqliteIdentifier {
    pub const fn new(identifier_text: &'static str) -> Self {
        let identifier_bytes = identifier_text.as_bytes();
        assert!(
            !identifier_bytes.is_empty(),
            "SQLite identifier cannot be empty"
        );

        let first_identifier_byte = identifier_bytes[0];
        assert!(
            (first_identifier_byte >= b'a' && first_identifier_byte <= b'z')
                || first_identifier_byte == b'_',
            "SQLite identifier must begin with a lowercase ASCII letter or underscore"
        );

        let mut identifier_byte_index = 1;
        while identifier_byte_index < identifier_bytes.len() {
            let current_identifier_byte = identifier_bytes[identifier_byte_index];
            assert!(
                (current_identifier_byte >= b'a' && current_identifier_byte <= b'z')
                    || (current_identifier_byte >= b'0' && current_identifier_byte <= b'9')
                    || current_identifier_byte == b'_',
                concat!(
                    "SQLite identifier may contain only lowercase ASCII letters, ",
                    "digits, and underscores"
                )
            );
            identifier_byte_index += 1;
        }

        Self(identifier_text)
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
        for unsafe_identifier in [
            "",
            "Projects",
            "project/items",
            "1projects",
            "project-name",
            "projects; DROP TABLE projects",
        ] {
            assert!(
                std::panic::catch_unwind(|| SqliteIdentifier::new(unsafe_identifier)).is_err(),
                "{unsafe_identifier:?} should not be accepted as an SQLite identifier"
            );
        }
    }
}
