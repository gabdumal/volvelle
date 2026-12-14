use std::str::FromStr;

/// Parses a typed entity identifier while letting the owning feature choose its
/// public command error. The UUID/newtype parsing policy remains centralized.
pub(crate) fn parse_typed_id<T, E>(value: &str, invalid_id: impl FnOnce() -> E) -> Result<T, E>
where
    T: FromStr,
{
    value.parse::<T>().map_err(|_| invalid_id())
}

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
        Option = {
            alias = IdOfOption,
            tag = "option",
        },
        OptionItem = {
            alias = IdOfOptionItem,
            tag = "option_item",
        },
        OriginDefinition = {
            alias = IdOfOriginDefinition,
            tag = "origin_definition",
        },
        Simulation = {
            alias = IdOfSimulation,
            tag = "simulation",
        },
        Trial = {
            alias = IdOfTrial,
            tag = "trial",
        },
        TrialAttempt = {
            alias = IdOfTrialAttempt,
            tag = "trial_attempt",
        },
        RuntimeInstance = {
            alias = IdOfRuntimeInstance,
            tag = "runtime_instance",
        },
    },
}

#[cfg(test)]
mod tests {
    use std::str::FromStr;

    use super::{
        IdOfProject, IdOfPrototype, IdOfRuntimeInstance, IdOfSimulation, IdOfTrial,
        IdOfTrialAttempt, IdOfVariant,
    };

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
        let id_of_simulation = IdOfSimulation::new_v4();
        let id_of_trial = IdOfTrial::new_v4();
        let id_of_trial_attempt = IdOfTrialAttempt::new_v4();
        let id_of_runtime_instance = IdOfRuntimeInstance::new_v4();
        assert_ne!(id_of_project.to_string(), id_of_prototype.to_string());
        assert_ne!(id_of_prototype.to_string(), id_of_variant.to_string());
        assert_ne!(id_of_variant.to_string(), id_of_simulation.to_string());
        assert_ne!(id_of_simulation.to_string(), id_of_trial.to_string());
        assert_ne!(id_of_trial.to_string(), id_of_trial_attempt.to_string());
        assert_ne!(
            id_of_trial_attempt.to_string(),
            id_of_runtime_instance.to_string()
        );
    }

    #[test]
    fn typed_identifiers_round_trip_through_serde() {
        let id_of_variant = IdOfVariant::new_v4();
        let id_of_simulation = IdOfSimulation::new_v4();
        let id_of_trial = IdOfTrial::new_v4();
        let id_of_runtime_instance = IdOfRuntimeInstance::new_v4();

        let serialized_variant = serde_json::to_string(&id_of_variant).unwrap();
        let serialized_simulation = serde_json::to_string(&id_of_simulation).unwrap();
        let serialized_trial = serde_json::to_string(&id_of_trial).unwrap();
        let serialized_runtime_instance = serde_json::to_string(&id_of_runtime_instance).unwrap();

        assert_eq!(
            serde_json::from_str::<IdOfVariant>(&serialized_variant).unwrap(),
            id_of_variant
        );
        assert_eq!(
            serde_json::from_str::<IdOfSimulation>(&serialized_simulation).unwrap(),
            id_of_simulation
        );
        assert_eq!(
            serde_json::from_str::<IdOfTrial>(&serialized_trial).unwrap(),
            id_of_trial
        );
        assert_eq!(
            serde_json::from_str::<IdOfRuntimeInstance>(&serialized_runtime_instance).unwrap(),
            id_of_runtime_instance
        );
    }
}
