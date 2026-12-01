use serde::{Deserialize, Serialize};
use specta::Type;

use super::{
    model::{ConfigurationOfSimulation, Simulation, Trial},
    operations::{
        AssignmentRequestedByUser, RequestToCreateSimulation as RequestToCreateSimulationDomain,
    },
};

#[derive(Debug, Clone, Deserialize, Type)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct RequestToCreateSimulation {
    pub id_of_variant: String,
    pub name: String,
    pub notes: String,
    pub count_of_trials_requested: u32,
    /// Decimal string to preserve all signed 64-bit seed values in JavaScript.
    pub seed: String,
    pub max_turns_per_player: Option<u32>,
    pub rotate_starting_player: bool,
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
            seed: request.seed.parse::<i64>().map_err(|_| {
                "Seed must be a decimal integer within the signed 64-bit range.".to_owned()
            })?,
            max_turns_per_player: request.max_turns_per_player,
            rotate_starting_player: request.rotate_starting_player,
            assignments,
        })
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct DtoOfSimulation {
    pub id: String,
    pub id_of_variant: String,
    pub name: String,
    pub notes: String,
    pub status: String,
    pub reproducibility: String,
    /// Decimal string to avoid JavaScript number precision loss.
    pub seed: String,
    pub fingerprint_of_configuration: String,
    pub count_of_trials_requested: u32,
    pub configuration_json: String,
    pub message_of_failure: Option<String>,
    pub created_at: String,
    pub updated_at: String,
    pub started_at: Option<String>,
    pub finished_at: Option<String>,
}

impl TryFrom<Simulation> for DtoOfSimulation {
    type Error = serde_json::Error;

    fn try_from(simulation: Simulation) -> Result<Self, Self::Error> {
        Ok(Self {
            id: simulation.id().to_string(),
            id_of_variant: simulation.configuration().variant.id.to_string(),
            name: simulation.name().to_string(),
            notes: simulation.notes().to_string(),
            status: format!("{:?}", simulation.status()).to_lower_camel_case(),
            reproducibility: format!("{:?}", simulation.reproducibility()).to_lower_camel_case(),
            seed: simulation.configuration().seed.to_string(),
            fingerprint_of_configuration: simulation.fingerprint_of_configuration().0.clone(),
            count_of_trials_requested: simulation.configuration().count_of_trials_requested,
            configuration_json: serialize_configuration_for_frontend(simulation.configuration())?,
            message_of_failure: simulation.message_of_failure().map(str::to_owned),
            created_at: simulation.created_at().to_owned(),
            updated_at: simulation.updated_at().to_owned(),
            started_at: simulation.started_at().map(str::to_owned),
            finished_at: simulation.finished_at().map(str::to_owned),
        })
    }
}

/// Serializes the immutable configuration using a decimal string for its signed
/// 64-bit seed, so a frontend JSON.parse() cannot silently lose integer precision.
fn serialize_configuration_for_frontend(
    configuration: &ConfigurationOfSimulation,
) -> Result<String, serde_json::Error> {
    let mut value = serde_json::to_value(configuration)?;
    if let Some(object) = value.as_object_mut() {
        object.insert(
            "seed".to_owned(),
            serde_json::Value::String(configuration.seed.to_string()),
        );
    }
    serde_json::to_string(&value)
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct DtoOfTrial {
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

impl TryFrom<Trial> for DtoOfTrial {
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
pub struct DtoOfStatisticsOfPlayerInSimulation {
    pub number_of_player: u32,
    pub count_of_completed_trials: u32,
    pub count_of_wins: u32,
    pub count_of_first_places: u32,
    pub average_rank: Option<f64>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct DtoOfSummaryOfSimulation {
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
    pub players: Vec<DtoOfStatisticsOfPlayerInSimulation>,
}

impl From<super::operations::SummaryOfSimulation> for DtoOfSummaryOfSimulation {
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
                .map(|player| DtoOfStatisticsOfPlayerInSimulation {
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
    use super::{AssignmentOfAgentForSimulation, RequestToCreateSimulation};
    use crate::{
        features::simulations::{
            model::{
                AssessmentOfRandomSource, ConfigurationOfSimulation, SeedabilityOfRandomSource,
                SnapshotOfVariant,
            },
            operations::RequestToCreateSimulation as RequestToCreateSimulationDomain,
        },
        features::variants::model::MetadataOfGame,
        shared::domain::ids::IdOfVariant,
    };

    fn request(seed: impl Into<String>) -> RequestToCreateSimulation {
        RequestToCreateSimulation {
            id_of_variant: "00000000-0000-4000-8000-000000000001".to_owned(),
            name: "Simulation".to_owned(),
            notes: String::new(),
            count_of_trials_requested: 10,
            seed: seed.into(),
            max_turns_per_player: None,
            rotate_starting_player: false,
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
    fn create_request_parses_optional_agent_parameters_as_json_object() {
        let domain = RequestToCreateSimulationDomain::try_from(request("123")).unwrap();
        assert!(domain.assignments[0].configuration.parameters.is_object());
        assert_eq!(domain.seed, 123);
    }

    #[test]
    fn create_request_preserves_the_full_signed_64_bit_seed_range() {
        for seed in [i64::MIN, i64::MAX] {
            let domain = RequestToCreateSimulationDomain::try_from(request(seed.to_string()))
                .expect("valid signed 64-bit seed should be accepted");
            assert_eq!(domain.seed, seed);
        }
    }

    #[test]
    fn configuration_json_encodes_seed_as_a_decimal_string() {
        let configuration = ConfigurationOfSimulation {
            variant: SnapshotOfVariant {
                id: IdOfVariant::new_v4(),
                content_of_source: "(game \"Example\")".to_owned(),
                fingerprint_of_source_content: "source-fingerprint".to_owned(),
                fingerprint: "variant-fingerprint".to_owned(),
                options_in_effect: vec![],
                metadata_of_game: MetadataOfGame::default(),
            },
            count_of_trials_requested: 1,
            seed: i64::MAX,
            max_turns_per_player: None,
            rotate_starting_player: false,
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
        assert_eq!(value["seed"], i64::MAX.to_string());
    }

    #[test]
    fn create_request_rejects_seeds_outside_the_signed_64_bit_range() {
        let result = RequestToCreateSimulationDomain::try_from(request("9223372036854775808"));
        assert!(
            result
                .expect_err("out-of-range seed should be rejected")
                .contains("signed 64-bit range")
        );
    }
}
