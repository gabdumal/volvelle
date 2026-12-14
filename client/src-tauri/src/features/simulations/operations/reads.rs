use std::collections::BTreeMap;

use sqlx::SqlitePool;

use crate::{
    features::simulations::{
        model::{Simulation, StatusOfTrial, Trial},
        persistence,
    },
    shared::domain::ids::{IdOfProject, IdOfSimulation, IdOfVariant},
};

use super::{
    ErrorOfSimulationOperation, RunningTrialAttempt, SimulationWithAncestry,
    StatisticsOfPlayerInSimulation, SummaryOfSimulation,
};

pub async fn get_simulation(
    database: &SqlitePool,
    id_of_simulation: IdOfSimulation,
) -> Result<Simulation, ErrorOfSimulationOperation> {
    Ok(persistence::get_simulation(database, id_of_simulation).await?)
}

pub async fn get_simulation_details(
    database: &SqlitePool,
    id_of_simulation: IdOfSimulation,
) -> Result<SimulationWithAncestry, ErrorOfSimulationOperation> {
    Ok(persistence::get_simulation_with_ancestry(database, id_of_simulation).await?)
}

pub async fn list_simulations_of_variant(
    database: &SqlitePool,
    id_of_variant: IdOfVariant,
) -> Result<Vec<Simulation>, ErrorOfSimulationOperation> {
    Ok(persistence::list_simulations_of_variant(database, id_of_variant).await?)
}

pub async fn list_ids_of_simulations_of_project(
    database: &SqlitePool,
    id_of_project: IdOfProject,
) -> Result<Vec<IdOfSimulation>, ErrorOfSimulationOperation> {
    Ok(persistence::list_ids_of_simulations_of_project(database, id_of_project).await?)
}

pub async fn list_ids_of_simulations_of_variant(
    database: &SqlitePool,
    id_of_variant: IdOfVariant,
) -> Result<Vec<IdOfSimulation>, ErrorOfSimulationOperation> {
    Ok(persistence::list_ids_of_simulations_of_variant(database, id_of_variant).await?)
}

pub async fn list_trials_of_simulation(
    database: &SqlitePool,
    id_of_simulation: IdOfSimulation,
) -> Result<Vec<Trial>, ErrorOfSimulationOperation> {
    Ok(persistence::list_trials_of_simulation(database, id_of_simulation).await?)
}

pub async fn list_running_trial_attempts(
    database: &SqlitePool,
    id_of_simulation: IdOfSimulation,
) -> Result<Vec<RunningTrialAttempt>, ErrorOfSimulationOperation> {
    Ok(persistence::list_running_trial_attempts(database, id_of_simulation).await?)
}

pub async fn get_simulation_summary(
    database: &SqlitePool,
    id_of_simulation: IdOfSimulation,
) -> Result<SummaryOfSimulation, ErrorOfSimulationOperation> {
    let simulation = persistence::get_simulation(database, id_of_simulation).await?;
    let trials = persistence::list_trials_of_simulation(database, id_of_simulation).await?;
    Ok(summarize_simulation(&simulation, &trials))
}

fn summarize_simulation(simulation: &Simulation, trials: &[Trial]) -> SummaryOfSimulation {
    let mut count_of_pending_trials = 0;
    let mut count_of_running_trials = 0;
    let mut count_of_completed_trials = 0;
    let mut count_of_truncated_trials = 0;
    let mut count_of_cancelled_trials = 0;
    let mut count_of_failed_trials = 0;
    let mut count_of_skipped_trials = 0;
    let mut count_of_trials_without_unique_winner = 0;
    let mut total_duration_in_milliseconds = 0.0;
    let mut total_count_of_moves = 0.0;
    let mut count_of_trials_with_result = 0_u32;
    let count_of_players = simulation.configuration().assignments.len();
    let mut player_totals = (1..=count_of_players)
        .map(|number_of_player| (number_of_player as u32, (0_u32, 0_u32, 0_u32, 0.0_f64)))
        .collect::<BTreeMap<_, _>>();

    for trial in trials {
        match trial.status() {
            StatusOfTrial::Pending => count_of_pending_trials += 1,
            StatusOfTrial::Running => count_of_running_trials += 1,
            StatusOfTrial::Completed => count_of_completed_trials += 1,
            StatusOfTrial::Truncated => count_of_truncated_trials += 1,
            StatusOfTrial::Cancelled => count_of_cancelled_trials += 1,
            StatusOfTrial::Failed => count_of_failed_trials += 1,
            StatusOfTrial::Skipped => count_of_skipped_trials += 1,
        }

        let Some(result) = trial.result() else {
            continue;
        };
        total_duration_in_milliseconds += result.duration_in_milliseconds as f64;
        total_count_of_moves += f64::from(
            result
                .count_of_setup_moves
                .saturating_add(result.count_of_playout_moves),
        );
        count_of_trials_with_result += 1;

        if trial.status() != StatusOfTrial::Completed {
            continue;
        }
        if result.number_of_winning_player.is_none() {
            count_of_trials_without_unique_winner += 1;
        }
        for rank in &result.ranking {
            if let Some((count, wins, first_places, rank_total)) =
                player_totals.get_mut(&rank.number_of_player)
            {
                *count += 1;
                if result.number_of_winning_player == Some(rank.number_of_player) {
                    *wins += 1;
                }
                if (rank.rank - 1.0).abs() < f64::EPSILON {
                    *first_places += 1;
                }
                *rank_total += rank.rank;
            }
        }
    }

    let players = player_totals
        .into_iter()
        .map(
            |(number_of_player, (count, wins, first_places, rank_total))| {
                StatisticsOfPlayerInSimulation {
                    number_of_player,
                    count_of_completed_trials: count,
                    count_of_wins: wins,
                    count_of_first_places: first_places,
                    average_rank: (count > 0).then_some(rank_total / f64::from(count)),
                }
            },
        )
        .collect();

    SummaryOfSimulation {
        count_of_trials_requested: simulation.configuration().count_of_trials_requested,
        count_of_pending_trials,
        count_of_running_trials,
        count_of_completed_trials,
        count_of_truncated_trials,
        count_of_cancelled_trials,
        count_of_failed_trials,
        count_of_skipped_trials,
        count_of_trials_without_unique_winner,
        average_duration_in_milliseconds: (count_of_trials_with_result > 0)
            .then_some(total_duration_in_milliseconds / f64::from(count_of_trials_with_result)),
        average_count_of_moves: (count_of_trials_with_result > 0)
            .then_some(total_count_of_moves / f64::from(count_of_trials_with_result)),
        players,
    }
}
