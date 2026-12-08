//! Durable persistence for simulation snapshots, queue state, and trial history.

use sqlx::SqlitePool;
use thiserror::Error;

use crate::{
    features::variants::model::MetadataOfGame,
    shared::domain::ids::{IdOfProject, IdOfSimulation, IdOfTrial, IdOfVariant},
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
    pub options_in_effect: Vec<String>,
    pub metadata_of_game: MetadataOfGame,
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
    #[error("Stored simulation uses unsupported configuration fingerprint version {0}.")]
    UnsupportedVersionOfFingerprint(i64),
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
pub use simulations::{
    delete_simulation, get_simulation, get_variant_snapshot, insert_simulation,
    list_ids_of_simulations_of_project, list_simulations_of_variant,
    update_annotations_of_simulation, update_lifecycle_status,
};
pub use trials::{
    claim_next_pending_trial, finish_trial, get_trial_of_simulation, has_pending_trial,
    list_trials_of_simulation, skip_pending_trials, start_trial,
};

#[cfg(test)]
mod tests;
