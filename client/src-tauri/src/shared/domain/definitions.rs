//! Shared structures for describing domain entities.
//!
//! The generic field record deliberately imposes no field-specific shape.
//! Each feature supplies its own statically typed fields and constraints.

use crate::shared::domain::SafeIdentifier;

/// Singular and plural display names for an entity.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct NameOfEntity {
    pub singular: &'static str,
    pub plural: &'static str,
}

/// Common metadata shared by an entity.
///
/// `F` is the concrete, feature-owned record of fields. It can contain any
/// structure required by that entity without forcing optional properties on
/// every field.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Entity<F> {
    pub name: NameOfEntity,
    pub fields: F,
}

/// Common metadata shared by concrete domain definitions.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct DefinitionsOfDomain<F> {
    pub entity: Entity<F>,
    /// SQL identifier for the entity's table.
    pub table_name: SafeIdentifier,
    /// URL path segment for the entity's routes.
    pub route_name: SafeIdentifier,
}

#[cfg(test)]
mod tests {
    use super::{DefinitionsOfDomain, Entity, NameOfEntity, SafeIdentifier};

    #[test]
    fn accepts_a_concrete_domain_field_record() {
        #[derive(Debug, Clone, Copy, PartialEq, Eq)]
        struct FieldsOfExample {
            value: ExampleValueDefinitions,
        }

        #[derive(Debug, Clone, Copy, PartialEq, Eq)]
        struct ExampleValueDefinitions {
            max_items: usize,
        }

        let definitions = DefinitionsOfDomain {
            entity: Entity {
                name: NameOfEntity {
                    singular: "example",
                    plural: "examples",
                },
                fields: FieldsOfExample {
                    value: ExampleValueDefinitions { max_items: 10 },
                },
            },
            table_name: SafeIdentifier::new("examples"),
            route_name: SafeIdentifier::new("examples"),
        };

        assert_eq!(definitions.entity.fields.value.max_items, 10);
    }
}
