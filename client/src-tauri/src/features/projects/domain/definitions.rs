//! Authoritative definitions for the Project domain.

/// Central definitions for the Project entity and its domain constraints.
pub struct ProjectDefinitions;

impl ProjectDefinitions {
    /// Lowercase singular entity name used in messages and frontend labels.
    pub const ENTITY_NAME_IN_SINGULAR: &'static str = "project";

    /// Lowercase plural entity name used in frontend labels.
    pub const ENTITY_NAME_IN_PLURAL: &'static str = "projects";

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
    fn stores_entity_names_in_lowercase() {
        assert_eq!(ProjectDefinitions::ENTITY_NAME_IN_SINGULAR, "project");
        assert_eq!(ProjectDefinitions::ENTITY_NAME_IN_PLURAL, "projects");
        assert_eq!(
            ProjectDefinitions::ENTITY_NAME_IN_SINGULAR.to_uppercase(),
            "PROJECT"
        );
    }
}
