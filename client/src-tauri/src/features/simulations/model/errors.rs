use thiserror::Error;

use super::{EventOfSimulationLifecycle, StatusOfSimulation};
use crate::features::simulations::validation::{ErrorOfSimulationName, ErrorOfSimulationNotes};

#[derive(Debug, Error)]
pub enum ErrorOfSimulation {
    #[error("Simulation name is invalid: {0}")]
    InvalidName(#[source] ErrorOfSimulationName),
    #[error("Simulation notes are invalid: {0}")]
    InvalidNotes(#[source] ErrorOfSimulationNotes),
    #[error("The requested number of trials must be greater than zero.")]
    InvalidRequestedTrialCount,
    #[error("The maximum turn limit must be a positive signed 32-bit integer when supplied.")]
    InvalidMaximumTurnLimit,
    #[error("The variant snapshot is invalid.")]
    InvalidVariantSnapshot,
    #[error("At least one Participant is required.")]
    InvalidParticipantCount,
    #[error("Participant numbers must cover 1 through N exactly once.")]
    InvalidParticipantNumbers,
    #[error("A registered Agent strategy name cannot be blank.")]
    MissingRegisteredAgentStrategyName,
    #[error("Ludii and Java runtime versions are required.")]
    MissingRuntimeVersion,
    #[error("The persisted simulation configuration fingerprint does not match its snapshot.")]
    InvalidStoredConfigurationFingerprint,
    #[error("The lifecycle event {event:?} is invalid from status {current:?}.")]
    InvalidLifecycleTransition {
        current: StatusOfSimulation,
        event: EventOfSimulationLifecycle,
    },
    #[error("A trial number must be greater than zero.")]
    InvalidTrialNumber,
    #[error("The requested trial state transition is invalid.")]
    InvalidTrialTransition,
    #[error("The trial result termination reason does not match its final state.")]
    InvalidTrialResult,
    #[error("A completed trial must have valid player rankings.")]
    InvalidTrialRanking,
    #[error("An incomplete trial cannot contain a winner or final ranking.")]
    IncompleteTrialCannotHaveOutcome,
    #[error(
        "Per-player turn counts must contain at most one entry per valid player number and respect the configured cap."
    )]
    InvalidTrialTurnCounts,
    #[error(
        "The Trial result contains an invalid or incomplete Player-to-Participant mapping or participant timing entry."
    )]
    InvalidTrialResultMapping,
    #[error("The stored trial state and result are inconsistent.")]
    InvalidStoredTrialState,
    #[error("Simulation JSON serialization failed: {0}")]
    Serialization(#[from] serde_json::Error),
}
