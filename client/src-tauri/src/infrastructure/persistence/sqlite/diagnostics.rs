pub(crate) fn operation_failure_message(diagnostic: impl AsRef<str>) -> String {
    diagnostic
        .as_ref()
        .trim_end_matches(['.', '!', '?'])
        .to_owned()
        + "."
}

#[cfg(test)]
mod tests {
    use super::operation_failure_message;

    #[test]
    fn normalizes_operation_failure_punctuation() {
        assert_eq!(
            operation_failure_message("Database is unavailable"),
            "Database is unavailable."
        );
        assert_eq!(
            operation_failure_message("Database is unavailable!"),
            "Database is unavailable."
        );
        assert_eq!(
            operation_failure_message("Database is unavailable..."),
            "Database is unavailable."
        );
    }
}
