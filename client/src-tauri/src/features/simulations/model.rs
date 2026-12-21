//! Domain model for immutable simulation configurations and their execution lifecycle.

mod configuration;
mod errors;
mod simulation;
mod trial;

pub(crate) use configuration::fingerprint_of_configuration;
pub use configuration::{
    AttributesOfSimulation, ConfigurationOfSimulation,
    DOMAIN_SEPARATOR_OF_LUDII_SOURCE_FINGERPRINT,
    DOMAIN_SEPARATOR_OF_SIMULATION_CONFIGURATION_FINGERPRINT, FingerprintOfSimulationConfiguration,
    Participant, SnapshotOfVariant, fingerprint_of_ludii_source,
};
use configuration::{validate_attributes, validate_configuration};

pub use errors::ErrorOfSimulation;

pub(super) use simulation::AttributesOfReconstitutedSimulation;
pub use simulation::{EventOfSimulationLifecycle, Simulation, StatusOfSimulation};

pub(super) use trial::AttributesOfReconstitutedTrial;
pub(crate) use trial::validate_result_for_configuration;
pub use trial::{
    DecisionOfParticipant, MappingOfPlayerToParticipant, RankOfParticipant, RankOfPlayer,
    ResultOfTrial, StatusOfTrial, TerminationReasonOfTrial, TimingOfParticipant, Trial,
    TurnsOfPlayer,
};

#[cfg(test)]
mod tests;
