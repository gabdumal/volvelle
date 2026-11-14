//! Shared naming metadata for user-facing domain entities.

use serde::Serialize;

/// Singular and plural names used in backend messages and frontend labels.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct EntityNames {
    pub singular: &'static str,
    pub plural: &'static str,
}
