use std::{fmt, str::FromStr};

use uuid::Uuid;

/// Stable identity of a [`Project`](super::Project).
///
/// Project IDs are generated as UUID v4 values. They are independent of the
/// local SQLite database, so they remain stable when a project is exported
/// and restored on another computer.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
pub struct ProjectId(Uuid);

impl ProjectId {
    /// Generates a new, globally unique project identifier.
    pub fn new() -> Self {
        Self(Uuid::new_v4())
    }

    /// Wraps an existing UUID, for example when restoring a project from
    /// persistent storage.
    pub const fn from_uuid(value: Uuid) -> Self {
        Self(value)
    }

    /// Returns the underlying UUID by reference.
    pub const fn as_uuid(&self) -> &Uuid {
        &self.0
    }

    /// Parses a project identifier from its textual UUID representation.
    pub fn parse(value: &str) -> Result<Self, uuid::Error> {
        Uuid::parse_str(value).map(Self)
    }
}

impl fmt::Display for ProjectId {
    fn fmt(&self, formatter: &mut fmt::Formatter<'_>) -> fmt::Result {
        self.0.fmt(formatter)
    }
}

impl FromStr for ProjectId {
    type Err = uuid::Error;

    fn from_str(value: &str) -> Result<Self, Self::Err> {
        Self::parse(value)
    }
}

#[cfg(test)]
mod tests {
    use super::ProjectId;

    #[test]
    fn generates_distinct_ids() {
        let first = ProjectId::new();
        let second = ProjectId::new();

        assert_ne!(first, second);
    }

    #[test]
    fn displays_and_parses_id() {
        let original = ProjectId::new();
        let encoded = original.to_string();
        let parsed: ProjectId = encoded.parse().expect("valid project ID");

        assert_eq!(parsed, original);
    }
}
