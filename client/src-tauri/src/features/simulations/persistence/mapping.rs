use sqlx::FromRow;

use crate::shared::domain::ids::{IdOfProject, IdOfPrototype, IdOfVariant};

use super::*;

#[derive(Debug, FromRow)]
pub(super) struct RowOfSimulation {
    id: String,
    name: String,
    notes: String,
    master_seed: i64,
    json_of_configuration: String,
    fingerprint_of_configuration: String,
    version_of_fingerprint_algorithm: i64,
    status: String,
    message_of_failure: Option<String>,
    created_at: String,
    updated_at: String,
    started_at: Option<String>,
    finished_at: Option<String>,
}

#[derive(Debug, FromRow)]
pub(super) struct RowOfSimulationWithAncestry {
    #[sqlx(flatten)]
    simulation: RowOfSimulation,
    id_of_variant: String,
    id_of_prototype: String,
    id_of_project: String,
}

#[derive(Debug, FromRow)]
pub(super) struct RowOfTrial {
    id: String,
    id_of_simulation: String,
    number_of_trial: i64,
    status: String,
    termination_reason: Option<String>,
    json_of_result: Option<String>,
    message_of_failure: Option<String>,
    worker_id: Option<String>,
    created_at: String,
    started_at: Option<String>,
    finished_at: Option<String>,
}

pub(super) fn build_simulation_with_ancestry_from_row(
    row: RowOfSimulationWithAncestry,
) -> Result<SimulationWithAncestry, ErrorOfSimulationPersistence> {
    let id_of_variant = row.id_of_variant.parse::<IdOfVariant>().map_err(|error| {
        ErrorOfSimulationPersistence::InvalidStoredData(format!(
            "invalid variant identifier for simulation: {error}"
        ))
    })?;
    let id_of_prototype = row
        .id_of_prototype
        .parse::<IdOfPrototype>()
        .map_err(|error| {
            ErrorOfSimulationPersistence::InvalidStoredData(format!(
                "invalid owning prototype identifier for simulation: {error}"
            ))
        })?;
    let id_of_project = row.id_of_project.parse::<IdOfProject>().map_err(|error| {
        ErrorOfSimulationPersistence::InvalidStoredData(format!(
            "invalid owning project identifier for simulation: {error}"
        ))
    })?;
    let simulation = build_simulation_from_row(row.simulation)?;

    if simulation.configuration().variant.id != id_of_variant {
        return Err(ErrorOfSimulationPersistence::InvalidStoredData(
            "The stored simulation variant does not match its owning variant row".to_owned(),
        ));
    }

    Ok(SimulationWithAncestry {
        simulation,
        id_of_project,
        id_of_prototype,
    })
}

pub(super) fn build_simulation_from_row(
    row: RowOfSimulation,
) -> Result<Simulation, ErrorOfSimulationPersistence> {
    let id = row.id.parse::<IdOfSimulation>().map_err(|error| {
        ErrorOfSimulationPersistence::InvalidStoredData(format!(
            "invalid simulation identifier: {error}"
        ))
    })?;
    if row.version_of_fingerprint_algorithm
        != super::super::model::VERSION_OF_SIMULATION_CONFIGURATION_FINGERPRINT
    {
        return Err(
            ErrorOfSimulationPersistence::UnsupportedVersionOfFingerprint(
                row.version_of_fingerprint_algorithm,
            ),
        );
    }
    let configuration: ConfigurationOfSimulation =
        serde_json::from_str(&row.json_of_configuration)?;
    if configuration.master_seed != row.master_seed {
        return Err(ErrorOfSimulationPersistence::InvalidStoredData(
            "The stored master seed column does not match the immutable configuration snapshot"
                .to_owned(),
        ));
    }
    let fingerprint = FingerprintOfSimulationConfiguration(row.fingerprint_of_configuration);
    let status = parse_simulation_status(&row.status)?;
    Ok(Simulation::reconstitute(
        id,
        AttributesOfReconstitutedSimulation {
            name: row.name,
            notes: row.notes,
            configuration,
            stored_fingerprint_of_configuration: fingerprint,
            status,
            message_of_failure: row.message_of_failure,
            created_at: row.created_at,
            updated_at: row.updated_at,
            started_at: row.started_at,
            finished_at: row.finished_at,
        },
    )?)
}

pub(super) fn build_trial_from_row(row: RowOfTrial) -> Result<Trial, ErrorOfSimulationPersistence> {
    let id = row.id.parse::<IdOfTrial>().map_err(|error| {
        ErrorOfSimulationPersistence::InvalidStoredData(format!(
            "invalid trial identifier: {error}"
        ))
    })?;
    let id_of_simulation = row
        .id_of_simulation
        .parse::<IdOfSimulation>()
        .map_err(|error| {
            ErrorOfSimulationPersistence::InvalidStoredData(format!(
                "invalid owning simulation identifier: {error}"
            ))
        })?;
    let number = u32::try_from(row.number_of_trial).map_err(|_| {
        ErrorOfSimulationPersistence::InvalidStoredData(
            "Trial number is outside the supported range".to_owned(),
        )
    })?;
    let result = row
        .json_of_result
        .map(|json| serde_json::from_str(&json))
        .transpose()?;
    Ok(Trial::reconstitute(
        id,
        AttributesOfReconstitutedTrial {
            id_of_simulation,
            number,
            status: parse_trial_status(&row.status)?,
            termination_reason: row
                .termination_reason
                .as_deref()
                .map(parse_termination_reason)
                .transpose()?,
            result,
            message_of_failure: row.message_of_failure,
            worker_id: row.worker_id,
            created_at: row.created_at,
            started_at: row.started_at,
            finished_at: row.finished_at,
        },
    )?)
}

pub(super) fn parse_simulation_status(
    value: &str,
) -> Result<StatusOfSimulation, ErrorOfSimulationPersistence> {
    serde_json::from_str(&format!("\"{value}\"")).map_err(|error| {
        ErrorOfSimulationPersistence::InvalidStoredData(format!(
            "invalid simulation status: {error}"
        ))
    })
}

pub(super) fn parse_trial_status(
    value: &str,
) -> Result<StatusOfTrial, ErrorOfSimulationPersistence> {
    serde_json::from_str(&format!("\"{value}\"")).map_err(|error| {
        ErrorOfSimulationPersistence::InvalidStoredData(format!("invalid trial status: {error}"))
    })
}

pub(super) fn parse_termination_reason(
    value: &str,
) -> Result<TerminationReasonOfTrial, ErrorOfSimulationPersistence> {
    serde_json::from_str(&format!("\"{value}\"")).map_err(|error| {
        ErrorOfSimulationPersistence::InvalidStoredData(format!(
            "invalid trial termination reason: {error}"
        ))
    })
}

pub(super) fn database_status_of_simulation(status: StatusOfSimulation) -> &'static str {
    match status {
        StatusOfSimulation::Queued => "queued",
        StatusOfSimulation::Running => "running",
        StatusOfSimulation::Pausing => "pausing",
        StatusOfSimulation::Paused => "paused",
        StatusOfSimulation::Completed => "completed",
        StatusOfSimulation::Cancelled => "cancelled",
        StatusOfSimulation::Failed => "failed",
    }
}

pub(super) fn database_status_of_trial(status: StatusOfTrial) -> &'static str {
    match status {
        StatusOfTrial::Pending => "pending",
        StatusOfTrial::Running => "running",
        StatusOfTrial::Completed => "completed",
        StatusOfTrial::Truncated => "truncated",
        StatusOfTrial::Cancelled => "cancelled",
        StatusOfTrial::Failed => "failed",
        StatusOfTrial::Skipped => "skipped",
    }
}

pub(super) fn database_termination_reason(value: TerminationReasonOfTrial) -> &'static str {
    match value {
        TerminationReasonOfTrial::GameEnded => "gameEnded",
        TerminationReasonOfTrial::MaxTurnLimitReached => "maxTurnLimitReached",
        TerminationReasonOfTrial::ForceCancelled => "forceCancelled",
        TerminationReasonOfTrial::ExecutionFailure => "executionFailure",
        TerminationReasonOfTrial::SimulationStopped => "simulationStopped",
        TerminationReasonOfTrial::SimulationCancelled => "simulationCancelled",
        TerminationReasonOfTrial::SimulationFailed => "simulationFailed",
    }
}
