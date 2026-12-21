use serde::Serialize;
use specta::Type;
use thiserror::Error;

use super::{
    names::NAMES_OF_SIMULATION, operations::ErrorOfSimulationOperation,
    persistence::ErrorOfSimulationPersistence,
};

use crate::{
    features::variants::names::NAMES_OF_VARIANT,
    shared::messages::{
        message_of_entity_was_not_found, message_of_invalid_identifier, message_of_storage_error,
    },
};

#[derive(Debug, Error)]
pub enum ErrorOfSimulationCommand {
    #[error("Invalid variant identifier.")]
    InvalidVariantIdentifier,
    #[error("Invalid simulation identifier.")]
    InvalidSimulationIdentifier,
    #[error("Invalid configuration request: {0}")]
    InvalidRequest(String),
    #[error("Ludii runtime is unavailable: {0}")]
    RuntimeUnavailable(String),
    #[error("Simulation coordinator failed: {0}")]
    Coordinator(String),
    #[error(transparent)]
    Operation(#[from] ErrorOfSimulationOperation),
    #[error("Could not serialize simulation data: {0}")]
    Serialization(#[from] serde_json::Error),
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct ErrorCodesOfSimulation {
    pub invalid_id_of_variant: &'static str,
    pub invalid_id_of_simulation: &'static str,
    pub simulation_not_found: &'static str,
    pub invalid_request: &'static str,
    pub ludii_runtime_unavailable: &'static str,
    pub agent_not_compatible: &'static str,
    pub invalid_simulation_configuration: &'static str,
    pub simulation_storage_error: &'static str,
    pub simulation_coordinator_error: &'static str,
    pub simulation_serialization_error: &'static str,
}

pub const ERROR_CODES_OF_SIMULATION: ErrorCodesOfSimulation = ErrorCodesOfSimulation {
    invalid_id_of_variant: "INVALID_ID_OF_VARIANT",
    invalid_id_of_simulation: "INVALID_ID_OF_SIMULATION",
    simulation_not_found: "SIMULATION_NOT_FOUND",
    invalid_request: "INVALID_REQUEST",
    ludii_runtime_unavailable: "LUDII_RUNTIME_UNAVAILABLE",
    agent_not_compatible: "AGENT_NOT_COMPATIBLE",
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
                ERROR_CODES_OF_SIMULATION.invalid_id_of_variant,
                message_of_invalid_identifier(NAMES_OF_VARIANT),
            ),
            ErrorOfSimulationCommand::InvalidSimulationIdentifier => (
                ERROR_CODES_OF_SIMULATION.invalid_id_of_simulation,
                message_of_invalid_identifier(NAMES_OF_SIMULATION),
            ),
            ErrorOfSimulationCommand::InvalidRequest(message) => {
                (ERROR_CODES_OF_SIMULATION.invalid_request, message)
            }
            ErrorOfSimulationCommand::RuntimeUnavailable(message) => {
                tracing::error!(%message, "Ludii runtime is unavailable");
                (
                    ERROR_CODES_OF_SIMULATION.ludii_runtime_unavailable,
                    "The Ludii runtime is unavailable.".to_owned(),
                )
            }
            ErrorOfSimulationCommand::Operation(error) => match error {
                ErrorOfSimulationOperation::RegisteredAgentStrategyNotCompatible(name) => (
                    ERROR_CODES_OF_SIMULATION.agent_not_compatible,
                    format!(
                        "The registered Agent strategy '{name}' is not available for this variant."
                    ),
                ),
                ErrorOfSimulationOperation::Persistence(
                    ErrorOfSimulationPersistence::SimulationNotFound,
                ) => (
                    ERROR_CODES_OF_SIMULATION.simulation_not_found,
                    message_of_entity_was_not_found(NAMES_OF_SIMULATION),
                ),
                ErrorOfSimulationOperation::Persistence(error) => {
                    tracing::error!(%error, "Simulation persistence operation failed");
                    (
                        ERROR_CODES_OF_SIMULATION.simulation_storage_error,
                        message_of_storage_error(NAMES_OF_SIMULATION),
                    )
                }
                ErrorOfSimulationOperation::InvalidConfiguration(error) => (
                    ERROR_CODES_OF_SIMULATION.invalid_simulation_configuration,
                    error.to_string(),
                ),
                ErrorOfSimulationOperation::InvalidAnnotations(error) => {
                    (ERROR_CODES_OF_SIMULATION.invalid_request, error.to_string())
                }
            },
            ErrorOfSimulationCommand::Coordinator(message) => {
                tracing::error!(%message, "Simulation coordinator operation failed");
                (
                    ERROR_CODES_OF_SIMULATION.simulation_coordinator_error,
                    "The simulation operation could not be completed.".to_owned(),
                )
            }
            ErrorOfSimulationCommand::Serialization(error) => {
                tracing::error!(%error, "Simulation DTO serialization failed");
                (
                    ERROR_CODES_OF_SIMULATION.simulation_serialization_error,
                    "The simulation data could not be serialized.".to_owned(),
                )
            }
        };
        Self {
            code: code.to_owned(),
            message,
        }
    }
}
