//! Strongly typed UUID aliases shared by domain features.

use newtype_uuid_macros::impl_typed_uuid_kinds;

impl_typed_uuid_kinds! {
    kinds = {
        Project = {
            alias = IdOfProject,
            tag = "project",
        },
        Prototype = {
            alias = IdOfPrototype,
            tag = "prototype",
        },
    },
}

#[cfg(test)]
mod tests {
    use std::str::FromStr;

    use super::{IdOfProject, IdOfPrototype};

    #[test]
    fn generates_and_round_trips_a_uuid() {
        let id = IdOfProject::new_v4();
        let encoded = id.to_string();
        let decoded = IdOfProject::from_str(&encoded).expect("valid UUID");

        assert_eq!(decoded, id);
    }

    #[test]
    fn prototype_ids_are_distinct_from_project_ids() {
        let project_id = IdOfProject::new_v4();
        let prototype_id = IdOfPrototype::new_v4();

        assert_ne!(project_id.to_string(), prototype_id.to_string());
    }

    #[test]
    fn generates_distinct_ids() {
        assert_ne!(IdOfProject::new_v4(), IdOfProject::new_v4());
    }
}
