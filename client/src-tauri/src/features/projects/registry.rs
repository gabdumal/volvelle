//! Authoritative cross-layer registry entry for the Project entity.
//!
//! Domain, application, infrastructure, interface, and generated frontend
//! code consume this definition so they share the same field names and limits.

use serde::Serialize;

use crate::shared::registry::{
    DefinitionsOfDomain, EntityDefinition, NameOfEntity, SafeIdentifier,
};

/// Constraints and HTML `name` attribute for the Project name input.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DefinitionsOfNameOfProject {
    /// HTML `name` attribute used by the input and form-error mapping.
    pub name: &'static str,
    pub min_graphemes: usize,
    pub max_graphemes: usize,
}

/// Constraints and HTML `name` attribute for the Project description input.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DefinitionsOfDescriptionOfProject {
    /// HTML `name` attribute used by the input and form-error mapping.
    pub name: &'static str,
    pub max_graphemes: usize,
}

/// The concrete field record for Project.
///
/// Each field has its own structure, so fields do not need to share a fixed
/// set of optional properties.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
pub struct FieldsOfProject {
    pub name: DefinitionsOfNameOfProject,
    pub description: DefinitionsOfDescriptionOfProject,
}

/// The common registry record specialized for Project.
pub type DefinitionsOfProject = DefinitionsOfDomain<FieldsOfProject>;

/// The single authoritative cross-layer registry entry for Project.
pub const DEFINITIONS_OF_PROJECT: DefinitionsOfProject = DefinitionsOfDomain {
    entity: EntityDefinition {
        name: NameOfEntity {
            singular: "project",
            plural: "projects",
        },
        fields: FieldsOfProject {
            name: DefinitionsOfNameOfProject {
                name: "name",
                min_graphemes: 1,
                max_graphemes: 120,
            },
            description: DefinitionsOfDescriptionOfProject {
                name: "description",
                max_graphemes: 4_000,
            },
        },
    },
    table_name: SafeIdentifier::new("projects"),
    route_name: SafeIdentifier::new("projects"),
};

#[cfg(test)]
mod tests {
    use std::fs;

    use crate::shared::registry::typescript_exporter::write_typescript_definitions;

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
    fn keeps_html_input_names_and_field_constraints_inside_the_registry_entry() {
        assert_eq!(DEFINITIONS_OF_PROJECT.entity.fields.name.name, "name");
        assert_eq!(
            DEFINITIONS_OF_PROJECT.entity.fields.description.name,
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

    #[test]
    fn exports_the_complete_project_registry_as_expected_typescript() {
        let directory = tempfile::tempdir().expect("temporary directory");
        let output = directory.path().join("definitions-of-domain.ts");

        write_typescript_definitions(
            &output,
            "definitionsOfProjectDomain",
            &DEFINITIONS_OF_PROJECT,
        )
        .expect("Project registry should be exported");

        let generated = fs::read_to_string(output).expect("generated file should be readable");
        let expected =
            include_str!("../../../../src/features/projects/lib/definitions-of-domain.ts");

        assert_eq!(generated, expected);
    }
}
