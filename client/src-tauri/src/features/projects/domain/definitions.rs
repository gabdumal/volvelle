//! Authoritative, statically defined constraints and identifiers for Project.

use crate::shared::domain::{DefinitionsOfDomain, Entity, NameOfEntity, SafeIdentifier};

/// Constraints specific to a Project name.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct DefinitionsOfProjectName {
    /// Stable field key used by command errors and frontend form mapping.
    pub field_name: &'static str,
    pub min_graphemes: usize,
    pub max_graphemes: usize,
}

/// Constraints specific to a Project description.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct DefinitionsOfProjectDescription {
    /// Stable field key used by command errors and frontend form mapping.
    pub field_name: &'static str,
    pub max_graphemes: usize,
}

/// The concrete field record for Project.
///
/// Each field has its own structure, so fields do not need to share a fixed
/// set of optional properties.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct FieldsOfProject {
    pub name: DefinitionsOfProjectName,
    pub description: DefinitionsOfProjectDescription,
}

/// The common domain-definition record specialized for Project.
pub type DefinitionsOfProject = DefinitionsOfDomain<FieldsOfProject>;

/// The single authoritative definition for the Project domain.
///
/// Display names are lowercase. `table_name` and `route_name` are separate
/// technical identifiers, even though they currently have the same value.
pub const DEFINITIONS_OF_PROJECT: DefinitionsOfProject = DefinitionsOfDomain {
    entity: Entity {
        name: NameOfEntity {
            singular: "project",
            plural: "projects",
        },
        fields: FieldsOfProject {
            name: DefinitionsOfProjectName {
                field_name: "name",
                min_graphemes: 1,
                max_graphemes: 120,
            },
            description: DefinitionsOfProjectDescription {
                field_name: "description",
                max_graphemes: 4_000,
            },
        },
    },
    table_name: SafeIdentifier::new("projects"),
    route_name: SafeIdentifier::new("projects"),
};

#[cfg(test)]
mod tests {
    use super::DEFINITIONS_OF_PROJECT;

    #[test]
    fn table_and_route_names_are_safe_identifiers() {
        assert_eq!(DEFINITIONS_OF_PROJECT.table_name.as_str(), "projects");
        assert_eq!(DEFINITIONS_OF_PROJECT.route_name.as_str(), "projects");
    }

    #[test]
    fn stores_entity_display_names_in_lowercase() {
        assert_eq!(DEFINITIONS_OF_PROJECT.entity.name.singular, "project");
        assert_eq!(DEFINITIONS_OF_PROJECT.entity.name.plural, "projects");
        assert_eq!(
            DEFINITIONS_OF_PROJECT.entity.name.singular.to_uppercase(),
            "PROJECT"
        );
    }

    #[test]
    fn keeps_field_constraints_inside_the_project_definition() {
        assert_eq!(DEFINITIONS_OF_PROJECT.entity.fields.name.field_name, "name");
        assert_eq!(
            DEFINITIONS_OF_PROJECT.entity.fields.description.field_name,
            "description"
        );
        assert_eq!(DEFINITIONS_OF_PROJECT.entity.fields.name.min_graphemes, 1);
        assert_eq!(DEFINITIONS_OF_PROJECT.entity.fields.name.max_graphemes, 120);
        assert_eq!(
            DEFINITIONS_OF_PROJECT
                .entity
                .fields
                .description
                .max_graphemes,
            4_000
        );
    }
}
