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
        Variant = {
            alias = IdOfVariant,
            tag = "variant",
        },
    },
}

#[cfg(test)]
mod tests {
    use std::str::FromStr;

    use super::{IdOfProject, IdOfPrototype, IdOfVariant};

    #[test]
    fn generates_and_round_trips_a_project_identifier() {
        let id_of_project = IdOfProject::new_v4();
        let parsed_id = IdOfProject::from_str(&id_of_project.to_string()).unwrap();
        assert_eq!(parsed_id, id_of_project);
    }

    #[test]
    fn entity_identifier_kinds_are_distinct_types() {
        let id_of_project = IdOfProject::new_v4();
        let id_of_prototype = IdOfPrototype::new_v4();
        let id_of_variant = IdOfVariant::new_v4();
        assert_ne!(id_of_project.to_string(), id_of_prototype.to_string());
        assert_ne!(id_of_prototype.to_string(), id_of_variant.to_string());
    }
}
