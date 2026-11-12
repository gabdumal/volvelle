//! Authoritative definitions for the Project domain.

/// Description of the name of an entity in singular and plural forms.
pub struct EntityName {
    pub singular: &'static str,
    pub plural: &'static str,
}

/// Definitions associated to a field.
pub struct FieldDefinition {
    pub name: &'static str,
    pub min_graphemes: Option<usize>,
    pub max_graphemes: Option<usize>,
}

pub struct ProjectFields {
    pub name: FieldDefinition,
    pub description: FieldDefinition,
}

pub struct EntityDefinition<N, F> {
    pub name: N,
    pub fields: F,
}

static PROJECT_ENTITY: EntityDefinition<EntityName, ProjectFields> = EntityDefinition {
    name: EntityName {
        // Lowercase singular entity name used in messages and frontend labels.
        singular: "project",
        // Lowercase plural entity name used in frontend labels.
        plural: "projects",
    },
    fields: ProjectFields {
        name: FieldDefinition {
            name: "name",
            min_graphemes: Some(1),
            max_graphemes: Some(120),
        },
        description: FieldDefinition {
            name: "description",
            min_graphemes: None,
            max_graphemes: Some(4_000),
        },
    },
};

pub const MAX_NAME_GRAPHEMES: usize = ProjectDefinitions::ENTITY
    .fields
    .name
    .max_graphemes
    .expect("project name must have a maximum length");

pub const MAX_DESCRIPTION_GRAPHEMES: usize = ProjectDefinitions::ENTITY
    .fields
    .description
    .max_graphemes
    .expect("project description must have a maximum length");

/// Central definitions for the Project entity and its domain constraints.
pub struct ProjectDefinitions;

impl ProjectDefinitions {
    pub const ENTITY: &'static EntityDefinition<EntityName, ProjectFields> = &PROJECT_ENTITY;

    /// Stable, SQL-safe SQLite table identifier for this entity.
    pub const TABLE_NAME: &'static str = "projects";

    /// Stable, URL-safe route segment for this entity.
    pub const ROUTE_NAME: &'static str = "projects";
}

#[cfg(test)]
mod tests {
    use super::ProjectDefinitions;

    #[test]
    fn entity_table_and_route_names_are_safe() {
        for name in [
            ProjectDefinitions::TABLE_NAME,
            ProjectDefinitions::ROUTE_NAME,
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
        assert_eq!(ProjectDefinitions::ENTITY.name.singular, "project");
        assert_eq!(ProjectDefinitions::ENTITY.name.plural, "projects");
        assert_eq!(
            ProjectDefinitions::ENTITY.name.singular.to_uppercase(),
            "PROJECT"
        );
    }
}
