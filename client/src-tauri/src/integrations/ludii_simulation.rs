//! Typed Rust-side contract for the production one-trial Ludii RPC boundary.
//!
//! Rust owns simulation scheduling, lifecycle, persistence, retries and aggregation.
//! Kotlin receives one fully prepared trial, executes it with Ludii, and returns
//! the trial result. The long-lived application task is never represented by one
//! long-running JSON-RPC request.
//!
//! Pause and cancellation are coordinated at trial boundaries. Rust does not terminate
//! the shared JVM to stop one trial; in-flight requests drain and persist before their
//! logical slots are released. A transport failure retires the shared runtime generation.

use std::sync::Arc;

use serde::{Deserialize, Serialize};
use thiserror::Error;

use crate::{
    features::{
        simulations::model::{ConfigurationOfAgent, MappingOfPlayerToAgent, ResultOfTrial},
        variants::materialization::SelectionOfOption,
    },
    shared::domain::ids::{IdOfSimulation, IdOfTrial},
};

pub const METHOD_OF_EXECUTE_LUDII_TRIAL: &str = "simulation.executeTrial";

/// RPC representation owned by the Kotlin trial-execution contract.
/// This deliberately remains separate from the Rust simulation-domain model.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct ConfigurationOfAgentForTrial {
    pub max_seconds_per_move: Option<f64>,
    pub max_iterations_per_move: Option<i32>,
    pub max_search_depth_per_move: Option<i32>,
    pub leniency: Option<f64>,
}

impl From<&ConfigurationOfAgent> for ConfigurationOfAgentForTrial {
    fn from(configuration: &ConfigurationOfAgent) -> Self {
        Self {
            max_seconds_per_move: configuration.max_seconds_per_move,
            max_iterations_per_move: configuration.max_iterations_per_move,
            max_search_depth_per_move: configuration.max_search_depth_per_move,
            leniency: configuration.leniency,
        }
    }
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct AgentForTrial {
    pub number_of_player: u32,
    pub slot_of_agent: u32,
    pub registered_agent_name: String,
    pub configuration: ConfigurationOfAgentForTrial,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct RequestToExecuteLudiiTrial {
    pub id_of_simulation: IdOfSimulation,
    pub id_of_trial: IdOfTrial,
    pub number_of_trial: u32,
    pub expected_ludii_version: String,
    pub expected_java_version: String,
    pub content_of_source: String,
    pub selections: Vec<SelectionOfOption>,
    pub seed_of_game: i64,
    pub max_turns_per_player: Option<i32>,
    pub mappings_of_players_to_agents_at_initialization: Vec<MappingOfPlayerToAgent>,
    pub assignments: Vec<AgentForTrial>,
}

/// The executor can finish naturally, truncate at Volvelle's turn cap, or fail.
/// Lifecycle directives remain in Rust and are applied at trial boundaries; Kotlin
/// does not own a second cancellation or Simulation-lifecycle protocol.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(
    tag = "status",
    rename_all = "camelCase",
    rename_all_fields = "camelCase",
    deny_unknown_fields
)]
pub enum OutcomeOfLudiiTrialExecution {
    Completed { result: ResultOfTrial },
    Truncated { result: ResultOfTrial },
    Failed { message_of_failure: String },
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct ResponseOfLudiiTrialExecution {
    pub outcome: OutcomeOfLudiiTrialExecution,
}

/// Blocking RPC operations are called only from a Rust `spawn_blocking` task.
/// The simulation coordinator and SQLite operations stay asynchronous in Rust.
pub trait ServiceForLudiiTrialExecution: Send + Sync {
    fn execute_trial(
        &self,
        request: &RequestToExecuteLudiiTrial,
    ) -> Result<ResponseOfLudiiTrialExecution, String>;
}

/// The single runtime worker adds generation identity and process lifecycle control
/// to the one-trial service contract. No health-check RPC is exposed to Kotlin.
pub trait WorkerOfLudiiTrialExecution: ServiceForLudiiTrialExecution {
    /// Captures a generation-bound request handle. A lease must never silently move
    /// to a replacement generation after its identity has been persisted in SQLite.
    fn acquire_generation(self: Arc<Self>) -> Result<GenerationOfLudiiTrialExecution, String>;

    /// Returns whether a runtime is already running and healthy. A lazy runtime may
    /// return false before its first operation.
    fn is_alive(&self) -> bool;

    /// Retires the current child generation after a transport failure. The same runtime
    /// supervisor remains restartable and creates a new generation for later operations.
    fn retire(&self);

    /// Permanently stops the runtime during application shutdown.
    fn shutdown(&self);
}

/// Immutable request handle for one child-process generation.
#[derive(Clone)]
pub struct GenerationOfLudiiTrialExecution {
    worker: Arc<dyn WorkerOfLudiiTrialExecution>,
    runtime_instance_id: String,
}

impl GenerationOfLudiiTrialExecution {
    pub fn new(worker: Arc<dyn WorkerOfLudiiTrialExecution>, runtime_instance_id: String) -> Self {
        Self {
            worker,
            runtime_instance_id,
        }
    }

    pub fn worker(&self) -> Arc<dyn WorkerOfLudiiTrialExecution> {
        Arc::clone(&self.worker)
    }

    pub fn runtime_instance_id(&self) -> &str {
        &self.runtime_instance_id
    }
}

#[derive(Debug, Error)]
pub enum ErrorOfLudiiTrialExecution {
    #[error("The blocking Ludii trial task failed: {0}")]
    BlockingTaskFailed(String),
    #[error("The Ludii trial worker failed: {0}")]
    WorkerFailed(String),
}

/// Bridges the blocking JSON-RPC client to Rust's async simulation coordinator.
///
/// Each request runs on Tokio's blocking pool without blocking a runtime thread.
/// The caller may await multiple independent requests concurrently over the one
/// runtime's JSON-RPC peer. The coordinator owns slot admission and process supervision.
pub async fn execute_ludii_trial_on_blocking_pool<T>(
    service: Arc<T>,
    request: RequestToExecuteLudiiTrial,
) -> Result<ResponseOfLudiiTrialExecution, ErrorOfLudiiTrialExecution>
where
    T: ServiceForLudiiTrialExecution + ?Sized + 'static,
{
    execute_ludii_trial_on_blocking_pool_with_duration(service, request)
        .await
        .map(|(response, _)| response)
}

/// Measures the blocking RPC execution itself, beginning when a Tokio blocking-pool
/// worker starts the request. Time waiting for a blocking-pool thread is excluded.
pub async fn execute_ludii_trial_on_blocking_pool_with_duration<T>(
    service: Arc<T>,
    request: RequestToExecuteLudiiTrial,
) -> Result<(ResponseOfLudiiTrialExecution, std::time::Duration), ErrorOfLudiiTrialExecution>
where
    T: ServiceForLudiiTrialExecution + ?Sized + 'static,
{
    let (response, execution_duration) = tokio::task::spawn_blocking(move || {
        let started_at = std::time::Instant::now();
        let response = service.execute_trial(&request);
        (response, started_at.elapsed())
    })
    .await
    .map_err(|error| ErrorOfLudiiTrialExecution::BlockingTaskFailed(error.to_string()))?;
    response
        .map(|response| (response, execution_duration))
        .map_err(ErrorOfLudiiTrialExecution::WorkerFailed)
}

#[cfg(test)]
mod tests {
    use std::{
        sync::{
            Arc, Mutex,
            atomic::{AtomicUsize, Ordering},
        },
        time::Duration,
    };

    use crate::{
        features::simulations::model::{
            ConfigurationOfAgent, MappingOfPlayerToAgent, RankOfPlayer, ResultOfTrial,
            TerminationReasonOfTrial, TimingOfAgent, TurnsOfPlayer,
        },
        shared::domain::ids::{IdOfSimulation, IdOfTrial},
    };

    use super::{
        AgentForTrial, ConfigurationOfAgentForTrial, OutcomeOfLudiiTrialExecution,
        RequestToExecuteLudiiTrial, ResponseOfLudiiTrialExecution, SelectionOfOption,
        ServiceForLudiiTrialExecution, execute_ludii_trial_on_blocking_pool,
        execute_ludii_trial_on_blocking_pool_with_duration,
    };

    const SHARED_TRIAL_REQUEST_V1: &str = include_str!(
        "../../../../ludii-service/ludii-worker/src/test/resources/contracts/v1/trial-execution-request.json"
    );
    const SHARED_TRIAL_RESPONSE_V1: &str = include_str!(
        "../../../../ludii-service/ludii-worker/src/test/resources/contracts/v1/trial-execution-response.json"
    );

    #[test]
    fn trial_request_matches_the_shared_kotlin_v1_contract_fixture() {
        let request = RequestToExecuteLudiiTrial {
            id_of_simulation: "00000000-0000-4000-8000-000000000001".parse().unwrap(),
            id_of_trial: "00000000-0000-4000-8000-000000000002".parse().unwrap(),
            number_of_trial: u32::MAX,
            expected_ludii_version: "1.3.14".to_owned(),
            expected_java_version: "25".to_owned(),
            content_of_source: "(game \"Tic-Tac-Toe\")".to_owned(),
            selections: vec![SelectionOfOption {
                name_of_option: "Board Size".to_owned(),
                name_of_item: "3x3".to_owned(),
            }],
            seed_of_game: i64::MIN,
            max_turns_per_player: Some(200),
            mappings_of_players_to_agents_at_initialization: vec![
                MappingOfPlayerToAgent {
                    number_of_player: 1,
                    slot_of_agent: 1,
                },
                MappingOfPlayerToAgent {
                    number_of_player: 2,
                    slot_of_agent: 2,
                },
            ],
            assignments: vec![
                AgentForTrial {
                    number_of_player: 1,
                    slot_of_agent: 1,
                    registered_agent_name: "Random".to_owned(),
                    configuration: ConfigurationOfAgentForTrial {
                        max_seconds_per_move: Some(2.5),
                        max_iterations_per_move: Some(1000),
                        max_search_depth_per_move: Some(10),
                        leniency: Some(0.2),
                    },
                },
                AgentForTrial {
                    number_of_player: 2,
                    slot_of_agent: 2,
                    registered_agent_name: "Random".to_owned(),
                    configuration: ConfigurationOfAgentForTrial {
                        max_seconds_per_move: Some(2.5),
                        max_iterations_per_move: Some(1000),
                        max_search_depth_per_move: Some(10),
                        leniency: Some(0.2),
                    },
                },
            ],
        };

        let expected: serde_json::Value = serde_json::from_str(SHARED_TRIAL_REQUEST_V1).unwrap();
        assert_eq!(serde_json::to_value(&request).unwrap(), expected);

        let decoded: RequestToExecuteLudiiTrial = serde_json::from_value(expected.clone()).unwrap();
        assert_eq!(serde_json::to_value(decoded).unwrap(), expected);
    }

    #[test]
    fn trial_response_matches_the_shared_kotlin_v1_contract_fixture() {
        let expected: serde_json::Value = serde_json::from_str(SHARED_TRIAL_RESPONSE_V1).unwrap();
        let decoded: ResponseOfLudiiTrialExecution =
            serde_json::from_value(expected.clone()).unwrap();

        assert!(matches!(
            &decoded.outcome,
            OutcomeOfLudiiTrialExecution::Completed { .. }
        ));
        assert_eq!(serde_json::to_value(decoded).unwrap(), expected);
    }

    fn result_for_contract_test() -> ResultOfTrial {
        ResultOfTrial {
            termination_reason: TerminationReasonOfTrial::GameEnded,
            number_of_winning_player: Some(1),
            ranking: vec![RankOfPlayer {
                number_of_player: 1,
                rank: 1.0,
            }],
            end_type: Some("normal".to_owned()),
            count_of_setup_moves: 0,
            count_of_playout_moves: 1,
            mappings_of_players_to_agents_at_initialization: vec![MappingOfPlayerToAgent {
                number_of_player: 1,
                slot_of_agent: 1,
            }],
            mappings_of_players_to_agents_at_completion: vec![MappingOfPlayerToAgent {
                number_of_player: 1,
                slot_of_agent: 1,
            }],
            timings_of_agents: vec![TimingOfAgent {
                slot_of_agent: 1,
                count_of_decisions: 1,
                total_thinking_time_in_milliseconds: 2,
            }],
            turns_of_players: vec![TurnsOfPlayer {
                number_of_player: 1,
                count_of_turns: 1,
            }],
            duration_in_milliseconds: 2,
            serialized_moves: vec!["move".to_owned()],
        }
    }

    fn request() -> RequestToExecuteLudiiTrial {
        RequestToExecuteLudiiTrial {
            id_of_simulation: IdOfSimulation::new_v4(),
            id_of_trial: IdOfTrial::new_v4(),
            number_of_trial: 1,
            expected_ludii_version: "1.3.14".to_owned(),
            expected_java_version: "25".to_owned(),
            content_of_source: "(game \"Example\")".to_owned(),
            selections: vec![SelectionOfOption {
                name_of_option: "Board Size".to_owned(),
                name_of_item: "5x5".to_owned(),
            }],
            seed_of_game: i64::MIN,
            max_turns_per_player: Some(100),
            mappings_of_players_to_agents_at_initialization: vec![MappingOfPlayerToAgent {
                number_of_player: 1,
                slot_of_agent: 1,
            }],
            assignments: vec![AgentForTrial {
                number_of_player: 1,
                slot_of_agent: 1,
                registered_agent_name: "Random".to_owned(),
                configuration: ConfigurationOfAgentForTrial::from(&ConfigurationOfAgent::default()),
            }],
        }
    }

    #[test]
    fn request_uses_the_kotlin_camel_case_wire_contract_and_round_trips() {
        let request = request();
        let serialized = serde_json::to_value(&request).unwrap();

        assert!(serialized.get("idOfSimulation").is_some());
        assert!(serialized.get("idOfTrial").is_some());
        assert!(serialized.get("seedOfGame").is_some());
        assert!(serialized.get("id_of_simulation").is_none());
        assert_eq!(serialized["seedOfGame"], i64::MIN);
        assert_eq!(serialized["selections"][0]["nameOfOption"], "Board Size");
        assert_eq!(serialized["selections"][0]["nameOfItem"], "5x5");
        assert_eq!(
            serialized["assignments"][0]["registeredAgentName"],
            "Random"
        );
        assert_eq!(serialized["assignments"][0]["numberOfPlayer"], 1);
        assert_eq!(serialized["assignments"][0]["slotOfAgent"], 1);
        assert!(serialized["assignments"][0].get("playerNumber").is_none());
        assert!(serialized["assignments"][0].get("agentSlot").is_none());
        assert_eq!(
            serialized["mappingsOfPlayersToAgentsAtInitialization"][0]["numberOfPlayer"],
            1
        );
        assert_eq!(
            serialized["mappingsOfPlayersToAgentsAtInitialization"][0]["slotOfAgent"],
            1
        );

        let decoded: RequestToExecuteLudiiTrial =
            serde_json::from_value(serialized.clone()).unwrap();
        assert_eq!(decoded, request);

        let mut previous_contract = serialized;
        let assignment = previous_contract["assignments"][0].as_object_mut().unwrap();
        let number_of_player = assignment.remove("numberOfPlayer").unwrap();
        assignment.insert("playerNumber".to_owned(), number_of_player);
        let slot_of_agent = assignment.remove("slotOfAgent").unwrap();
        assignment.insert("agentSlot".to_owned(), slot_of_agent);
        assert!(serde_json::from_value::<RequestToExecuteLudiiTrial>(previous_contract).is_err());
    }

    #[test]
    fn trial_identity_fields_preserve_unsigned_32_bit_values_and_execution_limits_are_signed() {
        let mut request = request();
        request.number_of_trial = u32::MAX;
        request.max_turns_per_player = Some(i32::MAX);
        request.seed_of_game = i64::MIN;
        request.assignments[0].number_of_player = u32::MAX;
        request.assignments[0].slot_of_agent = u32::MAX;
        request.mappings_of_players_to_agents_at_initialization[0].number_of_player = u32::MAX;
        request.mappings_of_players_to_agents_at_initialization[0].slot_of_agent = u32::MAX;
        request.assignments[0].configuration.max_iterations_per_move = Some(i32::MAX);
        request.assignments[0]
            .configuration
            .max_search_depth_per_move = Some(i32::MAX);

        let serialized = serde_json::to_value(&request).unwrap();
        assert_eq!(serialized["numberOfTrial"], u32::MAX);
        assert_eq!(serialized["maxTurnsPerPlayer"], i32::MAX);
        assert_eq!(serialized["seedOfGame"], i64::MIN);
        assert_eq!(serialized["assignments"][0]["numberOfPlayer"], u32::MAX);
        assert_eq!(serialized["assignments"][0]["slotOfAgent"], u32::MAX);
        assert_eq!(
            serialized["mappingsOfPlayersToAgentsAtInitialization"][0]["numberOfPlayer"],
            u32::MAX
        );
        assert_eq!(
            serialized["mappingsOfPlayersToAgentsAtInitialization"][0]["slotOfAgent"],
            u32::MAX
        );
        assert_eq!(
            serialized["assignments"][0]["configuration"]["maxIterationsPerMove"],
            i32::MAX
        );
        assert_eq!(
            serialized["assignments"][0]["configuration"]["maxSearchDepthPerMove"],
            i32::MAX
        );

        let decoded: RequestToExecuteLudiiTrial = serde_json::from_value(serialized).unwrap();
        assert_eq!(decoded, request);
    }

    #[test]
    fn trial_result_preserves_unsigned_32_bit_fields_and_signed_64_bit_durations() {
        let mut result = result_for_contract_test();
        result.number_of_winning_player = Some(u32::MAX);
        result.ranking[0].number_of_player = u32::MAX;
        result.count_of_setup_moves = u32::MAX;
        result.count_of_playout_moves = u32::MAX;
        result.mappings_of_players_to_agents_at_initialization[0].number_of_player = u32::MAX;
        result.mappings_of_players_to_agents_at_initialization[0].slot_of_agent = u32::MAX;
        result.mappings_of_players_to_agents_at_completion[0].number_of_player = u32::MAX;
        result.mappings_of_players_to_agents_at_completion[0].slot_of_agent = u32::MAX;
        result.timings_of_agents[0].slot_of_agent = u32::MAX;
        result.timings_of_agents[0].count_of_decisions = u32::MAX;
        result.timings_of_agents[0].total_thinking_time_in_milliseconds = i64::MAX as u64;
        result.turns_of_players[0].number_of_player = u32::MAX;
        result.turns_of_players[0].count_of_turns = u32::MAX;
        result.duration_in_milliseconds = i64::MAX as u64;

        let serialized = serde_json::to_value(&result).unwrap();
        assert_eq!(serialized["numberOfWinningPlayer"], u32::MAX);
        assert_eq!(serialized["ranking"][0]["numberOfPlayer"], u32::MAX);
        assert_eq!(serialized["countOfSetupMoves"], u32::MAX);
        assert_eq!(serialized["countOfPlayoutMoves"], u32::MAX);
        assert_eq!(
            serialized["timingsOfAgents"][0]["totalThinkingTimeInMilliseconds"],
            i64::MAX
        );
        assert_eq!(serialized["durationInMilliseconds"], i64::MAX);

        let decoded: ResultOfTrial = serde_json::from_value(serialized).unwrap();
        assert_eq!(decoded, result);
    }

    #[test]
    fn trial_request_requires_non_nullable_fields_and_keeps_options_nullable() {
        let request = request();
        let mut serialized = serde_json::to_value(&request).unwrap();
        serialized.as_object_mut().unwrap().remove("idOfTrial");
        assert!(serde_json::from_value::<RequestToExecuteLudiiTrial>(serialized).is_err());

        let mut missing_selection_item = serde_json::to_value(&request).unwrap();
        missing_selection_item["selections"][0]
            .as_object_mut()
            .unwrap()
            .remove("nameOfItem");
        assert!(
            serde_json::from_value::<RequestToExecuteLudiiTrial>(missing_selection_item).is_err()
        );

        let mut serialized = serde_json::to_value(&request).unwrap();
        serialized
            .as_object_mut()
            .unwrap()
            .remove("maxTurnsPerPlayer");
        serialized["assignments"][0]["configuration"]
            .as_object_mut()
            .unwrap()
            .remove("maxIterationsPerMove");
        let decoded: RequestToExecuteLudiiTrial = serde_json::from_value(serialized).unwrap();
        assert_eq!(decoded.max_turns_per_player, None);
        assert_eq!(
            decoded.assignments[0].configuration.max_iterations_per_move,
            None
        );
    }

    #[test]
    fn trial_result_uses_the_noun_first_wire_contract() {
        let result = result_for_contract_test();

        let serialized = serde_json::to_value(&result).unwrap();

        assert_eq!(serialized["numberOfWinningPlayer"], 1);
        assert_eq!(serialized["ranking"][0]["numberOfPlayer"], 1);
        assert_eq!(
            serialized["mappingsOfPlayersToAgentsAtInitialization"][0]["slotOfAgent"],
            1
        );
        assert_eq!(serialized["timingsOfAgents"][0]["slotOfAgent"], 1);
        assert_eq!(
            serialized["timingsOfAgents"][0]["totalThinkingTimeInMilliseconds"],
            2
        );
        assert_eq!(serialized["turnsOfPlayers"][0]["numberOfPlayer"], 1);
        assert!(serialized.get("winnerPlayerNumber").is_none());
        assert!(serialized.get("initialPlayerToAgent").is_none());
        assert!(serialized.get("finalPlayerToAgent").is_none());
        assert!(serialized.get("turnsByPlayer").is_none());
        assert!(serialized["ranking"][0].get("playerNumber").is_none());
        assert!(
            serialized["mappingsOfPlayersToAgentsAtInitialization"][0]
                .get("agentSlot")
                .is_none()
        );
        assert!(
            serialized["timingsOfAgents"][0]
                .get("totalThinkingTimeMilliseconds")
                .is_none()
        );

        let mut previous_contract = serialized.clone();
        let result = previous_contract.as_object_mut().unwrap();
        let number_of_winning_player = result.remove("numberOfWinningPlayer").unwrap();
        result.insert("winnerPlayerNumber".to_owned(), number_of_winning_player);
        let ranking = result.get_mut("ranking").unwrap()[0]
            .as_object_mut()
            .unwrap();
        let number_of_player = ranking.remove("numberOfPlayer").unwrap();
        ranking.insert("playerNumber".to_owned(), number_of_player);
        assert!(serde_json::from_value::<ResultOfTrial>(previous_contract).is_err());

        let mut nullable_values = serialized.clone();
        nullable_values
            .as_object_mut()
            .unwrap()
            .remove("numberOfWinningPlayer");
        nullable_values.as_object_mut().unwrap().remove("endType");
        let decoded_nullable: ResultOfTrial = serde_json::from_value(nullable_values).unwrap();
        assert_eq!(decoded_nullable.number_of_winning_player, None);
        assert_eq!(decoded_nullable.end_type, None);

        let mut missing_required = serialized;
        missing_required
            .as_object_mut()
            .unwrap()
            .remove("countOfSetupMoves");
        assert!(serde_json::from_value::<ResultOfTrial>(missing_required).is_err());
    }

    #[test]
    fn trial_termination_reasons_use_explicit_camel_case_wire_values() {
        for (value, wire_value) in [
            (TerminationReasonOfTrial::GameEnded, "gameEnded"),
            (
                TerminationReasonOfTrial::MaxTurnLimitReached,
                "maxTurnLimitReached",
            ),
            (TerminationReasonOfTrial::ForceCancelled, "forceCancelled"),
            (
                TerminationReasonOfTrial::ExecutionFailure,
                "executionFailure",
            ),
            (
                TerminationReasonOfTrial::SimulationStopped,
                "simulationStopped",
            ),
            (
                TerminationReasonOfTrial::SimulationCancelled,
                "simulationCancelled",
            ),
            (
                TerminationReasonOfTrial::SimulationFailed,
                "simulationFailed",
            ),
        ] {
            let serialized = serde_json::to_string(&value).unwrap();
            assert_eq!(serialized, format!("\"{wire_value}\""));
            let decoded: TerminationReasonOfTrial = serde_json::from_str(&serialized).unwrap();
            assert_eq!(decoded, value);
        }
        assert!(serde_json::from_str::<TerminationReasonOfTrial>("0").is_err());
        assert!(serde_json::from_str::<TerminationReasonOfTrial>("\"unknown\"").is_err());
    }

    #[test]
    fn every_trial_outcome_variant_uses_the_shared_status_discriminator() {
        let result = result_for_contract_test();
        let outcomes = [
            (
                OutcomeOfLudiiTrialExecution::Completed {
                    result: result.clone(),
                },
                "completed",
            ),
            (
                OutcomeOfLudiiTrialExecution::Truncated { result },
                "truncated",
            ),
            (
                OutcomeOfLudiiTrialExecution::Failed {
                    message_of_failure: "agent failed".to_owned(),
                },
                "failed",
            ),
        ];

        for (outcome, wire_status) in outcomes {
            let response = ResponseOfLudiiTrialExecution {
                outcome: outcome.clone(),
            };
            let serialized = serde_json::to_value(&response).unwrap();
            assert_eq!(serialized["outcome"]["status"], wire_status);
            let decoded: ResponseOfLudiiTrialExecution =
                serde_json::from_value(serialized).unwrap();
            assert_eq!(decoded, response);
        }
    }

    #[test]
    fn outcome_uses_the_kotlin_status_discriminator() {
        let response = ResponseOfLudiiTrialExecution {
            outcome: OutcomeOfLudiiTrialExecution::Failed {
                message_of_failure: "worker stopped".to_owned(),
            },
        };
        let serialized = serde_json::to_value(&response).unwrap();

        assert_eq!(serialized["outcome"]["status"], "failed");
        assert_eq!(serialized["outcome"]["messageOfFailure"], "worker stopped");
        assert!(serialized["outcome"].get("message_of_failure").is_none());

        // The same camelCase shape is used by Kotlin when Rust deserializes the RPC
        // response. Keep the assertion bidirectional so the wire contract cannot
        // silently drift in either direction.
        let decoded: ResponseOfLudiiTrialExecution = serde_json::from_value(serde_json::json!({
            "outcome": {
                "status": "failed",
                "messageOfFailure": "worker stopped"
            }
        }))
        .unwrap();
        assert_eq!(decoded, response);
    }

    struct RecordingWorker {
        count_of_calls: AtomicUsize,
        id_of_last_trial: Mutex<Option<IdOfTrial>>,
        execution_delay: Duration,
    }

    impl ServiceForLudiiTrialExecution for RecordingWorker {
        fn execute_trial(
            &self,
            request: &RequestToExecuteLudiiTrial,
        ) -> Result<ResponseOfLudiiTrialExecution, String> {
            self.count_of_calls.fetch_add(1, Ordering::SeqCst);
            *self.id_of_last_trial.lock().unwrap() = Some(request.id_of_trial);
            std::thread::sleep(self.execution_delay);
            Ok(ResponseOfLudiiTrialExecution {
                outcome: OutcomeOfLudiiTrialExecution::Failed {
                    message_of_failure: "intentional test response".to_owned(),
                },
            })
        }
    }

    #[tokio::test]
    async fn blocking_pool_bridge_measures_execution_inside_the_blocking_worker() {
        let worker = Arc::new(RecordingWorker {
            count_of_calls: AtomicUsize::new(0),
            id_of_last_trial: Mutex::new(None),
            execution_delay: Duration::from_millis(20),
        });
        let service: Arc<dyn ServiceForLudiiTrialExecution> = worker;

        let (_, execution_duration) =
            execute_ludii_trial_on_blocking_pool_with_duration(service, request())
                .await
                .unwrap();

        assert!(execution_duration >= Duration::from_millis(20));
    }

    #[tokio::test]
    async fn blocking_pool_bridge_calls_the_worker_once_and_returns_its_response() {
        let request = request();
        let expected_trial_id = request.id_of_trial;
        let worker = Arc::new(RecordingWorker {
            count_of_calls: AtomicUsize::new(0),
            id_of_last_trial: Mutex::new(None),
            execution_delay: Duration::ZERO,
        });
        let service: Arc<dyn ServiceForLudiiTrialExecution> = worker.clone();

        let response = execute_ludii_trial_on_blocking_pool(service, request)
            .await
            .unwrap();

        assert!(matches!(
            response.outcome,
            OutcomeOfLudiiTrialExecution::Failed { .. }
        ));
        assert_eq!(worker.count_of_calls.load(Ordering::SeqCst), 1);
        assert_eq!(
            *worker.id_of_last_trial.lock().unwrap(),
            Some(expected_trial_id)
        );
    }
}
