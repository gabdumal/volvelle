use serde::{Deserialize, Serialize};
use specta::Type;

use super::{ConfigurationOfSimulation, ErrorOfSimulation};
use crate::shared::domain::ids::{IdOfSimulation, IdOfTrial};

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
pub struct RankOfAgent {
    pub number_of_agent: u32,
    pub rank: f64,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct MappingOfPlayerToAgent {
    pub number_of_player: u32,
    pub number_of_agent: u32,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct DecisionOfAgent {
    pub decision_index: u32,
    pub move_index: u32,
    pub number_of_player: u32,
    pub number_of_agent: u32,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct TimingOfAgent {
    pub number_of_agent: u32,
    pub count_of_decisions: u32,
    pub total_thinking_time_in_milliseconds: u64,
}

/// Counts decision opportunities for Player roles, not sub-actions within a Ludii Move.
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
    pub number_of_winning_agent: Option<u32>,
    pub ranking: Vec<RankOfPlayer>,
    pub ranking_of_agents: Vec<RankOfAgent>,
    pub end_type: Option<String>,
    pub count_of_setup_moves: u32,
    pub count_of_playout_moves: u32,
    pub mappings_of_players_to_agents_at_initialization: Vec<MappingOfPlayerToAgent>,
    pub mappings_of_players_to_agents_at_completion: Vec<MappingOfPlayerToAgent>,
    pub timings_of_agents: Vec<TimingOfAgent>,
    pub turns_of_players: Vec<TurnsOfPlayer>,
    pub decisions: Vec<DecisionOfAgent>,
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
        || result.number_of_winning_agent.is_some()
        || !result.ranking.is_empty()
        || !result.ranking_of_agents.is_empty()
    {
        return Err(ErrorOfSimulation::IncompleteTrialCannotHaveOutcome);
    }
    if result
        .mappings_of_players_to_agents_at_initialization
        .is_empty()
        || result
            .mappings_of_players_to_agents_at_completion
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

    let count_of_agents = configuration.agents.len();
    if count_of_agents == 0 {
        return Err(ErrorOfSimulation::InvalidAgentCount);
    }
    validate_complete_player_agent_mapping(
        &result.mappings_of_players_to_agents_at_initialization,
        count_of_agents,
    )?;
    validate_complete_player_agent_mapping(
        &result.mappings_of_players_to_agents_at_completion,
        count_of_agents,
    )?;

    let expected_agents = configuration
        .agents
        .iter()
        .map(|agent| agent.number_of_agent)
        .collect::<std::collections::BTreeSet<_>>();
    let mapped_initial_agents = result
        .mappings_of_players_to_agents_at_initialization
        .iter()
        .map(|mapping| mapping.number_of_agent)
        .collect::<std::collections::BTreeSet<_>>();
    let mapped_completion_agents = result
        .mappings_of_players_to_agents_at_completion
        .iter()
        .map(|mapping| mapping.number_of_agent)
        .collect::<std::collections::BTreeSet<_>>();
    if mapped_initial_agents != expected_agents || mapped_completion_agents != expected_agents {
        return Err(ErrorOfSimulation::InvalidTrialResultMapping);
    }
    if status == StatusOfTrial::Completed {
        let players_in_ranking = result
            .ranking
            .iter()
            .map(|rank| rank.number_of_player)
            .collect::<std::collections::BTreeSet<_>>();
        let expected_players =
            (1..=count_of_agents as u32).collect::<std::collections::BTreeSet<_>>();
        if players_in_ranking != expected_players {
            return Err(ErrorOfSimulation::InvalidTrialRanking);
        }
        let completion_mapping = result
            .mappings_of_players_to_agents_at_completion
            .iter()
            .map(|mapping| (mapping.number_of_player, mapping.number_of_agent))
            .collect::<std::collections::BTreeMap<_, _>>();
        let expected_agent_ranking = result
            .ranking
            .iter()
            .map(|rank| RankOfAgent {
                number_of_agent: completion_mapping[&rank.number_of_player],
                rank: rank.rank,
            })
            .collect::<Vec<_>>();
        if result.ranking_of_agents != expected_agent_ranking {
            return Err(ErrorOfSimulation::InvalidTrialRanking);
        }
        let expected_winner = result
            .number_of_winning_player
            .and_then(|player| completion_mapping.get(&player).copied());
        if result.number_of_winning_agent != expected_winner {
            return Err(ErrorOfSimulation::InvalidTrialRanking);
        }
    }

    let valid_players = 1..=count_of_agents as u32;
    let valid_agents = 1..=count_of_agents as u32;
    let decision_indices = result
        .decisions
        .iter()
        .map(|decision| decision.decision_index)
        .collect::<std::collections::BTreeSet<_>>();
    if decision_indices.len() != result.decisions.len()
        || result.decisions.iter().any(|decision| {
            !valid_players.contains(&decision.number_of_player)
                || !valid_agents.contains(&decision.number_of_agent)
                || decision.move_index as usize >= result.serialized_moves.len()
        })
    {
        return Err(ErrorOfSimulation::InvalidTrialResultMapping);
    }
    if result
        .turns_of_players
        .iter()
        .any(|turns| !valid_players.contains(&turns.number_of_player))
        || result
            .timings_of_agents
            .iter()
            .any(|timing| !valid_agents.contains(&timing.number_of_agent))
    {
        return Err(ErrorOfSimulation::InvalidTrialResultMapping);
    }

    let unique_agents = result
        .timings_of_agents
        .iter()
        .map(|timing| timing.number_of_agent)
        .collect::<std::collections::BTreeSet<_>>();
    if unique_agents.len() != result.timings_of_agents.len() {
        return Err(ErrorOfSimulation::InvalidTrialResultMapping);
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

fn validate_complete_player_agent_mapping(
    mapping: &[MappingOfPlayerToAgent],
    count_of_agents: usize,
) -> Result<(), ErrorOfSimulation> {
    let players = mapping
        .iter()
        .map(|entry| entry.number_of_player)
        .collect::<std::collections::BTreeSet<_>>();
    let agents = mapping
        .iter()
        .map(|entry| entry.number_of_agent)
        .collect::<std::collections::BTreeSet<_>>();
    let expected = (1..=count_of_agents as u32).collect::<std::collections::BTreeSet<_>>();
    if mapping.len() != count_of_agents || players != expected || agents != expected {
        return Err(ErrorOfSimulation::InvalidTrialResultMapping);
    }
    Ok(())
}
