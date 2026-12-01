//! Typed Rust-side contract for the production one-Trial Ludii RPC boundary.
//!
//! Rust owns Simulation scheduling, lifecycle, persistence, retries and aggregation.
//! Kotlin receives one fully prepared Trial, executes it with Ludii, and returns
//! the Trial result. The long-lived application task is never represented by one
//! long-running JSON-RPC request.
//!
//! Cancellation is deliberately not an RPC operation: Rust owns a dedicated
//! Simulation worker process and can terminate that process without affecting the
//! shared inspection/compilation sidecar. Stop is coordinated between Trials.

use std::sync::Arc;

use serde::{Deserialize, Serialize};
use thiserror::Error;

use crate::{
    features::simulations::model::{ConfigurationOfAgent, PlayerToAgentMapping, ResultOfTrial},
    shared::domain::ids::{IdOfSimulation, IdOfTrial},
};

pub const METHOD_OF_EXECUTE_LUDII_TRIAL: &str = "simulation.executeTrial";

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct AgentForTrial {
    pub player_number: u32,
    pub agent_slot: u32,
    pub registered_agent_name: String,
    pub configuration: ConfigurationOfAgent,
    /// A deterministic child seed. Agents that do not expose seed control may ignore it.
    pub seed: i64,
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
    pub settings_of_options: Vec<String>,
    pub rotate_starting_player: bool,
    pub seed_of_game: i64,
    pub seed_of_playout: i64,
    pub max_turns_per_player: Option<u32>,
    pub initial_player_to_agent: Vec<PlayerToAgentMapping>,
    pub assignments: Vec<AgentForTrial>,
}

/// The executor can finish naturally, truncate at Volvelle's turn cap, or fail.
/// Cancellation is represented by the Rust worker process being terminated; Kotlin
/// is therefore not asked to own a second cancellation/lifecycle protocol.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(tag = "status", rename_all = "camelCase", deny_unknown_fields)]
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
/// The Simulation coordinator and SQLite operations stay asynchronous in Rust.
pub trait ServiceForLudiiTrialExecution: Send + Sync {
    fn execute_trial(
        &self,
        request: &RequestToExecuteLudiiTrial,
    ) -> Result<ResponseOfLudiiTrialExecution, String>;
}

#[derive(Debug, Error)]
pub enum ErrorOfLudiiTrialExecution {
    #[error("The blocking Ludii Trial task failed: {0}")]
    BlockingTaskFailed(String),
    #[error("The Ludii Trial worker failed: {0}")]
    WorkerFailed(String),
}

/// Bridges the blocking JSON-RPC client to Rust's async Simulation coordinator.
///
/// The coordinator awaits one Trial at a time without blocking a Tokio runtime
/// thread. The executor is bound to a dedicated Simulation worker process; forceful
/// Cancel terminates that process, which releases the blocking RPC wait. This helper
/// does not create, schedule, or supervise workers.
pub async fn execute_ludii_trial_on_blocking_pool(
    service: Arc<dyn ServiceForLudiiTrialExecution>,
    request: RequestToExecuteLudiiTrial,
) -> Result<ResponseOfLudiiTrialExecution, ErrorOfLudiiTrialExecution> {
    tokio::task::spawn_blocking(move || service.execute_trial(&request))
        .await
        .map_err(|error| ErrorOfLudiiTrialExecution::BlockingTaskFailed(error.to_string()))?
        .map_err(ErrorOfLudiiTrialExecution::WorkerFailed)
}
