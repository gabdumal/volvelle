//! Domain model for immutable simulation configurations and their execution lifecycle.

mod configuration;
mod errors;
mod seeds;
mod simulation;
mod trial;

pub(crate) use configuration::fingerprint_of_configuration;
pub use configuration::{
    AssessmentOfRandomSource, AssignmentOfAgentToPlayer, AttributesOfSimulation,
    ConfigurationOfAgent, ConfigurationOfSimulation, DefaultsOfAgent,
    DOMAIN_SEPARATOR_OF_LUDII_SOURCE_FINGERPRINT,
    DOMAIN_SEPARATOR_OF_SIMULATION_CONFIGURATION_FINGERPRINT, DOMAIN_SEPARATOR_OF_TRIAL_SEED,
    FingerprintOfSimulationConfiguration, SeedabilityOfRandomSource, SnapshotOfVariant,
    VERSION_OF_LUDII_TRIAL_SERIALIZATION, VERSION_OF_SIMULATION_CONFIGURATION_FINGERPRINT,
    VERSION_OF_TRIAL_SEED_DERIVATION,
};
use configuration::{validate_attributes, validate_configuration};

pub use errors::ErrorOfSimulation;

use seeds::generate_master_seed;
pub use seeds::{derive_seed_of_trial, fingerprint_of_ludii_source};

pub(super) use simulation::AttributesOfReconstitutedSimulation;
pub use simulation::{EventOfSimulationLifecycle, Simulation, StatusOfSimulation};

pub(super) use trial::AttributesOfReconstitutedTrial;
pub(crate) use trial::validate_result_for_configuration;
pub use trial::{
    MappingOfPlayerToAgent, PurposeOfTrialSeed, RankOfPlayer, ResultOfTrial, StatusOfTrial,
    TerminationReasonOfTrial, TimingOfAgent, Trial, TurnsOfPlayer,
};

#[cfg(test)]
mod tests;
