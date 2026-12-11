use serde::{Deserialize, Serialize};
use specta::Type;

use super::{
    model::{ConfigurationOfSimulation, Simulation, StatusOfSimulation, Trial},
    operations::{
        AssignmentRequestedByUser, RequestToCreateSimulation as RequestToCreateSimulationDomain,
        SimulationWithAncestry,
    },
};

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct LudiiAgentsForGame {
    pub count_of_players: u32,
    pub registered_agent_names: Vec<String>,
}

#[derive(Debug, Clone, Deserialize, Type)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct RequestToUpdateSimulationAnnotations {
    pub id: String,
    pub name: String,
    pub notes: String,
}

#[derive(Debug, Clone, Deserialize, Type)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct RequestToCreateSimulation {
    pub id_of_variant: String,
    pub name: String,
    pub notes: String,
    pub count_of_trials_requested: u32,
    pub max_turns_per_player: Option<u32>,
    pub assignments: Vec<AssignmentOfAgentForSimulation>,
}

#[derive(Debug, Clone, Deserialize, Type)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct AssignmentOfAgentForSimulation {
    pub number_of_player: u32,
    pub registered_agent_name: String,
    pub max_seconds_per_move: Option<f64>,
    pub max_iterations_per_move: Option<u32>,
    pub max_search_depth_per_move: Option<u32>,
    pub leniency: Option<f64>,
    /// Arbitrary Ludii-specific parameters are supplied as a JSON object string.
    pub parameters_json: Option<String>,
}

impl TryFrom<RequestToCreateSimulation> for RequestToCreateSimulationDomain {
    type Error = String;

    fn try_from(request: RequestToCreateSimulation) -> Result<Self, Self::Error> {
        let assignments = request
            .assignments
            .into_iter()
            .map(|assignment| {
                let parameters = match assignment.parameters_json {
                    Some(json) => serde_json::from_str(&json)
                        .map_err(|error| format!("Invalid agent parameters JSON: {error}"))?,
                    None => serde_json::json!({}),
                };
                Ok(AssignmentRequestedByUser {
                    number_of_player: assignment.number_of_player,
                    registered_agent_name: assignment.registered_agent_name,
                    configuration: super::model::ConfigurationOfAgent {
                        max_seconds_per_move: assignment.max_seconds_per_move,
                        max_iterations_per_move: assignment.max_iterations_per_move,
                        max_search_depth_per_move: assignment.max_search_depth_per_move,
                        leniency: assignment.leniency,
                        parameters,
                    },
                })
            })
            .collect::<Result<Vec<_>, String>>()?;

        Ok(RequestToCreateSimulationDomain {
            id_of_variant: request
                .id_of_variant
                .parse()
                .map_err(|_| "Invalid variant identifier.".to_owned())?,
            name: request.name,
            notes: request.notes,
            count_of_trials_requested: request.count_of_trials_requested,
            max_turns_per_player: request.max_turns_per_player,
            assignments,
        })
    }
}

macro_rules! define_response_of_simulation_snapshot {
    ($name:ident) => {
        #[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
        #[serde(rename_all = "camelCase")]
        pub struct $name {
            pub id: String,
            pub id_of_variant: String,
            pub name: String,
            pub notes: String,
            pub status: StatusOfSimulation,
            pub fingerprint_of_configuration: String,
            pub count_of_trials_requested: u32,
            pub configuration_json: String,
            pub message_of_failure: Option<String>,
            pub created_at: String,
            pub updated_at: String,
            pub started_at: Option<String>,
            pub finished_at: Option<String>,
        }

        impl TryFrom<Simulation> for $name {
            type Error = serde_json::Error;

            fn try_from(simulation: Simulation) -> Result<Self, Self::Error> {
                Ok(Self {
                    id: simulation.id().to_string(),
                    id_of_variant: simulation.configuration().variant.id.to_string(),
                    name: simulation.name().to_string(),
                    notes: simulation.notes().to_string(),
                    status: simulation.status(),
                    fingerprint_of_configuration: simulation
                        .fingerprint_of_configuration()
                        .0
                        .clone(),
                    count_of_trials_requested: simulation.configuration().count_of_trials_requested,
                    configuration_json: serialize_configuration_for_frontend(
                        simulation.configuration(),
                    )?,
                    message_of_failure: simulation.message_of_failure().map(str::to_owned),
                    created_at: simulation.created_at().to_owned(),
                    updated_at: simulation.updated_at().to_owned(),
                    started_at: simulation.started_at().map(str::to_owned),
                    finished_at: simulation.finished_at().map(str::to_owned),
                })
            }
        }
    };
}

// The same snapshot shape is intentionally named for each operation/context that owns it.
define_response_of_simulation_snapshot!(ResponseOfSimulationCreation);
define_response_of_simulation_snapshot!(ResponseOfSimulationUpdate);
define_response_of_simulation_snapshot!(ResponseOfSimulationLifecycle);
define_response_of_simulation_snapshot!(SimulationInVariantList);

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct ResponseOfSimulationDetails {
    pub id: String,
    pub id_of_project: String,
    pub id_of_prototype: String,
    pub id_of_variant: String,
    pub name: String,
    pub notes: String,
    pub status: StatusOfSimulation,
    pub fingerprint_of_configuration: String,
    pub count_of_trials_requested: u32,
    pub configuration_json: String,
    pub message_of_failure: Option<String>,
    pub created_at: String,
    pub updated_at: String,
    pub started_at: Option<String>,
    pub finished_at: Option<String>,
}

impl TryFrom<SimulationWithAncestry> for ResponseOfSimulationDetails {
    type Error = serde_json::Error;

    fn try_from(details: SimulationWithAncestry) -> Result<Self, Self::Error> {
        let snapshot = ResponseOfSimulationCreation::try_from(details.simulation)?;
        Ok(Self {
            id: snapshot.id,
            id_of_project: details.id_of_project.to_string(),
            id_of_prototype: details.id_of_prototype.to_string(),
            id_of_variant: snapshot.id_of_variant,
            name: snapshot.name,
            notes: snapshot.notes,
            status: snapshot.status,
            fingerprint_of_configuration: snapshot.fingerprint_of_configuration,
            count_of_trials_requested: snapshot.count_of_trials_requested,
            configuration_json: snapshot.configuration_json,
            message_of_failure: snapshot.message_of_failure,
            created_at: snapshot.created_at,
            updated_at: snapshot.updated_at,
            started_at: snapshot.started_at,
            finished_at: snapshot.finished_at,
        })
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct SimulationInQueue {
    pub queue_position: u32,
    pub simulation: ResponseOfSimulationDetails,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct ResponseOfSimulationQueueStatus {
    pub id_of_active_simulation: Option<String>,
    pub count_of_queued_simulations: u32,
    pub count_of_leased_workers: u32,
    pub worker_pool_capacity: u32,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct TrialInSimulationList {
    pub id: String,
    pub id_of_simulation: String,
    pub number: u32,
    pub status: String,
    pub termination_reason: Option<String>,
    pub result_json: Option<String>,
    pub message_of_failure: Option<String>,
    pub created_at: String,
    pub started_at: Option<String>,
    pub finished_at: Option<String>,
}

impl TryFrom<Trial> for TrialInSimulationList {
    type Error = serde_json::Error;

    fn try_from(trial: Trial) -> Result<Self, Self::Error> {
        Ok(Self {
            id: trial.id().to_string(),
            id_of_simulation: trial.id_of_simulation().to_string(),
            number: trial.number(),
            status: format!("{:?}", trial.status()).to_lower_camel_case(),
            termination_reason: trial
                .termination_reason()
                .map(|reason| format!("{reason:?}").to_lower_camel_case()),
            result_json: trial.result().map(serde_json::to_string).transpose()?,
            message_of_failure: trial.message_of_failure().map(str::to_owned),
            created_at: trial.created_at().to_owned(),
            started_at: trial.started_at().map(str::to_owned),
            finished_at: trial.finished_at().map(str::to_owned),
        })
    }
}

#[derive(Debug, Clone, PartialEq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct PlayerStatisticsInSimulationSummary {
    pub number_of_player: u32,
    pub count_of_completed_trials: u32,
    pub count_of_wins: u32,
    pub count_of_first_places: u32,
    pub average_rank: Option<f64>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct ResponseOfSimulationSummary {
    pub count_of_trials_requested: u32,
    pub count_of_pending_trials: u32,
    pub count_of_running_trials: u32,
    pub count_of_completed_trials: u32,
    pub count_of_truncated_trials: u32,
    pub count_of_cancelled_trials: u32,
    pub count_of_failed_trials: u32,
    pub count_of_skipped_trials: u32,
    pub count_of_trials_without_unique_winner: u32,
    pub average_duration_in_milliseconds: Option<f64>,
    pub average_count_of_moves: Option<f64>,
    pub players: Vec<PlayerStatisticsInSimulationSummary>,
}

impl From<super::operations::SummaryOfSimulation> for ResponseOfSimulationSummary {
    fn from(summary: super::operations::SummaryOfSimulation) -> Self {
        Self {
            count_of_trials_requested: summary.count_of_trials_requested,
            count_of_pending_trials: summary.count_of_pending_trials,
            count_of_running_trials: summary.count_of_running_trials,
            count_of_completed_trials: summary.count_of_completed_trials,
            count_of_truncated_trials: summary.count_of_truncated_trials,
            count_of_cancelled_trials: summary.count_of_cancelled_trials,
            count_of_failed_trials: summary.count_of_failed_trials,
            count_of_skipped_trials: summary.count_of_skipped_trials,
            count_of_trials_without_unique_winner: summary.count_of_trials_without_unique_winner,
            average_duration_in_milliseconds: summary.average_duration_in_milliseconds,
            average_count_of_moves: summary.average_count_of_moves,
            players: summary
                .players
                .into_iter()
                .map(|player| PlayerStatisticsInSimulationSummary {
                    number_of_player: player.number_of_player,
                    count_of_completed_trials: player.count_of_completed_trials,
                    count_of_wins: player.count_of_wins,
                    count_of_first_places: player.count_of_first_places,
                    average_rank: player.average_rank,
                })
                .collect(),
        }
    }
}

/// Serializes the immutable configuration for UI diagnostics without exposing
/// the internal master seed. The seed remains persisted in the trusted backend
/// snapshot and is used only to derive trial seeds.
fn serialize_configuration_for_frontend(
    configuration: &ConfigurationOfSimulation,
) -> Result<String, serde_json::Error> {
    let mut value = serde_json::to_value(configuration)?;
    if let Some(object) = value.as_object_mut() {
        object.remove("masterSeed");
    }
    serde_json::to_string(&value)
}

trait ToLowerCamelCase {
    fn to_lower_camel_case(self) -> String;
}

impl ToLowerCamelCase for String {
    fn to_lower_camel_case(self) -> String {
        let mut characters = self.chars();
        match characters.next() {
            Some(first) => first.to_lowercase().chain(characters).collect(),
            None => String::new(),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::{
        AssignmentOfAgentForSimulation, LudiiAgentsForGame, RequestToCreateSimulation,
        RequestToUpdateSimulationAnnotations, StatusOfSimulation,
    };
    use crate::{
        features::simulations::{
            model::{
                AssessmentOfRandomSource, ConfigurationOfSimulation, SeedabilityOfRandomSource,
                SnapshotOfVariant,
            },
            operations::RequestToCreateSimulation as RequestToCreateSimulationDomain,
        },
        shared::domain::ids::IdOfVariant,
    };

    fn request() -> RequestToCreateSimulation {
        RequestToCreateSimulation {
            id_of_variant: "00000000-0000-4000-8000-000000000001".to_owned(),
            name: "Simulation".to_owned(),
            notes: String::new(),
            count_of_trials_requested: 10,
            max_turns_per_player: None,
            assignments: vec![AssignmentOfAgentForSimulation {
                number_of_player: 1,
                registered_agent_name: "Random".to_owned(),
                max_seconds_per_move: None,
                max_iterations_per_move: None,
                max_search_depth_per_move: None,
                leniency: None,
                parameters_json: Some("{}".to_owned()),
            }],
        }
    }

    #[test]
    fn ludii_agent_discovery_exposes_only_simulation_creation_requirements() {
        let requirements = LudiiAgentsForGame {
            count_of_players: 2,
            registered_agent_names: vec!["Random".to_owned(), "UCT".to_owned()],
        };

        assert_eq!(
            serde_json::to_value(requirements).unwrap(),
            serde_json::json!({
                "countOfPlayers": 2,
                "registeredAgentNames": ["Random", "UCT"]
            })
        );
    }

    #[test]
    fn annotation_update_request_uses_the_operation_specific_contract() {
        let request =
            serde_json::from_value::<RequestToUpdateSimulationAnnotations>(serde_json::json!({
                "id": "00000000-0000-4000-8000-000000000001",
                "name": "Updated simulation",
                "notes": "Updated notes"
            }))
            .unwrap();

        assert_eq!(request.name, "Updated simulation");
        assert_eq!(request.notes, "Updated notes");
    }

    #[test]
    fn simulation_status_uses_stable_camel_case_serialization() {
        assert_eq!(
            serde_json::to_value(StatusOfSimulation::Pausing).unwrap(),
            serde_json::json!("pausing")
        );
    }

    #[test]
    fn create_request_rejects_user_supplied_seed_and_starting_player_rotation() {
        let valid = serde_json::json!({
            "idOfVariant": "00000000-0000-4000-8000-000000000001",
            "name": "Simulation",
            "notes": "",
            "countOfTrialsRequested": 10,
            "maxTurnsPerPlayer": null,
            "assignments": [{
                "numberOfPlayer": 1,
                "registeredAgentName": "Random",
                "maxSecondsPerMove": null,
                "maxIterationsPerMove": null,
                "maxSearchDepthPerMove": null,
                "leniency": null,
                "parametersJson": "{}"
            }]
        });
        let mut with_seed = valid.clone();
        with_seed["seed"] = serde_json::Value::String("42".to_owned());
        assert!(serde_json::from_value::<RequestToCreateSimulation>(with_seed).is_err());

        let mut with_rotation = valid;
        with_rotation["rotateStartingPlayer"] = serde_json::Value::Bool(true);
        assert!(serde_json::from_value::<RequestToCreateSimulation>(with_rotation).is_err());
    }

    #[test]
    fn create_request_parses_optional_agent_parameters_as_json_object() {
        let domain = RequestToCreateSimulationDomain::try_from(request()).unwrap();
        assert!(domain.assignments[0].configuration.parameters.is_object());
    }

    #[test]
    fn diagnostic_configuration_json_does_not_expose_the_internal_master_seed() {
        let configuration = ConfigurationOfSimulation {
            variant: SnapshotOfVariant {
                id: IdOfVariant::new_v4(),
                content_of_source: "(game \"Example\")".to_owned(),
                fingerprint_of_source_content: "source-fingerprint".to_owned(),
                fingerprint: "variant-fingerprint".to_owned(),
                selections: vec![],
            },
            count_of_trials_requested: 1,
            master_seed: i64::MAX,
            max_turns_per_player: None,
            assignments: vec![],
            assessment_of_game_randomness: AssessmentOfRandomSource {
                seedability: SeedabilityOfRandomSource::Guaranteed,
                details: vec![],
            },
            version_of_ludii: "1.3.14".to_owned(),
            version_of_java: "25".to_owned(),
            version_of_trial_seed_derivation: 1,
        };

        let serialized = super::serialize_configuration_for_frontend(&configuration).unwrap();
        let value: serde_json::Value = serde_json::from_str(&serialized).unwrap();
        assert!(value.get("masterSeed").is_none());
        assert!(value.get("countOfTrialsRequested").is_some());
    }
}
