use serde::{Deserialize, Serialize};
use specta::Type;

use super::{
    model::{ConfigurationOfSimulation, Simulation, StatusOfSimulation},
    operations::{
        AgentParticipantRequestedByUser,
        RequestToCreateSimulation as RequestToCreateSimulationDomain, SimulationWithAncestry,
    },
    persistence::TrialSummary,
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
    pub max_turns_per_player: Option<i32>,
    pub agents: Vec<AgentParticipantForSimulation>,
}

#[derive(Debug, Clone, Deserialize, Type)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct AgentParticipantForSimulation {
    pub number_of_agent: u32,
    pub registered_agent_name: String,
}

impl TryFrom<RequestToCreateSimulation> for RequestToCreateSimulationDomain {
    type Error = String;

    fn try_from(request: RequestToCreateSimulation) -> Result<Self, Self::Error> {
        let agents = request
            .agents
            .into_iter()
            .map(|agent| AgentParticipantRequestedByUser {
                number_of_agent: agent.number_of_agent,
                registered_agent_name: agent.registered_agent_name,
            })
            .collect();

        Ok(RequestToCreateSimulationDomain {
            id_of_variant: request
                .id_of_variant
                .parse()
                .map_err(|_| "Invalid variant identifier.".to_owned())?,
            name: request.name,
            notes: request.notes,
            count_of_trials_requested: request.count_of_trials_requested,
            max_turns_per_player: request.max_turns_per_player,
            agents,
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
    pub count_of_leased_trial_slots: u32,
    pub trial_slot_capacity: u32,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct TrialInSimulationList {
    pub id: String,
    pub id_of_simulation: String,
    pub number: u32,
    pub status: String,
    pub termination_reason: Option<String>,
    pub number_of_winning_player: Option<u32>,
    /// Decimal strings preserve the full u64 range across the JavaScript boundary.
    pub duration_in_milliseconds: Option<String>,
    pub count_of_moves: Option<String>,
    pub message_of_failure: Option<String>,
    pub created_at: String,
    pub started_at: Option<String>,
    pub finished_at: Option<String>,
}

impl From<TrialSummary> for TrialInSimulationList {
    fn from(trial: TrialSummary) -> Self {
        Self {
            id: trial.id.to_string(),
            id_of_simulation: trial.id_of_simulation.to_string(),
            number: trial.number,
            status: format!("{:?}", trial.status).to_lower_camel_case(),
            termination_reason: trial
                .termination_reason
                .map(|reason| format!("{reason:?}").to_lower_camel_case()),
            number_of_winning_player: trial.number_of_winning_player,
            duration_in_milliseconds: trial
                .duration_in_milliseconds
                .map(|value| value.to_string()),
            count_of_moves: trial.count_of_moves.map(|value| value.to_string()),
            message_of_failure: trial.message_of_failure,
            created_at: trial.created_at,
            started_at: trial.started_at,
            finished_at: trial.finished_at,
        }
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
pub struct AgentStatisticsInSimulationSummary {
    pub number_of_agent: u32,
    pub count_of_completed_trials: u32,
    pub count_of_wins: u32,
    pub count_of_first_places: u32,
    pub average_rank: Option<f64>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct ResponseOfSimulationProgress {
    pub count_of_pending_trials: u32,
    pub count_of_running_trials: u32,
    pub count_of_completed_trials: u32,
    pub count_of_truncated_trials: u32,
    pub count_of_cancelled_trials: u32,
    pub count_of_failed_trials: u32,
    pub count_of_skipped_trials: u32,
}

impl From<super::operations::ProgressOfSimulation> for ResponseOfSimulationProgress {
    fn from(progress: super::operations::ProgressOfSimulation) -> Self {
        Self {
            count_of_pending_trials: progress.count_of_pending_trials,
            count_of_running_trials: progress.count_of_running_trials,
            count_of_completed_trials: progress.count_of_completed_trials,
            count_of_truncated_trials: progress.count_of_truncated_trials,
            count_of_cancelled_trials: progress.count_of_cancelled_trials,
            count_of_failed_trials: progress.count_of_failed_trials,
            count_of_skipped_trials: progress.count_of_skipped_trials,
        }
    }
}

#[derive(Debug, Clone, PartialEq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct ResponseOfSimulationSummary {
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
    pub agents: Vec<AgentStatisticsInSimulationSummary>,
}

impl From<super::operations::SummaryOfSimulation> for ResponseOfSimulationSummary {
    fn from(summary: super::operations::SummaryOfSimulation) -> Self {
        Self {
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
            agents: summary
                .agents
                .into_iter()
                .map(|agent| AgentStatisticsInSimulationSummary {
                    number_of_agent: agent.number_of_agent,
                    count_of_completed_trials: agent.count_of_completed_trials,
                    count_of_wins: agent.count_of_wins,
                    count_of_first_places: agent.count_of_first_places,
                    average_rank: agent.average_rank,
                })
                .collect(),
        }
    }
}

/// Serializes the immutable Simulation configuration for UI diagnostics.
fn serialize_configuration_for_frontend(
    configuration: &ConfigurationOfSimulation,
) -> Result<String, serde_json::Error> {
    serde_json::to_string(configuration)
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
        LudiiAgentsForGame, RequestToCreateSimulation, RequestToUpdateSimulationAnnotations,
        StatusOfSimulation, TrialInSimulationList,
    };
    use crate::features::simulations::{
        model::{StatusOfTrial, TerminationReasonOfTrial},
        operations::RequestToCreateSimulation as RequestToCreateSimulationDomain,
        persistence::TrialSummary,
    };
    use crate::shared::domain::ids::{IdOfSimulation, IdOfTrial};

    fn request() -> RequestToCreateSimulation {
        serde_json::from_value(serde_json::json!({
            "idOfVariant": "00000000-0000-4000-8000-000000000001",
            "name": "Simulation",
            "notes": "",
            "countOfTrialsRequested": 10,
            "maxTurnsPerPlayer": null,
            "agents": [{
                "numberOfAgent": 1,
                "registeredAgentName": "Random"
            }]
        }))
        .unwrap()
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
    fn trial_history_preserves_unsigned_metrics_as_decimal_strings() {
        let trial = TrialSummary {
            id: IdOfTrial::new_v4(),
            id_of_simulation: IdOfSimulation::new_v4(),
            number: 1,
            status: StatusOfTrial::Completed,
            termination_reason: Some(TerminationReasonOfTrial::GameEnded),
            number_of_winning_player: Some(1),
            duration_in_milliseconds: Some(u64::MAX),
            count_of_moves: Some(u64::MAX),
            message_of_failure: None,
            created_at: "2026-12-18T00:00:00Z".to_owned(),
            started_at: None,
            finished_at: None,
        };

        let serialized = serde_json::to_value(TrialInSimulationList::from(trial)).unwrap();
        assert_eq!(
            serialized["durationInMilliseconds"],
            serde_json::json!(u64::MAX.to_string())
        );
        assert_eq!(
            serialized["countOfMoves"],
            serde_json::json!(u64::MAX.to_string())
        );
    }

    #[test]
    fn simulation_status_uses_stable_camel_case_serialization() {
        assert_eq!(
            serde_json::to_value(StatusOfSimulation::Pausing).unwrap(),
            serde_json::json!("pausing")
        );
    }

    #[test]
    fn create_request_maps_agent_participant_identity_and_strategy() {
        let domain = RequestToCreateSimulationDomain::try_from(request()).unwrap();
        assert_eq!(domain.agents.len(), 1);
        assert_eq!(domain.agents[0].number_of_agent, 1);
        assert_eq!(domain.agents[0].registered_agent_name, "Random");

        let mut obsolete_request = serde_json::json!({
            "idOfVariant": "00000000-0000-4000-8000-000000000001",
            "name": "Simulation",
            "notes": "",
            "countOfTrialsRequested": 10,
            "maxTurnsPerPlayer": null,
            "agents": [{
                "numberOfAgent": 1,
                "registeredAgentName": "Random",
                "configuration": {}
            }]
        });
        assert!(
            serde_json::from_value::<RequestToCreateSimulation>(obsolete_request.clone()).is_err()
        );

        obsolete_request["agents"][0]
            .as_object_mut()
            .unwrap()
            .remove("configuration");
        obsolete_request["assignments"] = serde_json::json!([]);
        assert!(serde_json::from_value::<RequestToCreateSimulation>(obsolete_request).is_err());
    }
}
