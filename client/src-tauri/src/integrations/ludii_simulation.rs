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
    features::{simulations::model::ResultOfTrial, variants::materialization::SelectionOfOption},
    shared::domain::ids::{IdOfSimulation, IdOfTrial},
};

pub const METHOD_OF_EXECUTE_LUDII_TRIAL: &str = "simulation.executeTrial";

/// A participant's registered agent strategy for one trial.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct ParticipantForTrial {
    pub number_of_participant: u32,
    pub registered_agent_strategy_name: String,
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
    pub max_turns_per_player: Option<i32>,
    pub participants: Vec<ParticipantForTrial>,
}

/// The executor can finish naturally, truncate at Volvelle's turn cap, or fail.
/// Lifecycle directives remain in Rust and are applied at trial boundaries; Kotlin
/// does not own a second cancellation or simulation-lifecycle protocol.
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
            DecisionOfParticipant, MappingOfPlayerToParticipant, RankOfParticipant, RankOfPlayer,
            ResultOfTrial, TerminationReasonOfTrial, TimingOfParticipant, TurnsOfPlayer,
        },
        shared::domain::ids::{IdOfSimulation, IdOfTrial},
    };

    use super::{
        OutcomeOfLudiiTrialExecution, ParticipantForTrial, RequestToExecuteLudiiTrial,
        ResponseOfLudiiTrialExecution, SelectionOfOption, ServiceForLudiiTrialExecution,
        execute_ludii_trial_on_blocking_pool, execute_ludii_trial_on_blocking_pool_with_duration,
    };

    const SHARED_TRIAL_REQUEST: &str = include_str!(
        "../../../../ludii-service/ludii-worker/src/test/resources/contracts/trial-execution-request.json"
    );
    const SHARED_TRIAL_RESPONSE: &str = include_str!(
        "../../../../ludii-service/ludii-worker/src/test/resources/contracts/trial-execution-response.json"
    );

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
            max_turns_per_player: Some(100),
            participants: vec![ParticipantForTrial {
                number_of_participant: 1,
                registered_agent_strategy_name: "Random".to_owned(),
            }],
        }
    }

    fn result_for_contract_test() -> ResultOfTrial {
        ResultOfTrial {
            termination_reason: TerminationReasonOfTrial::GameEnded,
            number_of_winning_player: Some(1),
            number_of_winning_participant: Some(1),
            ranking: vec![RankOfPlayer {
                number_of_player: 1,
                rank: 1.0,
            }],
            ranking_of_participants: vec![RankOfParticipant {
                number_of_participant: 1,
                rank: 1.0,
            }],
            end_type: Some("normal".to_owned()),
            count_of_setup_moves: 0,
            count_of_playout_moves: 1,
            mappings_of_players_to_participants_at_initialization: vec![
                MappingOfPlayerToParticipant {
                    number_of_player: 1,
                    number_of_participant: 1,
                },
            ],
            mappings_of_players_to_participants_at_completion: vec![MappingOfPlayerToParticipant {
                number_of_player: 1,
                number_of_participant: 1,
            }],
            timings_of_participants: vec![TimingOfParticipant {
                number_of_participant: 1,
                count_of_decisions: 1,
                total_thinking_time_in_milliseconds: 2,
            }],
            turns_of_players: vec![TurnsOfPlayer {
                number_of_player: 1,
                count_of_turns: 1,
            }],
            decisions_of_participants: vec![DecisionOfParticipant {
                decision_index: 0,
                move_index: 0,
                number_of_player: 1,
                number_of_participant: 1,
            }],
            duration_in_milliseconds: 2,
            serialized_moves: vec!["move".to_owned()],
        }
    }

    #[test]
    fn trial_request_matches_the_shared_worker_contract_fixture() {
        let mut expected: serde_json::Value = serde_json::from_str(SHARED_TRIAL_REQUEST).unwrap();
        expected["idOfSimulation"] = serde_json::json!("00000000-0000-4000-8000-000000000001");
        expected["idOfTrial"] = serde_json::json!("00000000-0000-4000-8000-000000000002");
        let request = RequestToExecuteLudiiTrial {
            id_of_simulation: expected["idOfSimulation"]
                .as_str()
                .unwrap()
                .parse()
                .unwrap(),
            id_of_trial: expected["idOfTrial"].as_str().unwrap().parse().unwrap(),
            number_of_trial: expected["numberOfTrial"].as_u64().unwrap() as u32,
            expected_ludii_version: expected["expectedLudiiVersion"]
                .as_str()
                .unwrap()
                .to_owned(),
            expected_java_version: expected["expectedJavaVersion"].as_str().unwrap().to_owned(),
            content_of_source: expected["contentOfSource"].as_str().unwrap().to_owned(),
            selections: vec![SelectionOfOption {
                name_of_option: "Board Size".to_owned(),
                name_of_item: "3x3".to_owned(),
            }],
            max_turns_per_player: Some(200),
            participants: expected["participants"]
                .as_array()
                .unwrap()
                .iter()
                .map(|participant| ParticipantForTrial {
                    number_of_participant: participant["numberOfParticipant"].as_u64().unwrap()
                        as u32,
                    registered_agent_strategy_name: participant["registeredAgentStrategyName"]
                        .as_str()
                        .unwrap()
                        .to_owned(),
                })
                .collect(),
        };
        assert_eq!(serde_json::to_value(request).unwrap(), expected);
    }

    #[test]
    fn trial_response_matches_the_shared_worker_contract_fixture() {
        let expected: serde_json::Value = serde_json::from_str(SHARED_TRIAL_RESPONSE).unwrap();
        let decoded: ResponseOfLudiiTrialExecution =
            serde_json::from_value(expected.clone()).unwrap();
        assert!(matches!(
            decoded.outcome,
            OutcomeOfLudiiTrialExecution::Completed { .. }
        ));
        assert_eq!(serde_json::to_value(decoded).unwrap(), expected);
    }

    #[test]
    fn request_and_result_use_distinct_player_and_participant_identities() {
        let request = request();
        let serialized_request = serde_json::to_value(&request).unwrap();
        assert_eq!(
            serialized_request["participants"][0]["numberOfParticipant"],
            1
        );
        assert!(
            serialized_request["participants"][0]
                .get("numberOfPlayer")
                .is_none()
        );
        assert!(
            serialized_request
                .get("mappingsOfPlayersToParticipantsAtInitialization")
                .is_none()
        );

        let result = result_for_contract_test();
        let serialized_result = serde_json::to_value(&result).unwrap();
        assert_eq!(serialized_result["ranking"][0]["numberOfPlayer"], 1);
        assert_eq!(
            serialized_result["rankingOfParticipants"][0]["numberOfParticipant"],
            1
        );
        assert_eq!(
            serialized_result["decisionsOfParticipants"][0]["numberOfPlayer"],
            1
        );
        assert_eq!(
            serialized_result["decisionsOfParticipants"][0]["numberOfParticipant"],
            1
        );
        assert_eq!(
            serde_json::from_value::<ResultOfTrial>(serialized_result).unwrap(),
            result
        );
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
