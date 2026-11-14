use serde::Serialize;

/// Singular and plural labels shared by backend messages and frontend copy.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct NamesOfEntity {
    pub singular: &'static str,
    pub plural: &'static str,
}
