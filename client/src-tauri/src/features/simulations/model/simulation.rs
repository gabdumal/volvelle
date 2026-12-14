use serde::{Deserialize, Serialize};
use specta::Type;

use super::{
    AttributesOfSimulation, ConfigurationOfSimulation, ErrorOfSimulation,
    FingerprintOfSimulationConfiguration, fingerprint_of_configuration, generate_master_seed,
    validate_attributes, validate_configuration,
};
use crate::{
    features::simulations::validation::{NameOfSimulation, NotesOfSimulation},
    shared::domain::ids::IdOfSimulation,
};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub enum StatusOfSimulation {
    Queued,
    Running,
    Pausing,
    Paused,
    Completed,
    Cancelled,
    Failed,
}

impl StatusOfSimulation {
    pub fn is_terminal(self) -> bool {
        matches!(self, Self::Completed | Self::Cancelled | Self::Failed)
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum EventOfSimulationLifecycle {
    Start,
    RequestPause,
    AcknowledgePause,
    Resume,
    Cancel,
    CancelForTeardown,
    Complete,
    Fail,
}

#[derive(Debug, Clone, PartialEq)]
pub(crate) struct AttributesOfReconstitutedSimulation {
    pub(crate) name: String,
    pub(crate) notes: String,
    pub(crate) configuration: ConfigurationOfSimulation,
    pub(crate) stored_fingerprint_of_configuration: FingerprintOfSimulationConfiguration,
    pub(crate) status: StatusOfSimulation,
    pub(crate) message_of_failure: Option<String>,
    pub(crate) created_at: String,
    pub(crate) updated_at: String,
    pub(crate) started_at: Option<String>,
    pub(crate) finished_at: Option<String>,
}

#[derive(Debug, Clone, PartialEq)]
pub struct Simulation {
    id: IdOfSimulation,
    name: NameOfSimulation,
    notes: NotesOfSimulation,
    configuration: ConfigurationOfSimulation,
    fingerprint_of_configuration: FingerprintOfSimulationConfiguration,
    status: StatusOfSimulation,
    message_of_failure: Option<String>,
    created_at: String,
    updated_at: String,
    started_at: Option<String>,
    finished_at: Option<String>,
}

impl Simulation {
    pub fn build(attributes: AttributesOfSimulation) -> Result<Self, ErrorOfSimulation> {
        let master_seed = generate_master_seed()?;
        Self::build_with_master_seed(attributes, master_seed)
    }

    /// Builds an immutable Simulation with a caller-supplied seed for internal,
    /// reproducible validation workflows. The frontend-facing creation path uses `build`.
    pub(crate) fn build_with_master_seed(
        attributes: AttributesOfSimulation,
        master_seed: i64,
    ) -> Result<Self, ErrorOfSimulation> {
        validate_attributes(&attributes)?;

        let mut assignments = attributes.assignments;
        assignments.sort_by_key(|assignment| assignment.number_of_player);

        let name =
            NameOfSimulation::try_new(attributes.name).map_err(ErrorOfSimulation::InvalidName)?;
        let notes = NotesOfSimulation::try_new(attributes.notes)
            .map_err(ErrorOfSimulation::InvalidNotes)?;
        let configuration = ConfigurationOfSimulation {
            variant: attributes.variant,
            count_of_trials_requested: attributes.count_of_trials_requested,
            master_seed,
            max_turns_per_player: attributes.max_turns_per_player,
            assignments,
            assessment_of_game_randomness: attributes.assessment_of_game_randomness,
            version_of_ludii: attributes.version_of_ludii,
            version_of_java: attributes.version_of_java,
        };

        let fingerprint_of_configuration = fingerprint_of_configuration(&configuration)?;

        Ok(Self {
            id: IdOfSimulation::new_v4(),
            name,
            notes,
            configuration,
            fingerprint_of_configuration,
            status: StatusOfSimulation::Queued,
            message_of_failure: None,
            created_at: String::new(),
            updated_at: String::new(),
            started_at: None,
            finished_at: None,
        })
    }

    pub(crate) fn reconstitute(
        id: IdOfSimulation,
        attributes: AttributesOfReconstitutedSimulation,
    ) -> Result<Self, ErrorOfSimulation> {
        let AttributesOfReconstitutedSimulation {
            name,
            notes,
            configuration,
            stored_fingerprint_of_configuration,
            status,
            message_of_failure,
            created_at,
            updated_at,
            started_at,
            finished_at,
        } = attributes;

        validate_configuration(&configuration)?;
        let expected_fingerprint = fingerprint_of_configuration(&configuration)?;
        if expected_fingerprint != stored_fingerprint_of_configuration {
            return Err(ErrorOfSimulation::InvalidStoredConfigurationFingerprint);
        }
        let name = NameOfSimulation::try_new(name).map_err(ErrorOfSimulation::InvalidName)?;
        let notes = NotesOfSimulation::try_new(notes).map_err(ErrorOfSimulation::InvalidNotes)?;
        Ok(Self {
            id,
            name,
            notes,
            configuration,
            fingerprint_of_configuration: stored_fingerprint_of_configuration,
            status,
            message_of_failure,
            created_at,
            updated_at,
            started_at,
            finished_at,
        })
    }

    /// Updates only the user-editable annotations. The execution snapshot and its
    /// fingerprint deliberately remain immutable after simulation creation.
    pub fn update_annotations(
        &mut self,
        name: String,
        notes: String,
    ) -> Result<(), ErrorOfSimulation> {
        let name = NameOfSimulation::try_new(name).map_err(ErrorOfSimulation::InvalidName)?;
        let notes = NotesOfSimulation::try_new(notes).map_err(ErrorOfSimulation::InvalidNotes)?;

        self.name = name;
        self.notes = notes;
        Ok(())
    }

    pub fn apply_lifecycle_event(
        &mut self,
        event: EventOfSimulationLifecycle,
        failure_message: Option<String>,
    ) -> Result<(), ErrorOfSimulation> {
        let next = match (self.status, event) {
            (StatusOfSimulation::Queued, EventOfSimulationLifecycle::Start) => {
                StatusOfSimulation::Running
            }
            (StatusOfSimulation::Paused, EventOfSimulationLifecycle::Resume) => {
                StatusOfSimulation::Queued
            }
            (StatusOfSimulation::Running, EventOfSimulationLifecycle::RequestPause) => {
                StatusOfSimulation::Pausing
            }
            // Repeated pause requests are idempotent. The coordinator still sends
            // the worker directive only for the first transition from Running.
            (StatusOfSimulation::Pausing, EventOfSimulationLifecycle::RequestPause) => {
                StatusOfSimulation::Pausing
            }
            (StatusOfSimulation::Pausing, EventOfSimulationLifecycle::AcknowledgePause) => {
                StatusOfSimulation::Paused
            }
            (StatusOfSimulation::Paused, EventOfSimulationLifecycle::Cancel)
            | (StatusOfSimulation::Queued, EventOfSimulationLifecycle::CancelForTeardown)
            | (StatusOfSimulation::Paused, EventOfSimulationLifecycle::CancelForTeardown) => {
                StatusOfSimulation::Cancelled
            }
            (
                StatusOfSimulation::Running | StatusOfSimulation::Pausing,
                EventOfSimulationLifecycle::Complete,
            ) => StatusOfSimulation::Completed,
            (
                StatusOfSimulation::Queued
                | StatusOfSimulation::Running
                | StatusOfSimulation::Pausing,
                EventOfSimulationLifecycle::Fail,
            ) => StatusOfSimulation::Failed,
            _ => {
                return Err(ErrorOfSimulation::InvalidLifecycleTransition {
                    current: self.status,
                    event,
                });
            }
        };

        self.status = next;
        self.message_of_failure = if next == StatusOfSimulation::Failed {
            failure_message
        } else {
            None
        };
        Ok(())
    }

    pub fn id(&self) -> &IdOfSimulation {
        &self.id
    }
    pub fn name(&self) -> &NameOfSimulation {
        &self.name
    }
    pub fn notes(&self) -> &NotesOfSimulation {
        &self.notes
    }
    pub fn configuration(&self) -> &ConfigurationOfSimulation {
        &self.configuration
    }
    pub fn fingerprint_of_configuration(&self) -> &FingerprintOfSimulationConfiguration {
        &self.fingerprint_of_configuration
    }
    pub fn status(&self) -> StatusOfSimulation {
        self.status
    }
    pub fn message_of_failure(&self) -> Option<&str> {
        self.message_of_failure.as_deref()
    }
    pub fn created_at(&self) -> &str {
        &self.created_at
    }
    pub fn updated_at(&self) -> &str {
        &self.updated_at
    }
    pub fn started_at(&self) -> Option<&str> {
        self.started_at.as_deref()
    }
    pub fn finished_at(&self) -> Option<&str> {
        self.finished_at.as_deref()
    }
}
