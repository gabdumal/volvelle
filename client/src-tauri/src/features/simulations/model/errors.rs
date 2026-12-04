use thiserror::Error;

use super::{EventOfSimulationLifecycle, StatusOfSimulation};
use crate::features::simulations::validation::{ErrorOfNameOfSimulation, ErrorOfNotesOfSimulation};

#[derive(Debug, Error)]
pub enum ErrorOfSimulation {
    #[error("Simulation name is invalid: {0}")]
    InvalidName(#[source] ErrorOfNameOfSimulation),
    #[error("Simulation notes are invalid: {0}")]
    InvalidNotes(#[source] ErrorOfNotesOfSimulation),
    #[error("The requested number of trials must be greater than zero.")]
    InvalidRequestedTrialCount,
    #[error("The maximum turn limit must be greater than zero when supplied.")]
    InvalidMaximumTurnLimit,
    #[error("The variant snapshot is invalid.")]
    InvalidVariantSnapshot,
    #[error("The variant must have a known positive player count.")]
    InvalidPlayerCount,
    #[error("An agent assignment is required for every player position.")]
    IncompleteAgentAssignments,
    #[error("Agent assignments must cover player positions 1 through N exactly once.")]
    InvalidAgentAssignments,
    #[error("An agent registry name cannot be blank.")]
    InvalidAgentName,
    #[error("An agent resource limit is invalid.")]
    InvalidAgentLimit,
    #[error("Agent-specific parameters must be a JSON object.")]
    AgentParametersMustBeObject,
    #[error("This Ludii executor does not support arbitrary agent parameters yet.")]
    AgentParametersNotSupported,
    #[error("A game or agent randomness assessment contains an invalid detail.")]
    InvalidRandomnessAssessment,
    #[error("Ludii and Java runtime versions are required.")]
    MissingRuntimeVersion,
    #[error("The persisted simulation configuration fingerprint does not match its snapshot.")]
    InvalidStoredConfigurationFingerprint,
    #[error(
        "Could not generate a simulation master seed from the operating system random source: {0}"
    )]
    MasterSeedGenerationFailed(String),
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
    #[error("The move serialization version must be greater than zero.")]
    InvalidMoveSerializationVersion,
    #[error(
        "Per-player turn counts must contain at most one entry per valid player number and respect the configured cap."
    )]
    InvalidTrialTurnCounts,
    #[error("The trial's initial player-to-agent mapping does not match its assignments.")]
    InvalidInitialPlayerAgentMapping,
    #[error(
        "The trial result contains an invalid or incomplete player-to-agent mapping or agent timing entry."
    )]
    InvalidTrialResultMapping,
    #[error("The stored trial state and result are inconsistent.")]
    InvalidStoredTrialState,
    #[error("Simulation JSON serialization failed: {0}")]
    Serialization(#[from] serde_json::Error),
}
