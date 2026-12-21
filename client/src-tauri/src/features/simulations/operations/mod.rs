use thiserror::Error;

use crate::shared::domain::ids::IdOfVariant;

pub use super::persistence::{ClaimOfTrial, RunningTrialAttempt, SimulationWithAncestry};

use super::persistence::ErrorOfSimulationPersistence;

#[derive(Debug, Clone, PartialEq)]
pub struct ParticipantRequestedByUser {
    pub number_of_participant: u32,
    pub registered_agent_strategy_name: String,
}

#[derive(Debug, Clone, PartialEq)]
pub struct RequestToCreateSimulation {
    pub id_of_variant: IdOfVariant,
    pub name: String,
    pub notes: String,
    pub count_of_trials_requested: u32,
    pub max_turns_per_player: Option<i32>,
    pub participants: Vec<ParticipantRequestedByUser>,
}

#[derive(Debug, Clone, PartialEq)]
pub struct StatisticsOfPlayerInSimulation {
    pub number_of_player: u32,
    pub count_of_completed_trials: u32,
    pub count_of_wins: u32,
    pub count_of_first_places: u32,
    pub average_rank: Option<f64>,
}

#[derive(Debug, Clone, PartialEq)]
pub struct StatisticsOfParticipantInSimulation {
    pub number_of_participant: u32,
    pub count_of_completed_trials: u32,
    pub count_of_wins: u32,
    pub count_of_first_places: u32,
    pub average_rank: Option<f64>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct ProgressOfSimulation {
    pub count_of_pending_trials: u32,
    pub count_of_running_trials: u32,
    pub count_of_completed_trials: u32,
    pub count_of_truncated_trials: u32,
    pub count_of_cancelled_trials: u32,
    pub count_of_failed_trials: u32,
    pub count_of_skipped_trials: u32,
}

#[derive(Debug, Clone, PartialEq)]
pub struct SummaryOfSimulation {
    pub count_of_pending_trials: u32,
    pub count_of_running_trials: u32,
    pub count_of_completed_trials: u32,
    pub count_of_truncated_trials: u32,
    pub count_of_cancelled_trials: u32,
    pub count_of_failed_trials: u32,
    pub count_of_skipped_trials: u32,
    /// Completed trials without a single winner (draws and games with no winner field).
    pub count_of_trials_without_unique_winner: u32,
    /// Mean execution duration over trials that returned a result, including truncations.
    pub average_duration_in_milliseconds: Option<f64>,
    /// Mean recorded setup + playout moves over trials that returned a result.
    pub average_count_of_moves: Option<f64>,
    /// Primary role statistics, using Ludii's player-indexed rankings.
    pub players: Vec<StatisticsOfPlayerInSimulation>,
    /// Supplementary participant statistics derived through each trial's effective mapping.
    pub participants: Vec<StatisticsOfParticipantInSimulation>,
}

/// Facts returned by the trusted Ludii runtime, not supplied by the frontend.
#[derive(Debug, Clone, PartialEq)]
pub struct MetadataOfExecutionEnvironment {
    pub version_of_ludii: String,
    pub version_of_java: String,
}

#[derive(Debug, Error)]
pub enum ErrorOfSimulationOperation {
    #[error(transparent)]
    Persistence(#[from] ErrorOfSimulationPersistence),
    #[error("The selected registered agent strategy '{0}' is not compatible with this variant.")]
    RegisteredAgentStrategyNotCompatible(String),
    #[error("The simulation settings are invalid: {0}")]
    InvalidConfiguration(#[from] super::model::ErrorOfSimulation),
    #[error("The simulation annotations are invalid: {0}")]
    InvalidAnnotations(#[source] super::model::ErrorOfSimulation),
}

mod creation;
mod lifecycle;
mod queue;
mod reads;

pub use creation::{
    create_simulation_from_snapshot, delete_simulation, update_annotations_of_simulation,
};
pub use lifecycle::{
    claim_next_pending_trial, finish_trial, has_pending_trial, interrupt_trial,
    transition_simulation,
};
pub use queue::{
    QueuedSimulation, activate_next_queued_simulation, get_simulation_queue_status,
    list_queued_simulations,
};
pub use reads::{
    get_simulation, get_simulation_details, get_simulation_progress, get_simulation_summary,
    get_trial_result_payload, get_trial_summaries, list_ids_of_simulations_of_project,
    list_ids_of_simulations_of_prototype, list_ids_of_simulations_of_variant,
    list_running_trial_attempts, list_simulations_of_variant,
};
