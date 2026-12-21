use super::{ConfigurationOfSimulation, ErrorOfSimulation};
use crate::shared::domain::ids::{IdOfSimulation, IdOfTrial};
use serde::{Deserialize, Serialize};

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

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct RankOfPlayer {
    pub number_of_player: u32,
    pub rank: f64,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct RankOfParticipant {
    pub number_of_participant: u32,
    pub rank: f64,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct MappingOfPlayerToParticipant {
    pub number_of_player: u32,
    pub number_of_participant: u32,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct DecisionOfParticipant {
    pub decision_index: u32,
    pub move_index: u32,
    pub number_of_player: u32,
    pub number_of_participant: u32,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct TimingOfParticipant {
    pub number_of_participant: u32,
    pub count_of_decisions: u32,
    pub total_thinking_time_in_milliseconds: u64,
}

/// Counts completed player turns observed from Ludii's native model-step history.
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
    pub number_of_winning_participant: Option<u32>,
    pub ranking: Vec<RankOfPlayer>,
    pub ranking_of_participants: Vec<RankOfParticipant>,
    pub end_type: Option<String>,
    pub count_of_setup_moves: u32,
    pub count_of_playout_moves: u32,
    pub mappings_of_players_to_participants_at_initialization: Vec<MappingOfPlayerToParticipant>,
    pub mappings_of_players_to_participants_at_completion: Vec<MappingOfPlayerToParticipant>,
    pub timings_of_participants: Vec<TimingOfParticipant>,
    pub turns_of_players: Vec<TurnsOfPlayer>,
    pub decisions_of_participants: Vec<DecisionOfParticipant>,
    pub duration_in_milliseconds: u64,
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
    created_at: String,
    started_at: Option<String>,
    finished_at: Option<String>,
}

impl Trial {
    #[cfg(test)]
    pub(crate) fn build(
        id_of_simulation: IdOfSimulation,
        number: u32,
    ) -> Result<Self, ErrorOfSimulation> {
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
    } else if result.number_of_winning_player.is_some()
        || result.number_of_winning_participant.is_some()
        || !result.ranking.is_empty()
        || !result.ranking_of_participants.is_empty()
    {
        return Err(ErrorOfSimulation::IncompleteTrialCannotHaveOutcome);
    }
    if result
        .mappings_of_players_to_participants_at_initialization
        .is_empty()
        || result
            .mappings_of_players_to_participants_at_completion
            .is_empty()
    {
        return Err(ErrorOfSimulation::InvalidTrialResultMapping);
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
    Ok(())
}

pub(crate) fn validate_result_for_configuration(
    configuration: &ConfigurationOfSimulation,
    status: StatusOfTrial,
    result: &ResultOfTrial,
) -> Result<(), ErrorOfSimulation> {
    validate_result_for_status(status, result)?;

    let count_of_participants = configuration.participants.len();
    if count_of_participants == 0 {
        return Err(ErrorOfSimulation::InvalidParticipantCount);
    }
    validate_mapping_of_players_to_participants(
        &result.mappings_of_players_to_participants_at_initialization,
        count_of_participants,
    )?;
    validate_mapping_of_players_to_participants(
        &result.mappings_of_players_to_participants_at_completion,
        count_of_participants,
    )?;

    let expected_participant_numbers = configuration
        .participants
        .iter()
        .map(|participant| participant.number_of_participant)
        .collect::<std::collections::BTreeSet<_>>();
    let expected_player_numbers =
        (1..=count_of_participants as u32).collect::<std::collections::BTreeSet<_>>();
    let recorded_player_numbers = result
        .turns_of_players
        .iter()
        .map(|turns| turns.number_of_player)
        .collect::<std::collections::BTreeSet<_>>();
    if result.turns_of_players.len() != expected_player_numbers.len()
        || recorded_player_numbers != expected_player_numbers
    {
        return Err(ErrorOfSimulation::InvalidTrialTurnCounts);
    }
    let mapped_initial_participant_numbers = result
        .mappings_of_players_to_participants_at_initialization
        .iter()
        .map(|mapping| mapping.number_of_participant)
        .collect::<std::collections::BTreeSet<_>>();
    let mapped_completion_participant_numbers = result
        .mappings_of_players_to_participants_at_completion
        .iter()
        .map(|mapping| mapping.number_of_participant)
        .collect::<std::collections::BTreeSet<_>>();
    if mapped_initial_participant_numbers != expected_participant_numbers
        || mapped_completion_participant_numbers != expected_participant_numbers
    {
        return Err(ErrorOfSimulation::InvalidTrialResultMapping);
    }
    if status == StatusOfTrial::Completed {
        let players_in_ranking = result
            .ranking
            .iter()
            .map(|rank| rank.number_of_player)
            .collect::<std::collections::BTreeSet<_>>();
        if result.ranking.len() != expected_player_numbers.len()
            || players_in_ranking != expected_player_numbers
        {
            return Err(ErrorOfSimulation::InvalidTrialRanking);
        }
        let participant_number_by_player = result
            .mappings_of_players_to_participants_at_completion
            .iter()
            .map(|mapping| (mapping.number_of_player, mapping.number_of_participant))
            .collect::<std::collections::BTreeMap<_, _>>();
        let mut expected_ranking_of_participants = result
            .ranking
            .iter()
            .map(|rank| RankOfParticipant {
                number_of_participant: participant_number_by_player[&rank.number_of_player],
                rank: rank.rank,
            })
            .collect::<Vec<_>>();
        expected_ranking_of_participants.sort_by_key(|rank| rank.number_of_participant);
        if result.ranking_of_participants != expected_ranking_of_participants {
            return Err(ErrorOfSimulation::InvalidTrialRanking);
        }
        let expected_winner = result
            .number_of_winning_player
            .and_then(|player| participant_number_by_player.get(&player).copied());
        if result.number_of_winning_participant != expected_winner {
            return Err(ErrorOfSimulation::InvalidTrialRanking);
        }
    }

    let decision_indices_are_contiguous =
        result
            .decisions_of_participants
            .iter()
            .enumerate()
            .all(|(expected_index, decision)| {
                u32::try_from(expected_index)
                    .is_ok_and(|expected_index| decision.decision_index == expected_index)
            });
    if !decision_indices_are_contiguous
        || result.decisions_of_participants.iter().any(|decision| {
            !expected_player_numbers.contains(&decision.number_of_player)
                || !expected_participant_numbers.contains(&decision.number_of_participant)
                || decision.move_index as usize >= result.serialized_moves.len()
        })
    {
        return Err(ErrorOfSimulation::InvalidTrialResultMapping);
    }
    if result
        .turns_of_players
        .iter()
        .any(|turns| !expected_player_numbers.contains(&turns.number_of_player))
        || result
            .timings_of_participants
            .iter()
            .any(|timing| !expected_participant_numbers.contains(&timing.number_of_participant))
    {
        return Err(ErrorOfSimulation::InvalidTrialResultMapping);
    }

    let unique_participant_numbers = result
        .timings_of_participants
        .iter()
        .map(|timing| timing.number_of_participant)
        .collect::<std::collections::BTreeSet<_>>();
    if result.timings_of_participants.len() != expected_participant_numbers.len()
        || unique_participant_numbers != expected_participant_numbers
    {
        return Err(ErrorOfSimulation::InvalidTrialResultMapping);
    }

    let mut decision_counts_by_participant = std::collections::BTreeMap::new();
    for decision in &result.decisions_of_participants {
        let count = decision_counts_by_participant
            .entry(decision.number_of_participant)
            .or_insert(0_u32);
        *count = count
            .checked_add(1)
            .ok_or(ErrorOfSimulation::InvalidTrialResultMapping)?;
    }
    if result.timings_of_participants.iter().any(|timing| {
        timing.count_of_decisions
            != decision_counts_by_participant
                .get(&timing.number_of_participant)
                .copied()
                .unwrap_or_default()
    }) {
        return Err(ErrorOfSimulation::InvalidTrialResultMapping);
    }

    let expected_move_count =
        usize::try_from(result.count_of_setup_moves)
            .ok()
            .and_then(|count_of_setup_moves| {
                usize::try_from(result.count_of_playout_moves)
                    .ok()
                    .and_then(|count_of_playout_moves| {
                        count_of_setup_moves.checked_add(count_of_playout_moves)
                    })
            });
    if expected_move_count != Some(result.serialized_moves.len()) {
        return Err(ErrorOfSimulation::InvalidTrialResult);
    }

    if let Some(max_turns_per_player) = configuration.max_turns_per_player {
        if result
            .turns_of_players
            .iter()
            .any(|turns| turns.count_of_turns > max_turns_per_player as u32)
        {
            return Err(ErrorOfSimulation::InvalidTrialTurnCounts);
        }
        if status == StatusOfTrial::Truncated
            && !result
                .turns_of_players
                .iter()
                .any(|turns| turns.count_of_turns == max_turns_per_player as u32)
        {
            return Err(ErrorOfSimulation::InvalidTrialTurnCounts);
        }
    } else if status == StatusOfTrial::Truncated {
        return Err(ErrorOfSimulation::InvalidTrialResult);
    }
    Ok(())
}

fn validate_mapping_of_players_to_participants(
    mapping: &[MappingOfPlayerToParticipant],
    count_of_participants: usize,
) -> Result<(), ErrorOfSimulation> {
    let players = mapping
        .iter()
        .map(|entry| entry.number_of_player)
        .collect::<std::collections::BTreeSet<_>>();
    let participant_numbers = mapping
        .iter()
        .map(|entry| entry.number_of_participant)
        .collect::<std::collections::BTreeSet<_>>();
    let expected_participant_numbers =
        (1..=count_of_participants as u32).collect::<std::collections::BTreeSet<_>>();
    if mapping.len() != count_of_participants
        || players != expected_participant_numbers
        || participant_numbers != expected_participant_numbers
    {
        return Err(ErrorOfSimulation::InvalidTrialResultMapping);
    }
    Ok(())
}
