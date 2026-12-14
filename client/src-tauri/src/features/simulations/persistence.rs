//! Durable persistence for simulation snapshots, queue state, and trial history.

use sqlx::SqlitePool;
use thiserror::Error;

use crate::shared::domain::ids::{
    IdOfProject, IdOfPrototype, IdOfSimulation, IdOfTrial, IdOfTrialAttempt, IdOfVariant,
};

use super::model::{
    AttributesOfReconstitutedSimulation, AttributesOfReconstitutedTrial, ConfigurationOfSimulation,
    FingerprintOfSimulationConfiguration, ResultOfTrial, Simulation, StatusOfSimulation,
    StatusOfTrial, TerminationReasonOfTrial, Trial,
};

mod mapping;
mod queue;
mod simulations;
mod trials;

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct SnapshotOfVariantFromDatabase {
    pub id: IdOfVariant,
    pub content_of_source: String,
    pub fingerprint_of_source_content: String,
    pub fingerprint: String,
    pub selections: Vec<crate::features::variants::materialization::SelectionOfOption>,
}

#[derive(Debug, Clone, PartialEq)]
pub struct SimulationWithAncestry {
    pub simulation: Simulation,
    pub id_of_project: IdOfProject,
    pub id_of_prototype: IdOfPrototype,
}

#[derive(Debug, Clone, PartialEq)]
pub struct ClaimOfTrial {
    pub trial: Trial,
    pub id_of_attempt: IdOfTrialAttempt,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct RunningTrialAttempt {
    pub number_of_trial: u32,
    pub id_of_attempt: IdOfTrialAttempt,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct StatusOfSimulationQueue {
    pub id_of_active_simulation: Option<IdOfSimulation>,
    pub count_of_queued_simulations: u32,
}

#[derive(Debug, Error)]
pub enum ErrorOfSimulationPersistence {
    #[error("Simulation database operation failed: {0}")]
    Storage(#[from] sqlx::Error),
    #[error("Simulation JSON serialization failed: {0}")]
    Serialization(#[from] serde_json::Error),
    #[error("Stored simulation data is invalid: {0}")]
    InvalidStoredData(String),
    #[error("The requested variant does not exist.")]
    VariantNotFound,
    #[error("The simulation was not found.")]
    SimulationNotFound,
    #[error("The simulation must reach a terminal state before it can be deleted.")]
    SimulationNotInactive,
    #[error("The trial was not found.")]
    TrialNotFound,
    #[error("The simulation or trial changed concurrently. Reload it and retry.")]
    ConcurrentModification,
    #[error("A simulation cannot pause or finalize while trial execution is unresolved.")]
    InvalidFinalization,
    #[error("The simulation domain operation failed: {0}")]
    Domain(#[from] super::model::ErrorOfSimulation),
}

use mapping::{
    RowOfSimulation, RowOfTrial, build_simulation_from_row, build_trial_from_row,
    database_status_of_simulation, database_status_of_trial, database_termination_reason,
};

pub use queue::{
    activate_next_queued_simulation, get_simulation_queue_status, list_queued_simulations,
};
#[cfg(test)]
pub(crate) use simulations::insert_simulation_with_trial_ids_and_seeds;

pub use simulations::{
    delete_simulation, get_simulation, get_simulation_with_ancestry, get_variant_snapshot,
    insert_simulation, list_ids_of_simulations_of_project, list_ids_of_simulations_of_variant,
    list_simulations_of_variant, update_annotations_of_simulation, update_lifecycle_status,
};
pub use trials::{
    claim_next_pending_trial, finish_trial, has_pending_trial, interrupt_trial,
    list_running_trial_attempts, list_trials_of_simulation, skip_pending_trials,
};

#[cfg(test)]
mod tests;
