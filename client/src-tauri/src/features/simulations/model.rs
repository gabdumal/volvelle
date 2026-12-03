use std::collections::BTreeMap;

use serde::{Deserialize, Serialize};
use serde_json::Value;
use sha2::{Digest, Sha256};
use thiserror::Error;

use super::validation::{NameOfSimulation, NotesOfSimulation};
use crate::features::variants::model::MetadataOfGame;
use crate::shared::domain::ids::{IdOfSimulation, IdOfTrial, IdOfVariant};

pub const VERSION_OF_SIMULATION_CONFIGURATION_FINGERPRINT: i64 = 4;
pub const DOMAIN_SEPARATOR_OF_LUDII_SOURCE_FINGERPRINT: &[u8] = b"volvelle-ludii-source-v1\0";
pub const DOMAIN_SEPARATOR_OF_SIMULATION_CONFIGURATION_FINGERPRINT: &[u8] =
    b"volvelle-simulation-configuration-v4\0";
pub const VERSION_OF_TRIAL_SEED_DERIVATION: u32 = 1;
pub const DOMAIN_SEPARATOR_OF_TRIAL_SEED: &[u8] = b"volvelle-trial-seed-v1\0";
pub const VERSION_OF_LUDII_TRIAL_SERIALIZATION: u32 = 1;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum SeedabilityOfRandomSource {
    Guaranteed,
    NotGuaranteed,
    Unverified,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct AssessmentOfRandomSource {
    pub seedability: SeedabilityOfRandomSource,
    #[serde(default)]
    pub details: Vec<String>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct ConfigurationOfAgent {
    pub max_seconds_per_move: Option<f64>,
    pub max_iterations_per_move: Option<u32>,
    pub max_search_depth_per_move: Option<u32>,
    pub leniency: Option<f64>,
    #[serde(default = "empty_object")]
    pub parameters: Value,
}

impl Default for ConfigurationOfAgent {
    fn default() -> Self {
        Self {
            max_seconds_per_move: None,
            max_iterations_per_move: None,
            max_search_depth_per_move: None,
            leniency: None,
            parameters: empty_object(),
        }
    }
}

fn empty_object() -> Value {
    Value::Object(Default::default())
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct AssignmentOfAgentToPlayer {
    /// Player position this agent controls at trial initialization.
    pub number_of_player: u32,
    /// Stable agent identity within the trial; it does not change when players swap.
    pub slot_of_agent: u32,
    pub registered_agent_name: String,
    pub configuration: ConfigurationOfAgent,
    pub assessment_of_randomness: AssessmentOfRandomSource,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct SnapshotOfVariant {
    pub id: IdOfVariant,
    /// Immutable source text captured at simulation creation; later prototype changes cannot affect execution.
    pub content_of_source: String,
    pub fingerprint_of_source_content: String,
    pub fingerprint: String,
    pub options_in_effect: Vec<String>,
    pub metadata_of_game: MetadataOfGame,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct ConfigurationOfSimulation {
    pub variant: SnapshotOfVariant,
    pub count_of_trials_requested: u32,
    /// OS-generated master seed. Never supplied or selected by the frontend.
    pub master_seed: i64,
    pub max_turns_per_player: Option<u32>,
    pub assignments: Vec<AssignmentOfAgentToPlayer>,
    pub assessment_of_game_randomness: AssessmentOfRandomSource,
    pub version_of_ludii: String,
    pub version_of_java: String,
    pub version_of_trial_seed_derivation: u32,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FingerprintOfSimulationConfiguration(pub String);

#[derive(Debug, Clone, PartialEq)]
pub struct AttributesOfSimulation {
    pub name: String,
    pub notes: String,
    pub variant: SnapshotOfVariant,
    pub count_of_trials_requested: u32,
    pub max_turns_per_player: Option<u32>,
    pub assignments: Vec<AssignmentOfAgentToPlayer>,
    pub assessment_of_game_randomness: AssessmentOfRandomSource,
    pub version_of_ludii: String,
    pub version_of_java: String,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum StatusOfSimulation {
    Queued,
    Running,
    Pausing,
    Paused,
    Stopping,
    Cancelling,
    Completed,
    Stopped,
    Cancelled,
    Failed,
}

impl StatusOfSimulation {
    pub fn is_terminal(self) -> bool {
        matches!(
            self,
            Self::Completed | Self::Stopped | Self::Cancelled | Self::Failed
        )
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum EventOfSimulationLifecycle {
    Start,
    RequestPause,
    AcknowledgePause,
    Resume,
    RequestStop,
    FinishStop,
    RequestCancel,
    FinishCancel,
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
        validate_attributes(&attributes)?;

        let mut assignments = attributes.assignments;
        assignments.sort_by_key(|assignment| assignment.number_of_player);

        let master_seed = generate_master_seed()?;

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
            version_of_trial_seed_derivation: VERSION_OF_TRIAL_SEED_DERIVATION,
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
            (StatusOfSimulation::Pausing, EventOfSimulationLifecycle::AcknowledgePause) => {
                StatusOfSimulation::Paused
            }
            (StatusOfSimulation::Queued, EventOfSimulationLifecycle::RequestStop)
            | (StatusOfSimulation::Paused, EventOfSimulationLifecycle::RequestStop) => {
                StatusOfSimulation::Stopped
            }
            (StatusOfSimulation::Running, EventOfSimulationLifecycle::RequestStop)
            | (StatusOfSimulation::Pausing, EventOfSimulationLifecycle::RequestStop) => {
                StatusOfSimulation::Stopping
            }
            (StatusOfSimulation::Stopping, EventOfSimulationLifecycle::FinishStop) => {
                StatusOfSimulation::Stopped
            }
            (StatusOfSimulation::Queued, EventOfSimulationLifecycle::RequestCancel)
            | (StatusOfSimulation::Paused, EventOfSimulationLifecycle::RequestCancel) => {
                StatusOfSimulation::Cancelled
            }
            (
                StatusOfSimulation::Running
                | StatusOfSimulation::Pausing
                | StatusOfSimulation::Stopping,
                EventOfSimulationLifecycle::RequestCancel,
            ) => StatusOfSimulation::Cancelling,
            (StatusOfSimulation::Cancelling, EventOfSimulationLifecycle::FinishCancel) => {
                StatusOfSimulation::Cancelled
            }
            (
                StatusOfSimulation::Running | StatusOfSimulation::Pausing,
                EventOfSimulationLifecycle::Complete,
            ) => StatusOfSimulation::Completed,
            (
                StatusOfSimulation::Queued
                | StatusOfSimulation::Running
                | StatusOfSimulation::Pausing
                | StatusOfSimulation::Paused,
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

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum StatusOfTrial {
    Pending,
    Running,
    Completed,
    Truncated,
    Cancelled,
    Failed,
    Skipped,
}

impl StatusOfTrial {
    pub fn is_terminal(self) -> bool {
        matches!(
            self,
            Self::Completed | Self::Truncated | Self::Cancelled | Self::Failed | Self::Skipped
        )
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum TerminationReasonOfTrial {
    GameEnded,
    MaxTurnLimitReached,
    ForceCancelled,
    ExecutionFailure,
    SimulationStopped,
    SimulationCancelled,
    SimulationFailed,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum PurposeOfTrialSeed {
    Game,
    Playout,
    Agent { slot_of_agent: u32 },
}

/// Hashes the exact immutable `.lud` source content using a domain-separated digest.
pub fn fingerprint_of_ludii_source(content: &str) -> String {
    let mut digest = Sha256::new();
    digest.update(DOMAIN_SEPARATOR_OF_LUDII_SOURCE_FINGERPRINT);
    digest.update((content.len() as u64).to_be_bytes());
    digest.update(content.as_bytes());
    format!("sha256:v1:{:x}", digest.finalize())
}

/// Generate a fresh master seed from the operating system random source.
/// This value is internal to a simulation and is never accepted from the GUI.
fn generate_master_seed() -> Result<i64, ErrorOfSimulation> {
    let mut bytes = [0_u8; 8];
    getrandom::fill(&mut bytes)
        .map_err(|error| ErrorOfSimulation::MasterSeedGenerationFailed(error.to_string()))?;
    Ok(i64::from_be_bytes(bytes))
}

/// Derives independent, stable child seeds from a simulation's master seed,
/// trial number and random-stream purpose. Derivation is independent of worker
/// identity, execution order and entity identifiers.
pub fn derive_seed_of_trial(
    master_seed: i64,
    number_of_trial: u32,
    purpose: PurposeOfTrialSeed,
) -> i64 {
    let mut digest = Sha256::new();
    digest.update(DOMAIN_SEPARATOR_OF_TRIAL_SEED);
    digest.update(master_seed.to_be_bytes());
    digest.update(number_of_trial.to_be_bytes());
    match purpose {
        PurposeOfTrialSeed::Game => digest.update([0_u8]),
        PurposeOfTrialSeed::Playout => digest.update([1_u8]),
        PurposeOfTrialSeed::Agent { slot_of_agent } => {
            digest.update([2_u8]);
            digest.update(slot_of_agent.to_be_bytes());
        }
    }
    let digest = digest.finalize();
    i64::from_be_bytes(
        digest[..8]
            .try_into()
            .expect("SHA-256 contains at least eight bytes"),
    )
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct RankOfPlayer {
    pub number_of_player: u32,
    pub rank: f64,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct MappingOfPlayerToAgent {
    pub number_of_player: u32,
    pub slot_of_agent: u32,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct TimingOfAgent {
    pub slot_of_agent: u32,
    pub count_of_decisions: u32,
    pub total_thinking_time_in_milliseconds: u64,
}

/// Counts one decision opportunity for a player, not individual sub-actions
/// that may be composed into a Ludii Move. Simultaneous steps count once per
/// active player who is asked to decide.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct TurnsOfPlayer {
    pub number_of_player: u32,
    pub count_of_turns: u32,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct ResultOfTrial {
    pub termination_reason: TerminationReasonOfTrial,
    pub number_of_winning_player: Option<u32>,
    pub ranking: Vec<RankOfPlayer>,
    pub end_type: Option<String>,
    pub count_of_setup_moves: u32,
    pub count_of_playout_moves: u32,
    pub mappings_of_players_to_agents_at_initialization: Vec<MappingOfPlayerToAgent>,
    pub mappings_of_players_to_agents_at_completion: Vec<MappingOfPlayerToAgent>,
    pub timings_of_agents: Vec<TimingOfAgent>,
    pub turns_of_players: Vec<TurnsOfPlayer>,
    pub duration_in_milliseconds: u64,
    pub version_of_move_serialization: u32,
    pub serialized_moves: Vec<String>,
}

#[derive(Debug, Clone, PartialEq)]
pub(crate) struct AttributesOfReconstitutedTrial {
    pub(crate) id_of_simulation: IdOfSimulation,
    pub(crate) number: u32,
    pub(crate) status: StatusOfTrial,
    pub(crate) termination_reason: Option<TerminationReasonOfTrial>,
    pub(crate) result: Option<ResultOfTrial>,
    pub(crate) message_of_failure: Option<String>,
    pub(crate) worker_id: Option<String>,
    pub(crate) created_at: String,
    pub(crate) started_at: Option<String>,
    pub(crate) finished_at: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Trial {
    id: IdOfTrial,
    id_of_simulation: IdOfSimulation,
    number: u32,
    status: StatusOfTrial,
    termination_reason: Option<TerminationReasonOfTrial>,
    result: Option<ResultOfTrial>,
    message_of_failure: Option<String>,
    worker_id: Option<String>,
    created_at: String,
    started_at: Option<String>,
    finished_at: Option<String>,
}

impl Trial {
    pub fn build(id_of_simulation: IdOfSimulation, number: u32) -> Result<Self, ErrorOfSimulation> {
        if number == 0 {
            return Err(ErrorOfSimulation::InvalidTrialNumber);
        }
        Ok(Self {
            id: IdOfTrial::new_v4(),
            id_of_simulation,
            number,
            status: StatusOfTrial::Pending,
            termination_reason: None,
            result: None,
            message_of_failure: None,
            worker_id: None,
            created_at: String::new(),
            started_at: None,
            finished_at: None,
        })
    }

    pub(crate) fn reconstitute(
        id: IdOfTrial,
        attributes: AttributesOfReconstitutedTrial,
    ) -> Result<Self, ErrorOfSimulation> {
        let AttributesOfReconstitutedTrial {
            id_of_simulation,
            number,
            status,
            termination_reason,
            result,
            message_of_failure,
            worker_id,
            created_at,
            started_at,
            finished_at,
        } = attributes;
        let mut trial = Self {
            id,
            id_of_simulation,
            number,
            status,
            termination_reason,
            result,
            message_of_failure,
            worker_id,
            created_at,
            started_at,
            finished_at,
        };
        trial.validate_state()?;
        Ok(trial)
    }

    pub fn start(&mut self) -> Result<(), ErrorOfSimulation> {
        if self.status != StatusOfTrial::Pending {
            return Err(ErrorOfSimulation::InvalidTrialTransition);
        }
        self.status = StatusOfTrial::Running;
        Ok(())
    }

    pub fn complete(&mut self, result: ResultOfTrial) -> Result<(), ErrorOfSimulation> {
        self.finish(StatusOfTrial::Completed, result)
    }

    pub fn truncate(&mut self, result: ResultOfTrial) -> Result<(), ErrorOfSimulation> {
        self.finish(StatusOfTrial::Truncated, result)
    }

    pub fn cancel(&mut self, result: Option<ResultOfTrial>) -> Result<(), ErrorOfSimulation> {
        if self.status != StatusOfTrial::Running {
            return Err(ErrorOfSimulation::InvalidTrialTransition);
        }
        if let Some(result) = result.as_ref() {
            validate_result_for_status(StatusOfTrial::Cancelled, result)?;
        }
        self.status = StatusOfTrial::Cancelled;
        self.termination_reason = Some(TerminationReasonOfTrial::ForceCancelled);
        self.result = result;
        Ok(())
    }

    pub fn fail(&mut self, message: String) -> Result<(), ErrorOfSimulation> {
        if self.status != StatusOfTrial::Running {
            return Err(ErrorOfSimulation::InvalidTrialTransition);
        }
        self.status = StatusOfTrial::Failed;
        self.termination_reason = Some(TerminationReasonOfTrial::ExecutionFailure);
        self.message_of_failure = Some(message);
        Ok(())
    }

    pub fn skip(&mut self, reason: TerminationReasonOfTrial) -> Result<(), ErrorOfSimulation> {
        if self.status != StatusOfTrial::Pending
            || !matches!(
                reason,
                TerminationReasonOfTrial::SimulationStopped
                    | TerminationReasonOfTrial::SimulationCancelled
                    | TerminationReasonOfTrial::SimulationFailed
            )
        {
            return Err(ErrorOfSimulation::InvalidTrialTransition);
        }
        self.status = StatusOfTrial::Skipped;
        self.termination_reason = Some(reason);
        Ok(())
    }

    fn finish(
        &mut self,
        status: StatusOfTrial,
        result: ResultOfTrial,
    ) -> Result<(), ErrorOfSimulation> {
        if self.status != StatusOfTrial::Running {
            return Err(ErrorOfSimulation::InvalidTrialTransition);
        }
        validate_result_for_status(status, &result)?;
        self.status = status;
        self.termination_reason = Some(result.termination_reason);
        self.result = Some(result);
        Ok(())
    }

    fn validate_state(&mut self) -> Result<(), ErrorOfSimulation> {
        if self
            .worker_id
            .as_ref()
            .is_some_and(|worker_id| worker_id.trim().is_empty())
            || (self.status == StatusOfTrial::Pending && self.worker_id.is_some())
        {
            return Err(ErrorOfSimulation::InvalidStoredTrialState);
        }
        match (self.status, self.termination_reason, self.result.as_ref()) {
            (StatusOfTrial::Pending | StatusOfTrial::Running, None, None) => Ok(()),
            (StatusOfTrial::Failed, Some(TerminationReasonOfTrial::ExecutionFailure), None) => {
                Ok(())
            }
            (
                StatusOfTrial::Skipped,
                Some(
                    TerminationReasonOfTrial::SimulationStopped
                    | TerminationReasonOfTrial::SimulationCancelled
                    | TerminationReasonOfTrial::SimulationFailed,
                ),
                None,
            ) => Ok(()),
            (StatusOfTrial::Cancelled, Some(TerminationReasonOfTrial::ForceCancelled), None) => {
                Ok(())
            }
            (
                StatusOfTrial::Completed | StatusOfTrial::Truncated | StatusOfTrial::Cancelled,
                Some(reason),
                Some(result),
            ) if reason == result.termination_reason => {
                validate_result_for_status(self.status, result)
            }
            _ => Err(ErrorOfSimulation::InvalidStoredTrialState),
        }
    }

    pub fn id(&self) -> &IdOfTrial {
        &self.id
    }
    pub fn id_of_simulation(&self) -> &IdOfSimulation {
        &self.id_of_simulation
    }
    pub fn number(&self) -> u32 {
        self.number
    }
    pub fn status(&self) -> StatusOfTrial {
        self.status
    }
    pub fn termination_reason(&self) -> Option<TerminationReasonOfTrial> {
        self.termination_reason
    }
    pub fn result(&self) -> Option<&ResultOfTrial> {
        self.result.as_ref()
    }
    pub fn worker_id(&self) -> Option<&str> {
        self.worker_id.as_deref()
    }
    pub fn message_of_failure(&self) -> Option<&str> {
        self.message_of_failure.as_deref()
    }
    pub fn created_at(&self) -> &str {
        &self.created_at
    }
    pub fn started_at(&self) -> Option<&str> {
        self.started_at.as_deref()
    }
    pub fn finished_at(&self) -> Option<&str> {
        self.finished_at.as_deref()
    }
}

fn validate_result_for_status(
    status: StatusOfTrial,
    result: &ResultOfTrial,
) -> Result<(), ErrorOfSimulation> {
    let expected_reason = match status {
        StatusOfTrial::Completed => TerminationReasonOfTrial::GameEnded,
        StatusOfTrial::Truncated => TerminationReasonOfTrial::MaxTurnLimitReached,
        StatusOfTrial::Cancelled => TerminationReasonOfTrial::ForceCancelled,
        _ => return Err(ErrorOfSimulation::InvalidTrialTransition),
    };
    if result.termination_reason != expected_reason {
        return Err(ErrorOfSimulation::InvalidTrialResult);
    }
    if status == StatusOfTrial::Completed {
        if result.ranking.is_empty()
            || result.ranking.iter().any(|rank| {
                rank.number_of_player == 0 || !rank.rank.is_finite() || rank.rank <= 0.0
            })
        {
            return Err(ErrorOfSimulation::InvalidTrialRanking);
        }
        if result
            .ranking
            .iter()
            .map(|rank| rank.number_of_player)
            .collect::<std::collections::BTreeSet<_>>()
            .len()
            != result.ranking.len()
        {
            return Err(ErrorOfSimulation::InvalidTrialRanking);
        }
        if result.number_of_winning_player.is_some_and(|winner| {
            !result
                .ranking
                .iter()
                .any(|rank| rank.number_of_player == winner)
        }) {
            return Err(ErrorOfSimulation::InvalidTrialRanking);
        }
    } else if result.number_of_winning_player.is_some() || !result.ranking.is_empty() {
        return Err(ErrorOfSimulation::IncompleteTrialCannotHaveOutcome);
    }
    let unique_players = result
        .turns_of_players
        .iter()
        .map(|turns| turns.number_of_player)
        .collect::<std::collections::BTreeSet<_>>();
    if unique_players.len() != result.turns_of_players.len()
        || result
            .turns_of_players
            .iter()
            .any(|turns| turns.number_of_player == 0)
    {
        return Err(ErrorOfSimulation::InvalidTrialTurnCounts);
    }
    if result.version_of_move_serialization == 0 {
        return Err(ErrorOfSimulation::InvalidMoveSerializationVersion);
    }
    Ok(())
}

pub(crate) fn validate_result_for_configuration(
    configuration: &ConfigurationOfSimulation,
    status: StatusOfTrial,
    result: &ResultOfTrial,
) -> Result<(), ErrorOfSimulation> {
    validate_result_for_status(status, result)?;

    // A force-cancelled trial may not have completed initialization. Preserve any
    // partial payload without pretending it is a complete game result.
    if status == StatusOfTrial::Cancelled {
        return Ok(());
    }

    let count_of_players = usize::try_from(
        configuration
            .variant
            .metadata_of_game
            .count_of_players
            .unwrap_or_default(),
    )
    .map_err(|_| ErrorOfSimulation::InvalidPlayerCount)?;
    let expected_initial_mapping = configuration
        .assignments
        .iter()
        .map(|assignment| MappingOfPlayerToAgent {
            number_of_player: assignment.number_of_player,
            slot_of_agent: assignment.slot_of_agent,
        })
        .collect::<Vec<_>>();

    validate_complete_player_agent_mapping(
        &result.mappings_of_players_to_agents_at_initialization,
        count_of_players,
    )?;
    validate_complete_player_agent_mapping(
        &result.mappings_of_players_to_agents_at_completion,
        count_of_players,
    )?;

    let mut actual_initial_mapping = result
        .mappings_of_players_to_agents_at_initialization
        .clone();
    actual_initial_mapping.sort_by_key(|mapping| mapping.number_of_player);
    let mut expected_initial_mapping = expected_initial_mapping;
    expected_initial_mapping.sort_by_key(|mapping| mapping.number_of_player);
    if actual_initial_mapping != expected_initial_mapping {
        return Err(ErrorOfSimulation::InvalidInitialPlayerAgentMapping);
    }

    if status == StatusOfTrial::Completed {
        let players_in_ranking = result
            .ranking
            .iter()
            .map(|rank| rank.number_of_player)
            .collect::<std::collections::BTreeSet<_>>();
        let expected_players =
            (1..=count_of_players as u32).collect::<std::collections::BTreeSet<_>>();
        if players_in_ranking != expected_players {
            return Err(ErrorOfSimulation::InvalidTrialRanking);
        }
    }

    let valid_number_of_players = 1..=count_of_players as u32;
    if result
        .turns_of_players
        .iter()
        .any(|turns| !valid_number_of_players.contains(&turns.number_of_player))
        || result.timings_of_agents.iter().any(|timing| {
            timing.slot_of_agent == 0 || timing.slot_of_agent as usize > count_of_players
        })
    {
        return Err(ErrorOfSimulation::InvalidTrialResultMapping);
    }

    let unique_slot_of_agents = result
        .timings_of_agents
        .iter()
        .map(|timing| timing.slot_of_agent)
        .collect::<std::collections::BTreeSet<_>>();
    if unique_slot_of_agents.len() != result.timings_of_agents.len() {
        return Err(ErrorOfSimulation::InvalidTrialResultMapping);
    }

    if let Some(max_turns_per_player) = configuration.max_turns_per_player {
        if result
            .turns_of_players
            .iter()
            .any(|turns| turns.count_of_turns > max_turns_per_player)
        {
            return Err(ErrorOfSimulation::InvalidTrialTurnCounts);
        }
        if status == StatusOfTrial::Truncated
            && !result
                .turns_of_players
                .iter()
                .any(|turns| turns.count_of_turns == max_turns_per_player)
        {
            return Err(ErrorOfSimulation::InvalidTrialTurnCounts);
        }
    } else if status == StatusOfTrial::Truncated {
        return Err(ErrorOfSimulation::InvalidTrialResult);
    }

    Ok(())
}

fn validate_complete_player_agent_mapping(
    mapping: &[MappingOfPlayerToAgent],
    count_of_players: usize,
) -> Result<(), ErrorOfSimulation> {
    let number_of_players = mapping
        .iter()
        .map(|entry| entry.number_of_player)
        .collect::<std::collections::BTreeSet<_>>();
    let slot_of_agents = mapping
        .iter()
        .map(|entry| entry.slot_of_agent)
        .collect::<std::collections::BTreeSet<_>>();
    let expected = (1..=count_of_players as u32).collect::<std::collections::BTreeSet<_>>();
    if mapping.len() != count_of_players
        || number_of_players != expected
        || slot_of_agents != expected
    {
        return Err(ErrorOfSimulation::InvalidTrialResultMapping);
    }
    Ok(())
}

fn validate_attributes(attributes: &AttributesOfSimulation) -> Result<(), ErrorOfSimulation> {
    if attributes.count_of_trials_requested == 0 {
        return Err(ErrorOfSimulation::InvalidRequestedTrialCount);
    }
    if attributes.max_turns_per_player == Some(0) {
        return Err(ErrorOfSimulation::InvalidMaximumTurnLimit);
    }
    if attributes.version_of_ludii.trim().is_empty() || attributes.version_of_java.trim().is_empty()
    {
        return Err(ErrorOfSimulation::MissingRuntimeVersion);
    }
    validate_variant_snapshot(&attributes.variant)?;
    validate_assignments(
        &attributes.assignments,
        attributes.variant.metadata_of_game.count_of_players,
    )?;
    for reason in &attributes.assessment_of_game_randomness.details {
        if reason.trim().is_empty() {
            return Err(ErrorOfSimulation::InvalidRandomnessAssessment);
        }
    }
    Ok(())
}

fn validate_configuration(
    configuration: &ConfigurationOfSimulation,
) -> Result<(), ErrorOfSimulation> {
    let attributes = AttributesOfSimulation {
        variant: configuration.variant.clone(),
        count_of_trials_requested: configuration.count_of_trials_requested,
        max_turns_per_player: configuration.max_turns_per_player,
        assignments: configuration.assignments.clone(),
        assessment_of_game_randomness: configuration.assessment_of_game_randomness.clone(),
        version_of_ludii: configuration.version_of_ludii.clone(),
        version_of_java: configuration.version_of_java.clone(),
        name: "Simulation".to_owned(),
        notes: String::new(),
    };
    validate_attributes(&attributes)
}

fn validate_variant_snapshot(variant: &SnapshotOfVariant) -> Result<(), ErrorOfSimulation> {
    if variant.content_of_source.trim().is_empty()
        || variant.fingerprint.trim().is_empty()
        || variant.fingerprint_of_source_content.trim().is_empty()
        || fingerprint_of_ludii_source(&variant.content_of_source)
            != variant.fingerprint_of_source_content
    {
        return Err(ErrorOfSimulation::InvalidVariantSnapshot);
    }
    if variant
        .metadata_of_game
        .count_of_players
        .unwrap_or_default()
        <= 0
    {
        return Err(ErrorOfSimulation::InvalidPlayerCount);
    }
    if variant
        .options_in_effect
        .iter()
        .any(|option| option.trim().is_empty())
    {
        return Err(ErrorOfSimulation::InvalidVariantSnapshot);
    }
    Ok(())
}

fn validate_assignments(
    assignments: &[AssignmentOfAgentToPlayer],
    count_of_players: Option<i32>,
) -> Result<(), ErrorOfSimulation> {
    let Some(count_of_players) = count_of_players.filter(|count| *count > 0) else {
        return Err(ErrorOfSimulation::InvalidPlayerCount);
    };
    if assignments.len() != count_of_players as usize {
        return Err(ErrorOfSimulation::IncompleteAgentAssignments);
    }
    let mut players = assignments
        .iter()
        .map(|assignment| assignment.number_of_player)
        .collect::<Vec<_>>();
    players.sort_unstable();
    if players != (1..=count_of_players as u32).collect::<Vec<_>>() {
        return Err(ErrorOfSimulation::InvalidAgentAssignments);
    }
    for assignment in assignments {
        if assignment.slot_of_agent != assignment.number_of_player {
            return Err(ErrorOfSimulation::InvalidAgentAssignments);
        }
        if assignment.registered_agent_name.trim().is_empty() {
            return Err(ErrorOfSimulation::InvalidAgentName);
        }
        if let Some(seconds) = assignment.configuration.max_seconds_per_move
            && (!seconds.is_finite() || seconds <= 0.0)
        {
            return Err(ErrorOfSimulation::InvalidAgentLimit);
        }
        if assignment.configuration.max_iterations_per_move == Some(0)
            || assignment.configuration.max_search_depth_per_move == Some(0)
        {
            return Err(ErrorOfSimulation::InvalidAgentLimit);
        }
        if assignment
            .configuration
            .leniency
            .is_some_and(|value| !value.is_finite())
        {
            return Err(ErrorOfSimulation::InvalidAgentLimit);
        }
        if !assignment.configuration.parameters.is_object() {
            return Err(ErrorOfSimulation::AgentParametersMustBeObject);
        }
        if assignment
            .configuration
            .parameters
            .as_object()
            .is_some_and(|parameters| !parameters.is_empty())
        {
            return Err(ErrorOfSimulation::AgentParametersNotSupported);
        }
        if assignment
            .assessment_of_randomness
            .details
            .iter()
            .any(|detail| detail.trim().is_empty())
        {
            return Err(ErrorOfSimulation::InvalidRandomnessAssessment);
        }
    }
    Ok(())
}

pub(crate) fn fingerprint_of_configuration(
    configuration: &ConfigurationOfSimulation,
) -> Result<FingerprintOfSimulationConfiguration, ErrorOfSimulation> {
    let mut payload = serde_json::to_value(configuration)?;
    if let Some(object) = payload.as_object_mut() {
        object.remove("masterSeed");
        if let Some(variant) = object.get_mut("variant").and_then(Value::as_object_mut) {
            // Variant IDs are database identities. The source and effective configuration
            // fingerprints identify the game data, even across duplicate imports.
            variant.remove("id");
            if let Some(options) = variant
                .get_mut("optionsInEffect")
                .and_then(Value::as_array_mut)
            {
                options.sort_by_key(|option| option.as_str().unwrap_or_default().to_owned());
            }
        }
        object.remove("assessmentOfGameRandomness");
        if let Some(assignments) = object.get_mut("assignments").and_then(Value::as_array_mut) {
            for assignment in assignments {
                if let Some(assignment) = assignment.as_object_mut() {
                    assignment.remove("assessmentOfRandomness");
                }
            }
        }
    }
    let canonical = canonicalize_json(payload);
    let bytes = serde_json::to_vec(&canonical)?;
    let mut digest = Sha256::new();
    digest.update(DOMAIN_SEPARATOR_OF_SIMULATION_CONFIGURATION_FINGERPRINT);
    digest.update(VERSION_OF_SIMULATION_CONFIGURATION_FINGERPRINT.to_be_bytes());
    digest.update(bytes);
    let digest = digest.finalize();
    Ok(FingerprintOfSimulationConfiguration(format!("{digest:x}")))
}

fn canonicalize_json(value: Value) -> Value {
    match value {
        Value::Array(values) => Value::Array(values.into_iter().map(canonicalize_json).collect()),
        Value::Object(object) => {
            let mut entries = object.into_iter().collect::<Vec<_>>();
            entries.sort_by(|left, right| left.0.cmp(&right.0));
            let canonical = entries
                .into_iter()
                .map(|(key, value)| (key, canonicalize_json(value)))
                .collect::<BTreeMap<_, _>>();
            Value::Object(canonical.into_iter().collect())
        }
        scalar => scalar,
    }
}

#[derive(Debug, Error)]
pub enum ErrorOfSimulation {
    #[error("Simulation name is invalid: {0}")]
    InvalidName(#[source] super::validation::ErrorOfNameOfSimulation),
    #[error("Simulation notes are invalid: {0}")]
    InvalidNotes(#[source] super::validation::ErrorOfNotesOfSimulation),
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

#[cfg(test)]
mod tests {
    use super::*;

    fn attributes(
        game_seedability: SeedabilityOfRandomSource,
        agent_seedability: SeedabilityOfRandomSource,
    ) -> AttributesOfSimulation {
        AttributesOfSimulation {
            name: "Tournament".to_owned(),
            notes: String::new(),
            variant: SnapshotOfVariant {
                id: IdOfVariant::new_v4(),
                content_of_source: "(game \"test\")".to_owned(),
                fingerprint_of_source_content: fingerprint_of_ludii_source("(game \"test\")"),
                fingerprint: "variant-fingerprint".to_owned(),
                options_in_effect: vec!["Board Size/3x3".to_owned()],
                metadata_of_game: MetadataOfGame {
                    name: Some("Tic-Tac-Toe".to_owned()),
                    count_of_players: Some(2),
                    count_of_board_sites: Some(9),
                },
            },
            count_of_trials_requested: 10,
            max_turns_per_player: Some(100),
            assignments: (1..=2)
                .map(|number_of_player| AssignmentOfAgentToPlayer {
                    number_of_player,
                    slot_of_agent: number_of_player,
                    registered_agent_name: format!("Agent {number_of_player}"),
                    configuration: ConfigurationOfAgent::default(),
                    assessment_of_randomness: AssessmentOfRandomSource {
                        seedability: agent_seedability,
                        details: if agent_seedability == SeedabilityOfRandomSource::Guaranteed {
                            vec![]
                        } else {
                            vec!["Agent randomness is not fully controlled".to_owned()]
                        },
                    },
                })
                .collect(),
            assessment_of_game_randomness: AssessmentOfRandomSource {
                seedability: game_seedability,
                details: if game_seedability == SeedabilityOfRandomSource::Guaranteed {
                    vec![]
                } else {
                    vec!["Game contains an unseedable random source".to_owned()]
                },
            },
            version_of_ludii: "1.3.14".to_owned(),
            version_of_java: "25.0.5".to_owned(),
        }
    }

    #[test]
    fn updating_annotations_preserves_the_immutable_execution_configuration() {
        let mut simulation = Simulation::build(attributes(
            SeedabilityOfRandomSource::Guaranteed,
            SeedabilityOfRandomSource::Guaranteed,
        ))
        .unwrap();
        let original_configuration = simulation.configuration().clone();
        let original_fingerprint = simulation.fingerprint_of_configuration().clone();

        simulation
            .update_annotations("Renamed simulation".to_owned(), "Updated notes".to_owned())
            .unwrap();

        assert_eq!(simulation.name().as_ref(), "Renamed simulation");
        assert_eq!(simulation.notes().as_ref(), "Updated notes");
        assert_eq!(simulation.configuration(), &original_configuration);
        assert_eq!(
            simulation.fingerprint_of_configuration(),
            &original_fingerprint
        );
    }

    #[test]
    fn invalid_annotation_update_does_not_partially_modify_the_simulation() {
        let mut simulation = Simulation::build(attributes(
            SeedabilityOfRandomSource::Guaranteed,
            SeedabilityOfRandomSource::Guaranteed,
        ))
        .unwrap();
        let original = simulation.clone();

        assert!(
            simulation
                .update_annotations("   ".to_owned(), "Updated notes".to_owned())
                .is_err()
        );
        assert_eq!(simulation, original);
    }

    #[test]
    fn derives_stable_independent_trial_seeds_without_using_entity_identifiers() {
        assert_eq!(
            derive_seed_of_trial(42, 1, PurposeOfTrialSeed::Game),
            -3_370_389_678_513_401_167,
        );
        assert_eq!(
            derive_seed_of_trial(42, 1, PurposeOfTrialSeed::Playout),
            -5_699_985_167_364_840_940,
        );
        assert_eq!(
            derive_seed_of_trial(42, 1, PurposeOfTrialSeed::Agent { slot_of_agent: 1 }),
            -134_759_589_929_262_118,
        );
        assert_ne!(
            derive_seed_of_trial(42, 1, PurposeOfTrialSeed::Agent { slot_of_agent: 1 }),
            derive_seed_of_trial(42, 1, PurposeOfTrialSeed::Agent { slot_of_agent: 2 }),
        );
        assert_ne!(
            derive_seed_of_trial(42, 1, PurposeOfTrialSeed::Game),
            derive_seed_of_trial(42, 2, PurposeOfTrialSeed::Game),
        );
    }

    #[test]
    fn cancelled_trial_can_be_persisted_without_a_result_after_worker_termination() {
        let mut trial = Trial::build(IdOfSimulation::new_v4(), 1).unwrap();
        trial.start().unwrap();
        trial.cancel(None).unwrap();
        assert_eq!(trial.status(), StatusOfTrial::Cancelled);
        assert_eq!(
            trial.termination_reason(),
            Some(TerminationReasonOfTrial::ForceCancelled)
        );
        assert!(trial.result().is_none());
        assert!(trial.status().is_terminal());
    }

    #[test]
    fn skipped_trials_are_terminal_but_not_completed() {
        let mut trial = Trial::build(IdOfSimulation::new_v4(), 1).unwrap();
        trial
            .skip(TerminationReasonOfTrial::SimulationStopped)
            .unwrap();
        assert!(trial.status().is_terminal());
        assert_eq!(trial.status(), StatusOfTrial::Skipped);
    }

    #[test]
    fn each_simulation_gets_an_independent_master_seed_and_keeps_seedability_diagnostics() {
        let attributes = attributes(
            SeedabilityOfRandomSource::Guaranteed,
            SeedabilityOfRandomSource::NotGuaranteed,
        );
        let first = Simulation::build(attributes.clone()).unwrap();
        let second = Simulation::build(attributes).unwrap();

        assert_ne!(
            first.configuration().master_seed,
            second.configuration().master_seed
        );
        assert_eq!(
            first.configuration().assignments[0]
                .assessment_of_randomness
                .seedability,
            SeedabilityOfRandomSource::NotGuaranteed,
        );
        assert_eq!(
            first
                .configuration()
                .assessment_of_game_randomness
                .seedability,
            SeedabilityOfRandomSource::Guaranteed,
        );
    }

    #[test]
    fn configuration_identity_uses_game_content_not_the_variant_database_id() {
        let first_attributes = attributes(
            SeedabilityOfRandomSource::Guaranteed,
            SeedabilityOfRandomSource::Guaranteed,
        );
        let mut second_attributes = first_attributes.clone();
        second_attributes.variant.id = IdOfVariant::new_v4();
        let first = Simulation::build(first_attributes).unwrap();
        let second = Simulation::build(second_attributes).unwrap();
        assert_eq!(
            first.fingerprint_of_configuration(),
            second.fingerprint_of_configuration()
        );
    }

    #[test]
    fn configuration_identity_does_not_depend_on_effective_option_order() {
        let first_attributes = attributes(
            SeedabilityOfRandomSource::Guaranteed,
            SeedabilityOfRandomSource::Guaranteed,
        );
        let mut first_attributes = first_attributes;
        first_attributes.variant.options_in_effect =
            vec!["Board Size/3x3".to_owned(), "Rules/Standard".to_owned()];
        let mut second_attributes = first_attributes.clone();
        second_attributes.variant.options_in_effect.reverse();
        let first = Simulation::build(first_attributes).unwrap();
        let second = Simulation::build(second_attributes).unwrap();
        assert_eq!(
            first.fingerprint_of_configuration(),
            second.fingerprint_of_configuration(),
        );
    }

    #[test]
    fn fingerprint_excludes_master_seed_but_includes_the_effective_variant_and_agent_configuration()
    {
        let first = Simulation::build(attributes(
            SeedabilityOfRandomSource::Guaranteed,
            SeedabilityOfRandomSource::Guaranteed,
        ))
        .unwrap();
        let second = Simulation::build(attributes(
            SeedabilityOfRandomSource::Guaranteed,
            SeedabilityOfRandomSource::Guaranteed,
        ))
        .unwrap();
        assert_eq!(
            first.fingerprint_of_configuration(),
            second.fingerprint_of_configuration()
        );
    }

    #[test]
    fn a_stop_finishes_the_active_trial_cooperatively_before_becoming_stopped() {
        let mut simulation = Simulation::build(attributes(
            SeedabilityOfRandomSource::Guaranteed,
            SeedabilityOfRandomSource::Guaranteed,
        ))
        .unwrap();
        simulation
            .apply_lifecycle_event(EventOfSimulationLifecycle::Start, None)
            .unwrap();
        simulation
            .apply_lifecycle_event(EventOfSimulationLifecycle::RequestStop, None)
            .unwrap();
        assert_eq!(simulation.status(), StatusOfSimulation::Stopping);
        simulation
            .apply_lifecycle_event(EventOfSimulationLifecycle::FinishStop, None)
            .unwrap();
        assert_eq!(simulation.status(), StatusOfSimulation::Stopped);
    }

    #[test]
    fn cancellation_has_an_explicit_intermediate_state_for_forceful_termination() {
        let mut simulation = Simulation::build(attributes(
            SeedabilityOfRandomSource::Guaranteed,
            SeedabilityOfRandomSource::Guaranteed,
        ))
        .unwrap();
        simulation
            .apply_lifecycle_event(EventOfSimulationLifecycle::Start, None)
            .unwrap();
        simulation
            .apply_lifecycle_event(EventOfSimulationLifecycle::RequestCancel, None)
            .unwrap();
        assert_eq!(simulation.status(), StatusOfSimulation::Cancelling);
        simulation
            .apply_lifecycle_event(EventOfSimulationLifecycle::FinishCancel, None)
            .unwrap();
        assert_eq!(simulation.status(), StatusOfSimulation::Cancelled);
    }

    #[test]
    fn explicit_stop_and_cancel_intents_cannot_be_overridden_by_failure() {
        let attributes = attributes(
            SeedabilityOfRandomSource::Guaranteed,
            SeedabilityOfRandomSource::Guaranteed,
        );

        let mut stopping = Simulation::build(attributes.clone()).unwrap();
        stopping
            .apply_lifecycle_event(EventOfSimulationLifecycle::Start, None)
            .unwrap();
        stopping
            .apply_lifecycle_event(EventOfSimulationLifecycle::RequestStop, None)
            .unwrap();
        assert!(
            stopping
                .apply_lifecycle_event(
                    EventOfSimulationLifecycle::Fail,
                    Some("late failure".to_owned()),
                )
                .is_err()
        );
        assert_eq!(stopping.status(), StatusOfSimulation::Stopping);

        let mut cancelling = Simulation::build(attributes).unwrap();
        cancelling
            .apply_lifecycle_event(EventOfSimulationLifecycle::Start, None)
            .unwrap();
        cancelling
            .apply_lifecycle_event(EventOfSimulationLifecycle::RequestCancel, None)
            .unwrap();
        assert!(
            cancelling
                .apply_lifecycle_event(
                    EventOfSimulationLifecycle::Fail,
                    Some("late failure".to_owned()),
                )
                .is_err()
        );
        assert_eq!(cancelling.status(), StatusOfSimulation::Cancelling);
    }

    #[test]
    fn a_trial_cannot_be_counted_as_completed_when_it_reaches_the_turn_cap() {
        let mut trial = Trial::build(IdOfSimulation::new_v4(), 1).unwrap();
        trial.start().unwrap();
        let result = ResultOfTrial {
            termination_reason: TerminationReasonOfTrial::MaxTurnLimitReached,
            number_of_winning_player: None,
            ranking: vec![],
            end_type: None,
            count_of_setup_moves: 0,
            count_of_playout_moves: 99,
            mappings_of_players_to_agents_at_initialization: vec![],
            mappings_of_players_to_agents_at_completion: vec![],
            timings_of_agents: vec![],
            turns_of_players: vec![],
            duration_in_milliseconds: 1200,
            version_of_move_serialization: VERSION_OF_LUDII_TRIAL_SERIALIZATION,
            serialized_moves: vec![],
        };
        trial.truncate(result).unwrap();
        assert_eq!(trial.status(), StatusOfTrial::Truncated);
    }
}
