//! Strongly typed UUID identifiers shared by domain features.
//!
//! Add each new aggregate/entity identifier here rather than creating a
//! feature-specific UUID wrapper. The generated aliases remain distinct Rust
//! types, so a `PrototypeId` cannot accidentally be passed where a
//! `IdOfProject` is expected.

use newtype_uuid_macros::impl_typed_uuid_kinds;

impl_typed_uuid_kinds! {
    kinds = {
        Project = {
            alias = IdOfProject,
            tag = "project",
        },
    },
}

#[cfg(test)]
mod tests {
    use std::str::FromStr;

    use super::IdOfProject;

    #[test]
    fn generates_and_round_trips_a_uuid() {
        let id = IdOfProject::new_v4();
        let encoded = id.to_string();
        let decoded = IdOfProject::from_str(&encoded).expect("valid UUID");

        assert_eq!(decoded, id);
    }

    #[test]
    fn generates_distinct_ids() {
        assert_ne!(IdOfProject::new_v4(), IdOfProject::new_v4());
    }
}
