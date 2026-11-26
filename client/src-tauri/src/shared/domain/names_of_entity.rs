use serde::Serialize;
use specta::Type;

/// User-facing singular and plural names for a domain concept.
/// Keep these values centralized so messages and frontend abstractions
/// use consistent terminology.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct NamesOfEntity {
    pub singular: &'static str,
    pub plural: &'static str,
    /// The article used before the singular name ("a" or "an"), chosen by sound.
    pub indefinite_article: &'static str,
}
