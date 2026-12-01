use serde::Serialize;
use specta::Type;
use thiserror::Error;

use super::operations::ErrorOfSimulationOperation;

#[derive(Debug, Error)]
pub enum ErrorOfSimulationCommand {
    #[error("Invalid Variant identifier.")]
    InvalidVariantIdentifier,
    #[error("Invalid Simulation identifier.")]
    InvalidSimulationIdentifier,
    #[error("Invalid configuration request: {0}")]
    InvalidRequest(String),
    #[error("Ludii runtime is unavailable: {0}")]
    RuntimeUnavailable(String),
    #[error("Simulation coordinator failed: {0}")]
    Coordinator(String),
    #[error(transparent)]
    Operation(#[from] ErrorOfSimulationOperation),
    #[error("Could not serialize Simulation data: {0}")]
    Serialization(#[from] serde_json::Error),
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct ErrorCodesOfSimulation {
    pub invalid_id_of_variant: &'static str,
    pub invalid_id_of_simulation: &'static str,
    pub invalid_request: &'static str,
    pub ludii_runtime_unavailable: &'static str,
    pub agent_not_compatible: &'static str,
    pub duplicate_guaranteed_configuration_and_seed: &'static str,
    pub invalid_simulation_configuration: &'static str,
    pub simulation_storage_error: &'static str,
    pub simulation_coordinator_error: &'static str,
    pub simulation_serialization_error: &'static str,
}

pub const ERROR_CODES_OF_SIMULATION: ErrorCodesOfSimulation = ErrorCodesOfSimulation {
    invalid_id_of_variant: "INVALID_ID_OF_VARIANT",
    invalid_id_of_simulation: "INVALID_ID_OF_SIMULATION",
    invalid_request: "INVALID_REQUEST",
    ludii_runtime_unavailable: "LUDII_RUNTIME_UNAVAILABLE",
    agent_not_compatible: "AGENT_NOT_COMPATIBLE",
    duplicate_guaranteed_configuration_and_seed: "DUPLICATE_GUARANTEED_CONFIGURATION_AND_SEED",
    invalid_simulation_configuration: "INVALID_SIMULATION_CONFIGURATION",
    simulation_storage_error: "SIMULATION_STORAGE_ERROR",
    simulation_coordinator_error: "SIMULATION_COORDINATOR_ERROR",
    simulation_serialization_error: "SIMULATION_SERIALIZATION_ERROR",
};

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct CommandErrorOfSimulation {
    pub code: String,
    pub message: String,
}

impl From<ErrorOfSimulationCommand> for CommandErrorOfSimulation {
    fn from(error: ErrorOfSimulationCommand) -> Self {
        let (code, message) = match error {
            ErrorOfSimulationCommand::InvalidVariantIdentifier => (
                "INVALID_ID_OF_VARIANT",
                "The supplied Variant identifier is invalid.".to_owned(),
            ),
            ErrorOfSimulationCommand::InvalidSimulationIdentifier => (
                "INVALID_ID_OF_SIMULATION",
                "The supplied Simulation identifier is invalid.".to_owned(),
            ),
            ErrorOfSimulationCommand::InvalidRequest(message) => ("INVALID_REQUEST", message),
            ErrorOfSimulationCommand::RuntimeUnavailable(message) => {
                tracing::error!(%message, "Ludii runtime is unavailable");
                ("LUDII_RUNTIME_UNAVAILABLE", "The Ludii runtime is unavailable.".to_owned())
            }
            ErrorOfSimulationCommand::Operation(error) => match error {
                ErrorOfSimulationOperation::AgentNotCompatible(name) => (
                    "AGENT_NOT_COMPATIBLE",
                    format!("The selected Agent '{name}' is not available for this Variant."),
                ),
                ErrorOfSimulationOperation::Persistence(error) => {
                    match error {
                        super::persistence::ErrorOfSimulationPersistence::DuplicateGuaranteedConfigurationAndSeed => (
                            "DUPLICATE_GUARANTEED_CONFIGURATION_AND_SEED",
                            "A guaranteed-reproducibility Simulation with this exact configuration and seed already exists.".to_owned(),
                        ),
                        _ => {
                            tracing::error!(%error, "Simulation persistence operation failed");
                            ("SIMULATION_STORAGE_ERROR", "The Simulation could not be loaded or saved.".to_owned())
                        }
                    }
                }
                ErrorOfSimulationOperation::InvalidConfiguration(error) => {
                    ("INVALID_SIMULATION_CONFIGURATION", error.to_string())
                }
            },
            ErrorOfSimulationCommand::Coordinator(message) => {
                tracing::error!(%message, "Simulation coordinator operation failed");
                ("SIMULATION_COORDINATOR_ERROR", "The Simulation operation could not be completed.".to_owned())
            }
            ErrorOfSimulationCommand::Serialization(error) => {
                tracing::error!(%error, "Simulation DTO serialization failed");
                ("SIMULATION_SERIALIZATION_ERROR", "Simulation data could not be serialized.".to_owned())
            }
        };
        Self {
            code: code.to_owned(),
            message,
        }
    }
}
