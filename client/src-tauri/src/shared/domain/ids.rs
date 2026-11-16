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
        let id_of_project = IdOfProject::new_v4();
        let serialized_id_of_project = id_of_project.to_string();
        let parsed_id_of_project =
            IdOfProject::from_str(&serialized_id_of_project).expect("valid project identifier");

        assert_eq!(parsed_id_of_project, id_of_project);
    }

    #[test]
    fn ids_of_prototypes_are_distinct_from_ids_of_projects() {
        let id_of_project = IdOfProject::new_v4();
        let id_of_prototype = IdOfPrototype::new_v4();

        assert_ne!(id_of_project.to_string(), id_of_prototype.to_string());
    }

    #[test]
    fn generates_distinct_ids() {
        assert_ne!(IdOfProject::new_v4(), IdOfProject::new_v4());
    }
}
