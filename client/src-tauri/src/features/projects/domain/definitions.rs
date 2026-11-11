//! Authoritative definitions for the Project domain.

/// Central definitions for the Project entity and its domain constraints.
pub struct ProjectDefinitions;

impl ProjectDefinitions {
    /// Lowercase singular entity name used in messages and frontend labels.
    pub const ENTITY_NAME_IN_SINGULAR: &'static str = "project";

    /// Lowercase plural entity name used in frontend labels.
    pub const ENTITY_NAME_IN_PLURAL: &'static str = "projects";

    /// Stable, SQL-safe SQLite table identifier for this entity.
    pub const ENTITY_TABLE_NAME: &'static str = "projects";

    /// Stable, URL-safe route segment for this entity.
    pub const ENTITY_ROUTE_NAME: &'static str = "projects";

    /// Minimum number of extended grapheme clusters in the entity name.
    pub const MIN_NAME_GRAPHEMES: usize = 1;

    /// Maximum number of extended grapheme clusters in the entity name.
    pub const MAX_NAME_GRAPHEMES: usize = 120;

    /// Maximum number of extended grapheme clusters in the entity description.
    pub const MAX_DESCRIPTION_GRAPHEMES: usize = 4_000;
}

#[cfg(test)]
mod tests {
    use super::ProjectDefinitions;

    #[test]
    fn entity_table_and_route_names_are_safe() {
        for name in [
            ProjectDefinitions::ENTITY_TABLE_NAME,
            ProjectDefinitions::ENTITY_ROUTE_NAME,
        ] {
            assert!(!name.is_empty());
            assert!(name.bytes().all(|byte| {
                byte.is_ascii_lowercase() || byte.is_ascii_digit() || byte == b'_'
            }));
            assert!(!name.as_bytes()[0].is_ascii_digit());
        }
    }

    #[test]
    fn stores_entity_names_in_lowercase() {
        assert_eq!(ProjectDefinitions::ENTITY_NAME_IN_SINGULAR, "project");
        assert_eq!(ProjectDefinitions::ENTITY_NAME_IN_PLURAL, "projects");
        assert_eq!(
            ProjectDefinitions::ENTITY_NAME_IN_SINGULAR.to_uppercase(),
            "PROJECT"
        );
    }
}
