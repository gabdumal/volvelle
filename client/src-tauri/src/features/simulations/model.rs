//! Domain model for immutable simulation configurations and their execution lifecycle.

mod configuration;
mod errors;
mod seeds;
mod simulation;
mod trial;

pub(crate) use configuration::fingerprint_of_configuration;
pub use configuration::{
    AssessmentOfRandomSource, AssignmentOfAgentToPlayer, AttributesOfSimulation,
    ConfigurationOfAgent, ConfigurationOfSimulation, DOMAIN_SEPARATOR_OF_LUDII_SOURCE_FINGERPRINT,
    DOMAIN_SEPARATOR_OF_SIMULATION_CONFIGURATION_FINGERPRINT, DefaultsOfAgent,
    FingerprintOfSimulationConfiguration, SeedabilityOfRandomSource, SnapshotOfVariant,
};
use configuration::{validate_attributes, validate_configuration};

pub use errors::ErrorOfSimulation;

pub use seeds::fingerprint_of_ludii_source;
pub(crate) use seeds::generate_unique_trial_seeds;

pub(super) use simulation::AttributesOfReconstitutedSimulation;
pub use simulation::{EventOfSimulationLifecycle, Simulation, StatusOfSimulation};

pub(super) use trial::AttributesOfReconstitutedTrial;
pub(crate) use trial::validate_result_for_configuration;
pub use trial::{
    MappingOfPlayerToAgent, RankOfPlayer, ResultOfTrial, StatusOfTrial, TerminationReasonOfTrial,
    TimingOfAgent, Trial, TurnsOfPlayer,
};

#[cfg(test)]
mod tests;
