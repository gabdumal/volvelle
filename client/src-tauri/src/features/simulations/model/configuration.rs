use std::collections::BTreeMap;

use serde::{Deserialize, Serialize};
use serde_json::Value;
use sha2::{Digest, Sha256};

use super::ErrorOfSimulation;
use crate::{
    features::variants::materialization::SelectionOfOption, shared::domain::ids::IdOfVariant,
};

pub const DOMAIN_SEPARATOR_OF_LUDII_SOURCE_FINGERPRINT: &[u8] = b"volvelle-ludii-source\0";
pub const DOMAIN_SEPARATOR_OF_SIMULATION_CONFIGURATION_FINGERPRINT: &[u8] =
    b"volvelle-simulation-configuration\0";

/// Hashes the exact immutable `.lud` source content using a domain-separated digest.
pub fn fingerprint_of_ludii_source(content: &str) -> String {
    let mut digest = Sha256::new();
    digest.update(DOMAIN_SEPARATOR_OF_LUDII_SOURCE_FINGERPRINT);
    digest.update((content.len() as u64).to_be_bytes());
    digest.update(content.as_bytes());
    let hexadecimal_digest = digest
        .finalize()
        .iter()
        .map(|byte| format!("{byte:02x}"))
        .collect::<String>();
    format!("sha256:{hexadecimal_digest}")
}

/// A stable participant in a simulation. This identity is independent of Ludii player roles.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Participant {
    pub number_of_participant: u32,
    pub registered_agent_strategy_name: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct SnapshotOfVariant {
    pub id: IdOfVariant,
    /// Immutable source text captured at creation; later prototype changes cannot affect execution.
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
    pub max_turns_per_player: Option<i32>,
    pub participants: Vec<Participant>,
    pub version_of_ludii: String,
    pub version_of_java: String,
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
    pub max_turns_per_player: Option<i32>,
    pub participants: Vec<Participant>,
    pub version_of_ludii: String,
    pub version_of_java: String,
}

pub(super) fn validate_attributes(
    attributes: &AttributesOfSimulation,
) -> Result<(), ErrorOfSimulation> {
    if attributes.count_of_trials_requested == 0 {
        return Err(ErrorOfSimulation::InvalidRequestedTrialCount);
    }
    if attributes
        .max_turns_per_player
        .is_some_and(|limit| limit <= 0)
    {
        return Err(ErrorOfSimulation::InvalidMaximumTurnLimit);
    }
    if attributes.version_of_ludii.trim().is_empty() || attributes.version_of_java.trim().is_empty()
    {
        return Err(ErrorOfSimulation::MissingRuntimeVersion);
    }
    validate_variant_snapshot(&attributes.variant)?;
    validate_participants(&attributes.participants)?;
    Ok(())
}

pub(super) fn validate_configuration(
    configuration: &ConfigurationOfSimulation,
) -> Result<(), ErrorOfSimulation> {
    let attributes = AttributesOfSimulation {
        variant: configuration.variant.clone(),
        count_of_trials_requested: configuration.count_of_trials_requested,
        max_turns_per_player: configuration.max_turns_per_player,
        participants: configuration.participants.clone(),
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

fn validate_participants(participants: &[Participant]) -> Result<(), ErrorOfSimulation> {
    let count_of_participants = u32::try_from(participants.len())
        .map_err(|_| ErrorOfSimulation::InvalidParticipantCount)?;
    if count_of_participants == 0 {
        return Err(ErrorOfSimulation::InvalidParticipantCount);
    }
    let mut numbers_of_participants = participants
        .iter()
        .map(|participant| participant.number_of_participant)
        .collect::<Vec<_>>();
    numbers_of_participants.sort_unstable();
    if numbers_of_participants != (1..=count_of_participants).collect::<Vec<_>>() {
        return Err(ErrorOfSimulation::InvalidParticipantNumbers);
    }
    for participant in participants {
        if participant.registered_agent_strategy_name.trim().is_empty() {
            return Err(ErrorOfSimulation::MissingRegisteredAgentStrategyName);
        }
    }
    Ok(())
}

pub(crate) fn fingerprint_of_configuration(
    configuration: &ConfigurationOfSimulation,
) -> Result<FingerprintOfSimulationConfiguration, ErrorOfSimulation> {
    let mut payload = serde_json::to_value(configuration)?;
    if let Some(object) = payload.as_object_mut()
        && let Some(variant) = object.get_mut("variant").and_then(Value::as_object_mut)
    {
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
    let canonical = canonicalize_json(payload);
    let bytes = serde_json::to_vec(&canonical)?;
    let mut digest = Sha256::new();
    digest.update(DOMAIN_SEPARATOR_OF_SIMULATION_CONFIGURATION_FINGERPRINT);
    digest.update(bytes);
    let hexadecimal_digest = digest
        .finalize()
        .iter()
        .map(|byte| format!("{byte:02x}"))
        .collect::<String>();
    Ok(FingerprintOfSimulationConfiguration(format!(
        "sha256:{hexadecimal_digest}"
    )))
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
