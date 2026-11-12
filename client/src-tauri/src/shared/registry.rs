//! Cross-layer registry primitives for consistent entity configuration.
//!
//! Feature-owned records use these types to keep naming, field metadata,
//! persistence identifiers, routes, and generated frontend definitions in one
//! statically typed place without moving those concerns into the domain model.

pub mod safe_identifier;
pub mod typescript_exporter;

pub use safe_identifier::SafeIdentifier;

use serde::Serialize;

/// Singular and plural display names for an entity.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
pub struct NameOfEntity {
    pub singular: &'static str,
    pub plural: &'static str,
}

/// Cross-layer metadata describing an entity and its feature-owned fields.
///
/// `F` is the concrete, feature-owned record of fields. It can contain any
/// serializable structure required by that entity without forcing optional
/// properties on every field.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
pub struct EntityDefinition<F> {
    pub name: NameOfEntity,
    pub fields: F,
}

/// Complete registry entry for an entity across application layers.
///
/// `table_name` is consumed by persistence adapters and `route_name` by
/// interface/routing code. Both are represented as validated identifiers so
/// each layer can use the same authoritative configuration safely.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DefinitionsOfDomain<F> {
    pub entity: EntityDefinition<F>,
    pub table_name: SafeIdentifier,
    pub route_name: SafeIdentifier,
}
