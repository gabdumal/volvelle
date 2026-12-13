use std::collections::BTreeMap;

use serde::{Deserialize, Serialize};
use serde_json::Value;
use sha2::{Digest, Sha256};

use super::{ErrorOfSimulation, fingerprint_of_ludii_source};
use crate::{
    features::variants::materialization::SelectionOfOption, shared::domain::ids::IdOfVariant,
};

pub const VERSION_OF_SIMULATION_CONFIGURATION_FINGERPRINT: i64 = 5;
pub const DOMAIN_SEPARATOR_OF_LUDII_SOURCE_FINGERPRINT: &[u8] = b"volvelle-ludii-source-v1\0";
pub const DOMAIN_SEPARATOR_OF_SIMULATION_CONFIGURATION_FINGERPRINT: &[u8] =
    b"volvelle-simulation-configuration-v5\0";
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

/// Values reported by the selected Ludii agent when the Simulation was created.
/// These are display metadata; explicit overrides remain in `ConfigurationOfAgent`.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct DefaultsOfAgent {
    pub max_seconds_per_move: Option<f64>,
    pub max_iterations_per_move: Option<i32>,
    pub max_search_depth_per_move: Option<i32>,
    pub leniency: Option<f64>,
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
    /// Absent only for snapshots created before effective defaults were captured.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub defaults_of_agent: Option<DefaultsOfAgent>,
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
    pub selections: Vec<SelectionOfOption>,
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

pub(super) fn validate_attributes(
    attributes: &AttributesOfSimulation,
) -> Result<(), ErrorOfSimulation> {
    validate_attributes_with_execution_limit_range(attributes, true)
}

fn validate_attributes_with_execution_limit_range(
    attributes: &AttributesOfSimulation,
    enforce_signed_32_bit_ludii_limits: bool,
) -> Result<(), ErrorOfSimulation> {
    if attributes.count_of_trials_requested == 0 {
        return Err(ErrorOfSimulation::InvalidRequestedTrialCount);
    }
    if attributes.max_turns_per_player.is_some_and(|limit| {
        limit == 0 || (enforce_signed_32_bit_ludii_limits && limit > i32::MAX as u32)
    }) {
        return Err(ErrorOfSimulation::InvalidMaximumTurnLimit);
    }
    if attributes.version_of_ludii.trim().is_empty() || attributes.version_of_java.trim().is_empty()
    {
        return Err(ErrorOfSimulation::MissingRuntimeVersion);
    }
    validate_variant_snapshot(&attributes.variant)?;
    validate_assignments(&attributes.assignments, enforce_signed_32_bit_ludii_limits)?;
    for reason in &attributes.assessment_of_game_randomness.details {
        if reason.trim().is_empty() {
            return Err(ErrorOfSimulation::InvalidRandomnessAssessment);
        }
    }
    Ok(())
}

pub(super) fn validate_configuration(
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
    // Records created before the signed-Int limit was enforced may still contain
    // full-range u32 values. Keep those immutable records readable; the Kotlin
    // executor rejects unsupported values before converting them to Ludii Ints.
    validate_attributes_with_execution_limit_range(&attributes, false)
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
    let mut names_of_options = std::collections::HashSet::with_capacity(variant.selections.len());
    if variant.selections.iter().any(|selection| {
        selection.name_of_option.trim().is_empty()
            || selection.name_of_item.trim().is_empty()
            || !names_of_options.insert(selection.name_of_option.as_str())
    }) {
        return Err(ErrorOfSimulation::InvalidVariantSnapshot);
    }
    Ok(())
}

fn validate_assignments(
    assignments: &[AssignmentOfAgentToPlayer],
    enforce_signed_32_bit_ludii_limits: bool,
) -> Result<(), ErrorOfSimulation> {
    let count_of_players =
        u32::try_from(assignments.len()).map_err(|_| ErrorOfSimulation::InvalidPlayerCount)?;
    if count_of_players == 0 {
        return Err(ErrorOfSimulation::InvalidPlayerCount);
    }
    let mut players = assignments
        .iter()
        .map(|assignment| assignment.number_of_player)
        .collect::<Vec<_>>();
    players.sort_unstable();
    if players != (1..=count_of_players).collect::<Vec<_>>() {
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
        if assignment
            .configuration
            .max_iterations_per_move
            .is_some_and(|limit| {
                limit == 0 || (enforce_signed_32_bit_ludii_limits && limit > i32::MAX as u32)
            })
            || assignment
                .configuration
                .max_search_depth_per_move
                .is_some_and(|limit| {
                    limit == 0 || (enforce_signed_32_bit_ludii_limits && limit > i32::MAX as u32)
                })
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
            .defaults_of_agent
            .as_ref()
            .is_some_and(|defaults| {
                defaults
                    .max_seconds_per_move
                    .is_some_and(|value| !value.is_finite())
                    || defaults.leniency.is_some_and(|value| !value.is_finite())
            })
        {
            return Err(ErrorOfSimulation::InvalidAgentLimit);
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
            // Variant IDs are database identities. The source and structured Option–Item
            // selections identify the game data, even across duplicate imports.
            variant.remove("id");
            if let Some(selections) = variant.get_mut("selections").and_then(Value::as_array_mut) {
                selections.sort_by_key(|selection| {
                    (
                        selection
                            .get("nameOfOption")
                            .and_then(Value::as_str)
                            .unwrap_or_default()
                            .to_owned(),
                        selection
                            .get("nameOfItem")
                            .and_then(Value::as_str)
                            .unwrap_or_default()
                            .to_owned(),
                    )
                });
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
    let hexadecimal_digest = digest
        .finalize()
        .iter()
        .map(|byte| format!("{byte:02x}"))
        .collect::<String>();
    Ok(FingerprintOfSimulationConfiguration(hexadecimal_digest))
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
