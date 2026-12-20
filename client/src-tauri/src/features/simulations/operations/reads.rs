use sqlx::SqlitePool;

use crate::{
    features::simulations::{model::Simulation, persistence},
    shared::domain::ids::{IdOfProject, IdOfPrototype, IdOfSimulation, IdOfTrial, IdOfVariant},
};

use super::{
    ErrorOfSimulationOperation, RunningTrialAttempt, SimulationWithAncestry,
    StatisticsOfAgentInSimulation, StatisticsOfPlayerInSimulation, SummaryOfSimulation,
};
pub async fn get_simulation(
    database: &SqlitePool,
    id_of_simulation: IdOfSimulation,
) -> Result<Simulation, ErrorOfSimulationOperation> {
    Ok(persistence::get_simulation(database, id_of_simulation).await?)
}

pub async fn list_simulations_of_variant(
    database: &SqlitePool,
    id_of_variant: IdOfVariant,
) -> Result<Vec<Simulation>, ErrorOfSimulationOperation> {
    Ok(persistence::list_simulations_of_variant(database, id_of_variant).await?)
}

pub async fn list_ids_of_simulations_of_variant(
    database: &SqlitePool,
    id_of_variant: IdOfVariant,
) -> Result<Vec<IdOfSimulation>, ErrorOfSimulationOperation> {
    Ok(persistence::list_ids_of_simulations_of_variant(database, id_of_variant).await?)
}

pub async fn get_trial_summaries(
    database: &SqlitePool,
    id_of_simulation: IdOfSimulation,
) -> Result<Vec<persistence::TrialSummary>, ErrorOfSimulationOperation> {
    let _ = persistence::get_simulation(database, id_of_simulation).await?;
    Ok(persistence::get_trial_summaries(database, id_of_simulation).await?)
}

pub async fn get_trial_result_payload(
    database: &SqlitePool,
    id_of_simulation: IdOfSimulation,
    id_of_trial: IdOfTrial,
) -> Result<Option<String>, ErrorOfSimulationOperation> {
    Ok(persistence::get_trial_result_payload(database, id_of_simulation, id_of_trial).await?)
}

pub async fn list_running_trial_attempts(
    database: &SqlitePool,
    id_of_simulation: IdOfSimulation,
) -> Result<Vec<RunningTrialAttempt>, ErrorOfSimulationOperation> {
    Ok(persistence::list_running_trial_attempts(database, id_of_simulation).await?)
}

pub async fn get_simulation_progress(
    database: &SqlitePool,
    id_of_simulation: IdOfSimulation,
) -> Result<super::ProgressOfSimulation, ErrorOfSimulationOperation> {
    let counts = persistence::get_trial_progress_counts(database, id_of_simulation).await?;

    Ok(super::ProgressOfSimulation {
        count_of_pending_trials: counts.pending,
        count_of_running_trials: counts.running,
        count_of_completed_trials: counts.completed,
        count_of_truncated_trials: counts.truncated,
        count_of_cancelled_trials: counts.cancelled,
        count_of_failed_trials: counts.failed,
        count_of_skipped_trials: counts.skipped,
    })
}

pub async fn get_simulation_summary(
    database: &SqlitePool,
    id_of_simulation: IdOfSimulation,
) -> Result<SummaryOfSimulation, ErrorOfSimulationOperation> {
    let simulation = persistence::get_simulation(database, id_of_simulation).await?;
    let (aggregate, player_aggregates, agent_aggregates) =
        persistence::get_trial_aggregates(database, id_of_simulation).await?;
    let players_by_number = player_aggregates
        .into_iter()
        .map(|player| (player.number_of_player, player))
        .collect::<std::collections::BTreeMap<_, _>>();
    let count_of_players =
        u32::try_from(simulation.configuration().agents.len()).map_err(|_| {
            persistence::ErrorOfSimulationPersistence::InvalidStoredData(
                "The Simulation has too many Agent participants.".to_owned(),
            )
        })?;
    let players = (1..=count_of_players)
        .map(|number_of_player| {
            let aggregate = players_by_number.get(&number_of_player);
            StatisticsOfPlayerInSimulation {
                number_of_player,
                count_of_completed_trials: aggregate
                    .map_or(0, |value| value.count_of_completed_trials),
                count_of_wins: aggregate.map_or(0, |value| value.count_of_wins),
                count_of_first_places: aggregate.map_or(0, |value| value.count_of_first_places),
                average_rank: aggregate.and_then(|value| value.average_rank),
            }
        })
        .collect();

    let agents_by_number = agent_aggregates
        .into_iter()
        .map(|agent| (agent.number_of_agent, agent))
        .collect::<std::collections::BTreeMap<_, _>>();
    let agents = (1..=count_of_players)
        .map(|number_of_agent| {
            let aggregate = agents_by_number.get(&number_of_agent);
            StatisticsOfAgentInSimulation {
                number_of_agent,
                count_of_completed_trials: aggregate
                    .map_or(0, |value| value.count_of_completed_trials),
                count_of_wins: aggregate.map_or(0, |value| value.count_of_wins),
                count_of_first_places: aggregate.map_or(0, |value| value.count_of_first_places),
                average_rank: aggregate.and_then(|value| value.average_rank),
            }
        })
        .collect();

    Ok(SummaryOfSimulation {
        count_of_pending_trials: aggregate.count_of_pending,
        count_of_running_trials: aggregate.count_of_running,
        count_of_completed_trials: aggregate.count_of_completed,
        count_of_truncated_trials: aggregate.count_of_truncated,
        count_of_cancelled_trials: aggregate.count_of_cancelled,
        count_of_failed_trials: aggregate.count_of_failed,
        count_of_skipped_trials: aggregate.count_of_skipped,
        count_of_trials_without_unique_winner: aggregate.count_without_unique_winner,
        average_duration_in_milliseconds: aggregate.average_duration_in_milliseconds,
        average_count_of_moves: aggregate.average_count_of_moves,
        players,
        agents,
    })
}

pub async fn get_simulation_details(
    database: &SqlitePool,
    id_of_simulation: IdOfSimulation,
) -> Result<SimulationWithAncestry, ErrorOfSimulationOperation> {
    Ok(persistence::get_simulation_with_ancestry(database, id_of_simulation).await?)
}

pub async fn list_ids_of_simulations_of_project(
    database: &SqlitePool,
    id_of_project: IdOfProject,
) -> Result<Vec<IdOfSimulation>, ErrorOfSimulationOperation> {
    Ok(persistence::list_ids_of_simulations_of_project(database, id_of_project).await?)
}

pub async fn list_ids_of_simulations_of_prototype(
    database: &SqlitePool,
    id_of_prototype: IdOfPrototype,
) -> Result<Vec<IdOfSimulation>, ErrorOfSimulationOperation> {
    Ok(persistence::list_ids_of_simulations_of_prototype(database, id_of_prototype).await?)
}
