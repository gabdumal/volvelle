use std::collections::BTreeMap;

use thiserror::Error;

use crate::{
    features::simulations::model::StatusOfSimulation,
    shared::domain::ids::{IdOfSimulation, IdOfVariant},
};

pub use super::persistence::{ClaimOfTrial, RunningTrialAttempt, SimulationWithAncestry};

use super::{
    model::{AssessmentOfRandomSource, ConfigurationOfAgent, DefaultsOfAgent},
    persistence::ErrorOfSimulationPersistence,
};

#[derive(Debug, Clone, PartialEq)]
pub struct AssignmentRequestedByUser {
    pub number_of_player: u32,
    pub registered_agent_name: String,
    pub configuration: ConfigurationOfAgent,
}

#[derive(Debug, Clone, PartialEq)]
pub struct RequestToCreateSimulation {
    pub id_of_variant: IdOfVariant,
    pub name: String,
    pub notes: String,
    pub count_of_trials_requested: u32,
    pub max_turns_per_player: Option<i32>,
    pub assignments: Vec<AssignmentRequestedByUser>,
}

#[derive(Debug, Clone, PartialEq)]
pub struct StatisticsOfPlayerInSimulation {
    pub number_of_player: u32,
    pub count_of_completed_trials: u32,
    pub count_of_wins: u32,
    pub count_of_first_places: u32,
    pub average_rank: Option<f64>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct StatusOfSimulationQueue {
    pub id_of_active_simulation: Option<IdOfSimulation>,
    pub count_of_queued_simulations: u32,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct ProgressOfSimulation {
    pub status: StatusOfSimulation,
    pub count_of_trials_requested: u32,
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
    pub count_of_trials_requested: u32,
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
    /// Outcome statistics are player-indexed because Ludii rankings are indexed by player.
    pub players: Vec<StatisticsOfPlayerInSimulation>,
}

/// Facts returned by the trusted Ludii runtime, not supplied by the frontend.
#[derive(Debug, Clone, PartialEq)]
pub struct AssessmentOfExecutionEnvironment {
    pub version_of_ludii: String,
    pub version_of_java: String,
    pub assessment_of_game_randomness: AssessmentOfRandomSource,
    pub assessments_of_agents: BTreeMap<String, AssessmentOfRandomSource>,
    pub defaults_of_agents: BTreeMap<String, DefaultsOfAgent>,
}

#[derive(Debug, Error)]
pub enum ErrorOfSimulationOperation {
    #[error(transparent)]
    Persistence(#[from] ErrorOfSimulationPersistence),
    #[error("The selected agent '{0}' is not registered or is not compatible with this variant.")]
    AgentNotCompatible(String),
    #[error("The simulation settings are invalid: {0}")]
    InvalidConfiguration(#[from] super::model::ErrorOfSimulation),
    #[error("The simulation annotations are invalid: {0}")]
    InvalidAnnotations(#[source] super::model::ErrorOfSimulation),
}

mod creation;
mod lifecycle;
mod queue;
mod reads;

#[cfg(test)]
mod tests;

pub use creation::{
    create_simulation_in_workspace, delete_simulation, update_annotations_of_simulation,
};
#[cfg(test)]
pub use lifecycle::claim_trial_for_test;
pub use lifecycle::{
    claim_next_pending_trial, finish_trial, has_pending_trial, interrupt_trial,
    skip_pending_trials, transition_simulation,
};
pub use queue::{
    QueuedSimulation, activate_next_queued_simulation, get_simulation_queue_status,
    list_queued_simulations_in_workspace,
};
#[cfg(test)]
pub(crate) use reads::list_trials_of_simulation;
pub use reads::{
    get_simulation, get_simulation_details_in_workspace, get_simulation_progress,
    get_simulation_summary, get_trial_result_payload, get_trial_summaries,
    list_ids_of_simulations_of_project_in_workspace, list_ids_of_simulations_of_variant,
    list_running_trial_attempts, list_simulations_of_variant,
};
