use std::collections::BTreeMap;

use sqlx::SqlitePool;
use thiserror::Error;

use crate::shared::domain::ids::{IdOfProject, IdOfSimulation, IdOfVariant};

pub use super::persistence::SimulationWithAncestry;

use super::{
    model::{
        AssessmentOfRandomSource, AssignmentOfAgentToPlayer, AttributesOfSimulation,
        ConfigurationOfAgent, DefaultsOfAgent, EventOfSimulationLifecycle, ResultOfTrial,
        Simulation, SnapshotOfVariant, StatusOfTrial, Trial,
    },
    persistence::{self, ErrorOfSimulationPersistence},
};

#[derive(Debug, Clone, PartialEq)]
pub struct AssignmentRequestedByUser {
    pub number_of_player: u32,
    pub registered_agent_name: String,
    pub configuration: ConfigurationOfAgent,
}

#[derive(Debug, Clone, PartialEq)]
pub struct RequestToCreateSimulation {
    pub id_of_variant: IdOfVariant,
    pub name: String,
    pub notes: String,
    pub count_of_trials_requested: u32,
    pub max_turns_per_player: Option<u32>,
    pub assignments: Vec<AssignmentRequestedByUser>,
}

#[derive(Debug, Clone, PartialEq)]
pub struct StatisticsOfPlayerInSimulation {
    pub number_of_player: u32,
    pub count_of_completed_trials: u32,
    pub count_of_wins: u32,
    pub count_of_first_places: u32,
    pub average_rank: Option<f64>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct StatusOfSimulationQueue {
    pub id_of_active_simulation: Option<IdOfSimulation>,
    pub count_of_queued_simulations: u32,
}

#[derive(Debug, Clone, PartialEq)]
pub struct SummaryOfSimulation {
    pub count_of_trials_requested: u32,
    pub count_of_pending_trials: u32,
    pub count_of_running_trials: u32,
    pub count_of_completed_trials: u32,
    pub count_of_truncated_trials: u32,
    pub count_of_cancelled_trials: u32,
    pub count_of_failed_trials: u32,
    pub count_of_skipped_trials: u32,
    /// Completed trials without a single winner (draws and games with no winner field).
    pub count_of_trials_without_unique_winner: u32,
    /// Mean execution duration over trials that returned a result, including truncations.
    pub average_duration_in_milliseconds: Option<f64>,
    /// Mean recorded setup + playout moves over trials that returned a result.
    pub average_count_of_moves: Option<f64>,
    /// Outcome statistics are player-indexed because Ludii rankings are indexed by player.
    pub players: Vec<StatisticsOfPlayerInSimulation>,
}

/// Facts returned by the trusted Ludii runtime, not supplied by the frontend.
#[derive(Debug, Clone, PartialEq)]
pub struct AssessmentOfExecutionEnvironment {
    pub version_of_ludii: String,
    pub version_of_java: String,
    pub assessment_of_game_randomness: AssessmentOfRandomSource,
    pub assessments_of_agents: BTreeMap<String, AssessmentOfRandomSource>,
    pub defaults_of_agents: BTreeMap<String, DefaultsOfAgent>,
}

#[derive(Debug, Error)]
pub enum ErrorOfSimulationOperation {
    #[error(transparent)]
    Persistence(#[from] ErrorOfSimulationPersistence),
    #[error("The selected agent '{0}' is not registered or is not compatible with this variant.")]
    AgentNotCompatible(String),
    #[error("The simulation settings are invalid: {0}")]
    InvalidConfiguration(#[from] super::model::ErrorOfSimulation),
    #[error("The simulation annotations are invalid: {0}")]
    InvalidAnnotations(#[source] super::model::ErrorOfSimulation),
}

pub async fn update_annotations_of_simulation(
    database: &SqlitePool,
    id_of_simulation: IdOfSimulation,
    name: String,
    notes: String,
) -> Result<Simulation, ErrorOfSimulationOperation> {
    let mut simulation = persistence::get_simulation(database, id_of_simulation).await?;
    simulation
        .update_annotations(name, notes)
        .map_err(ErrorOfSimulationOperation::InvalidAnnotations)?;
    persistence::update_annotations_of_simulation(database, &simulation).await?;

    Ok(persistence::get_simulation(database, id_of_simulation).await?)
}

pub async fn delete_simulation(
    database: &SqlitePool,
    id_of_simulation: IdOfSimulation,
) -> Result<(), ErrorOfSimulationOperation> {
    persistence::delete_simulation(database, id_of_simulation).await?;
    Ok(())
}

pub async fn create_simulation(
    database: &SqlitePool,
    request: RequestToCreateSimulation,
    assessment: AssessmentOfExecutionEnvironment,
) -> Result<Simulation, ErrorOfSimulationOperation> {
    let stored_variant = persistence::get_variant_snapshot(database, request.id_of_variant).await?;
    let assignments = request
        .assignments
        .into_iter()
        .map(|assignment| {
            let assessment_of_randomness = assessment
                .assessments_of_agents
                .get(&assignment.registered_agent_name)
                .cloned()
                .ok_or_else(|| {
                    ErrorOfSimulationOperation::AgentNotCompatible(
                        assignment.registered_agent_name.clone(),
                    )
                })?;
            let defaults_of_agent = assessment
                .defaults_of_agents
                .get(&assignment.registered_agent_name)
                .cloned()
                .ok_or_else(|| {
                    ErrorOfSimulationOperation::AgentNotCompatible(
                        assignment.registered_agent_name.clone(),
                    )
                })?;
            Ok(AssignmentOfAgentToPlayer {
                number_of_player: assignment.number_of_player,
                slot_of_agent: assignment.number_of_player,
                registered_agent_name: assignment.registered_agent_name,
                configuration: assignment.configuration,
                defaults_of_agent: Some(defaults_of_agent),
                assessment_of_randomness,
            })
        })
        .collect::<Result<Vec<_>, ErrorOfSimulationOperation>>()?;

    let simulation = Simulation::build(AttributesOfSimulation {
        name: request.name,
        notes: request.notes,
        variant: SnapshotOfVariant {
            id: stored_variant.id,
            content_of_source: stored_variant.content_of_source,
            fingerprint_of_source_content: stored_variant.fingerprint_of_source_content,
            fingerprint: stored_variant.fingerprint,
            selections: stored_variant.selections,
        },
        count_of_trials_requested: request.count_of_trials_requested,
        max_turns_per_player: request.max_turns_per_player,
        assignments,
        assessment_of_game_randomness: assessment.assessment_of_game_randomness,
        version_of_ludii: assessment.version_of_ludii,
        version_of_java: assessment.version_of_java,
    })?;

    let id_of_simulation = *simulation.id();
    persistence::insert_simulation(database, &simulation).await?;
    Ok(persistence::get_simulation(database, id_of_simulation).await?)
}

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

#[derive(Debug, Clone, PartialEq)]
pub struct QueuedSimulation {
    pub queue_position: u32,
    pub simulation: SimulationWithAncestry,
}

pub async fn list_queued_simulations(
    database: &SqlitePool,
) -> Result<Vec<QueuedSimulation>, ErrorOfSimulationOperation> {
    Ok(persistence::list_queued_simulations(database)
        .await?
        .into_iter()
        .map(|(queue_position, simulation)| QueuedSimulation {
            queue_position,
            simulation,
        })
        .collect())
}

pub async fn activate_next_queued_simulation(
    database: &SqlitePool,
) -> Result<Option<IdOfSimulation>, ErrorOfSimulationOperation> {
    Ok(persistence::activate_next_queued_simulation(database).await?)
}

pub async fn get_simulation_queue_status(
    database: &SqlitePool,
) -> Result<StatusOfSimulationQueue, ErrorOfSimulationOperation> {
    let status = persistence::get_simulation_queue_status(database).await?;
    Ok(StatusOfSimulationQueue {
        id_of_active_simulation: status.id_of_active_simulation,
        count_of_queued_simulations: status.count_of_queued_simulations,
    })
}

pub async fn transition_simulation(
    database: &SqlitePool,
    id_of_simulation: IdOfSimulation,
    event: EventOfSimulationLifecycle,
    failure_message: Option<String>,
) -> Result<Simulation, ErrorOfSimulationOperation> {
    let mut simulation = persistence::get_simulation(database, id_of_simulation).await?;
    let previous_status = simulation.status();
    simulation.apply_lifecycle_event(event, failure_message)?;
    persistence::update_lifecycle_status(database, id_of_simulation, previous_status, &simulation)
        .await?;
    Ok(persistence::get_simulation(database, id_of_simulation).await?)
}

pub async fn list_trials_of_simulation(
    database: &SqlitePool,
    id_of_simulation: IdOfSimulation,
) -> Result<Vec<super::model::Trial>, ErrorOfSimulationOperation> {
    Ok(persistence::list_trials_of_simulation(database, id_of_simulation).await?)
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

pub async fn start_trial(
    database: &SqlitePool,
    id_of_simulation: IdOfSimulation,
    number_of_trial: u32,
    worker_id: Option<&str>,
) -> Result<(), ErrorOfSimulationOperation> {
    persistence::start_trial(database, id_of_simulation, number_of_trial, worker_id).await?;
    Ok(())
}

pub async fn has_pending_trial(
    database: &SqlitePool,
    id_of_simulation: IdOfSimulation,
) -> Result<bool, ErrorOfSimulationOperation> {
    Ok(persistence::has_pending_trial(database, id_of_simulation).await?)
}

pub async fn claim_next_pending_trial(
    database: &SqlitePool,
    id_of_simulation: IdOfSimulation,
    worker_id: &str,
) -> Result<Option<Trial>, ErrorOfSimulationOperation> {
    Ok(persistence::claim_next_pending_trial(database, id_of_simulation, worker_id).await?)
}

pub async fn finish_trial(
    database: &SqlitePool,
    id_of_simulation: IdOfSimulation,
    number_of_trial: u32,
    status: StatusOfTrial,
    result: Option<ResultOfTrial>,
    message_of_failure: Option<String>,
) -> Result<(), ErrorOfSimulationOperation> {
    persistence::finish_trial(
        database,
        id_of_simulation,
        number_of_trial,
        status,
        result.as_ref(),
        message_of_failure.as_deref(),
    )
    .await?;
    Ok(())
}

pub async fn skip_pending_trials(
    database: &SqlitePool,
    id_of_simulation: IdOfSimulation,
    reason: super::model::TerminationReasonOfTrial,
) -> Result<u64, ErrorOfSimulationOperation> {
    Ok(persistence::skip_pending_trials(database, id_of_simulation, reason).await?)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::features::simulations::model::SeedabilityOfRandomSource;

    #[test]
    fn runtime_assessment_is_a_separate_trusted_input_from_the_user_request() {
        let assessment = AssessmentOfExecutionEnvironment {
            version_of_ludii: "1.3.14".to_owned(),
            version_of_java: "25".to_owned(),
            assessment_of_game_randomness: AssessmentOfRandomSource {
                seedability: SeedabilityOfRandomSource::NotGuaranteed,
                details: vec!["The runtime reports an independent random source".to_owned()],
            },
            assessments_of_agents: BTreeMap::new(),
            defaults_of_agents: BTreeMap::new(),
        };
        assert_eq!(
            assessment.assessment_of_game_randomness.seedability,
            SeedabilityOfRandomSource::NotGuaranteed
        );
    }
}

#[cfg(test)]
mod persistence_tests {
    use super::*;
    use crate::features::simulations::model::{
        RankOfPlayer, SeedabilityOfRandomSource, TerminationReasonOfTrial,
        VERSION_OF_LUDII_TRIAL_SERIALIZATION,
    };
    use crate::features::simulations::test_support::database_with_variant;

    fn request(id_of_variant: IdOfVariant, agent_name: &str) -> RequestToCreateSimulation {
        RequestToCreateSimulation {
            id_of_variant,
            name: "Agent matchup".to_owned(),
            notes: String::new(),
            count_of_trials_requested: 3,
            max_turns_per_player: Some(100),
            assignments: (1..=2)
                .map(|number_of_player| AssignmentRequestedByUser {
                    number_of_player,
                    registered_agent_name: agent_name.to_owned(),
                    configuration: ConfigurationOfAgent::default(),
                })
                .collect(),
        }
    }

    fn assessment(seedability: SeedabilityOfRandomSource) -> AssessmentOfExecutionEnvironment {
        AssessmentOfExecutionEnvironment {
            version_of_ludii: "1.3.14".to_owned(),
            version_of_java: "25.0.5".to_owned(),
            assessment_of_game_randomness: AssessmentOfRandomSource {
                seedability: SeedabilityOfRandomSource::Guaranteed,
                details: Vec::new(),
            },
            assessments_of_agents: BTreeMap::from([(
                "ControlledAgent".to_owned(),
                AssessmentOfRandomSource {
                    seedability,
                    details: if seedability == SeedabilityOfRandomSource::Guaranteed {
                        Vec::new()
                    } else {
                        vec!["The configured agent path is not certified deterministic".to_owned()]
                    },
                },
            )]),
            defaults_of_agents: BTreeMap::from([(
                "ControlledAgent".to_owned(),
                DefaultsOfAgent {
                    max_seconds_per_move: Some(3.5),
                    max_iterations_per_move: Some(7_500),
                    max_search_depth_per_move: Some(42),
                    leniency: Some(0.25),
                },
            )]),
        }
    }

    fn completed_result() -> ResultOfTrial {
        ResultOfTrial {
            termination_reason: TerminationReasonOfTrial::GameEnded,
            number_of_winning_player: Some(1),
            ranking: vec![
                RankOfPlayer {
                    number_of_player: 1,
                    rank: 1.0,
                },
                RankOfPlayer {
                    number_of_player: 2,
                    rank: 2.0,
                },
            ],
            end_type: Some("Decision".to_owned()),
            count_of_setup_moves: 0,
            count_of_playout_moves: 7,
            mappings_of_players_to_agents_at_initialization: vec![
                crate::features::simulations::model::MappingOfPlayerToAgent {
                    number_of_player: 1,
                    slot_of_agent: 1,
                },
                crate::features::simulations::model::MappingOfPlayerToAgent {
                    number_of_player: 2,
                    slot_of_agent: 2,
                },
            ],
            mappings_of_players_to_agents_at_completion: vec![
                crate::features::simulations::model::MappingOfPlayerToAgent {
                    number_of_player: 1,
                    slot_of_agent: 1,
                },
                crate::features::simulations::model::MappingOfPlayerToAgent {
                    number_of_player: 2,
                    slot_of_agent: 2,
                },
            ],
            timings_of_agents: Vec::new(),
            turns_of_players: vec![
                crate::features::simulations::model::TurnsOfPlayer {
                    number_of_player: 1,
                    count_of_turns: 3,
                },
                crate::features::simulations::model::TurnsOfPlayer {
                    number_of_player: 2,
                    count_of_turns: 4,
                },
            ],
            duration_in_milliseconds: 25,
            version_of_move_serialization: VERSION_OF_LUDII_TRIAL_SERIALIZATION,
            serialized_moves: vec!["move-1".to_owned()],
        }
    }

    #[tokio::test]
    async fn creates_configuration_and_all_pending_trials_in_one_transaction() {
        let (_directory, database, id_of_variant) = database_with_variant().await;
        let simulation = create_simulation(
            &database,
            request(id_of_variant, "ControlledAgent"),
            assessment(SeedabilityOfRandomSource::Guaranteed),
        )
        .await
        .unwrap();
        let trials = list_trials_of_simulation(&database, *simulation.id())
            .await
            .unwrap();

        assert_eq!(
            simulation.status(),
            super::super::model::StatusOfSimulation::Queued
        );
        assert_eq!(simulation.name().as_ref(), "Agent matchup");
        assert_eq!(simulation.notes().as_ref(), "");
        assert_eq!(trials.len(), 3);
        assert_eq!(simulation.configuration().assignments.len(), 2);
        assert!(
            simulation
                .configuration()
                .assignments
                .iter()
                .all(|assignment| assignment.registered_agent_name == "ControlledAgent")
        );
        assert_eq!(simulation.configuration().assignments[0].slot_of_agent, 1,);
        assert_eq!(simulation.configuration().assignments[1].slot_of_agent, 2,);
        assert_eq!(
            simulation.configuration().assignments[0].defaults_of_agent,
            Some(DefaultsOfAgent {
                max_seconds_per_move: Some(3.5),
                max_iterations_per_move: Some(7_500),
                max_search_depth_per_move: Some(42),
                leniency: Some(0.25),
            }),
        );
        assert_eq!(
            simulation.configuration().assignments[0]
                .configuration
                .max_seconds_per_move,
            None,
            "capturing defaults must not convert them into explicit execution overrides",
        );
        assert!(
            trials
                .iter()
                .all(|trial| trial.status() == StatusOfTrial::Pending)
        );
    }

    #[tokio::test]
    async fn explicit_agent_overrides_remain_distinct_from_captured_defaults_after_reload() {
        let (_directory, database, id_of_variant) = database_with_variant().await;
        let mut request = request(id_of_variant, "ControlledAgent");
        request.assignments[0].configuration.max_seconds_per_move = Some(1.25);

        let created = create_simulation(
            &database,
            request,
            assessment(SeedabilityOfRandomSource::Guaranteed),
        )
        .await
        .unwrap();
        let reloaded = get_simulation(&database, *created.id()).await.unwrap();
        let assignment = &reloaded.configuration().assignments[0];

        assert_eq!(assignment.configuration.max_seconds_per_move, Some(1.25));
        assert_eq!(
            assignment
                .defaults_of_agent
                .as_ref()
                .unwrap()
                .max_seconds_per_move,
            Some(3.5),
        );
    }

    #[tokio::test]
    async fn configuration_fingerprint_includes_the_captured_agent_defaults() {
        let (_directory, database, id_of_variant) = database_with_variant().await;
        let first = create_simulation(
            &database,
            request(id_of_variant, "ControlledAgent"),
            assessment(SeedabilityOfRandomSource::Guaranteed),
        )
        .await
        .unwrap();
        let mut changed_assessment = assessment(SeedabilityOfRandomSource::Guaranteed);
        changed_assessment
            .defaults_of_agents
            .get_mut("ControlledAgent")
            .unwrap()
            .max_seconds_per_move = Some(4.0);
        let second = create_simulation(
            &database,
            request(id_of_variant, "ControlledAgent"),
            changed_assessment,
        )
        .await
        .unwrap();

        assert_ne!(
            first.fingerprint_of_configuration(),
            second.fingerprint_of_configuration(),
            "a changed inspected default changes the immutable execution snapshot fingerprint",
        );
    }

    #[tokio::test]
    async fn identical_configurations_create_independent_simulations_with_distinct_master_seeds() {
        let (_directory, database, id_of_variant) = database_with_variant().await;
        let first = create_simulation(
            &database,
            request(id_of_variant, "ControlledAgent"),
            assessment(SeedabilityOfRandomSource::NotGuaranteed),
        )
        .await
        .unwrap();
        let second = create_simulation(
            &database,
            request(id_of_variant, "ControlledAgent"),
            assessment(SeedabilityOfRandomSource::NotGuaranteed),
        )
        .await
        .unwrap();

        assert_ne!(first.id(), second.id());
        assert_ne!(
            first.configuration().master_seed,
            second.configuration().master_seed,
        );
        assert_eq!(
            first.fingerprint_of_configuration(),
            second.fingerprint_of_configuration(),
            "configuration fingerprints remain useful for comparison but do not deduplicate runs",
        );
    }

    #[tokio::test]
    async fn scheduler_activation_claims_only_the_fifo_head_and_releases_for_successor() {
        let (_directory, database, id_of_variant) = database_with_variant().await;
        let first = create_simulation(
            &database,
            request(id_of_variant, "ControlledAgent"),
            assessment(SeedabilityOfRandomSource::NotGuaranteed),
        )
        .await
        .unwrap();
        let second = create_simulation(
            &database,
            request(id_of_variant, "ControlledAgent"),
            assessment(SeedabilityOfRandomSource::NotGuaranteed),
        )
        .await
        .unwrap();

        assert_eq!(
            activate_next_queued_simulation(&database).await.unwrap(),
            Some(*first.id())
        );
        assert_eq!(
            activate_next_queued_simulation(&database).await.unwrap(),
            None,
            "the active simulation lease prevents a second activation",
        );
        let queue_status = get_simulation_queue_status(&database).await.unwrap();
        assert_eq!(queue_status.id_of_active_simulation, Some(*first.id()));
        assert_eq!(queue_status.count_of_queued_simulations, 1);

        transition_simulation(
            &database,
            *first.id(),
            EventOfSimulationLifecycle::Fail,
            Some("fixture failure".to_owned()),
        )
        .await
        .unwrap();
        assert_eq!(
            activate_next_queued_simulation(&database).await.unwrap(),
            Some(*second.id())
        );
        let second_after_activation = get_simulation(&database, *second.id()).await.unwrap();
        assert_eq!(
            second_after_activation.status(),
            super::super::model::StatusOfSimulation::Running
        );
    }

    #[tokio::test]
    async fn multiple_trials_can_be_claimed_and_each_trial_can_only_be_claimed_once() {
        let (_directory, database, id_of_variant) = database_with_variant().await;
        let simulation = create_simulation(
            &database,
            request(id_of_variant, "ControlledAgent"),
            assessment(SeedabilityOfRandomSource::NotGuaranteed),
        )
        .await
        .unwrap();
        transition_simulation(
            &database,
            *simulation.id(),
            EventOfSimulationLifecycle::Start,
            None,
        )
        .await
        .unwrap();

        start_trial(&database, *simulation.id(), 2, Some("worker-2"))
            .await
            .unwrap();
        start_trial(&database, *simulation.id(), 1, Some("worker-1"))
            .await
            .unwrap();

        let trials = list_trials_of_simulation(&database, *simulation.id())
            .await
            .unwrap();
        assert_eq!(trials.len(), 3);

        let trial_1 = trials.iter().find(|trial| trial.number() == 1).unwrap();
        assert_eq!(trial_1.status(), StatusOfTrial::Running);
        assert_eq!(trial_1.worker_id(), Some("worker-1"));

        let trial_2 = trials.iter().find(|trial| trial.number() == 2).unwrap();
        assert_eq!(trial_2.status(), StatusOfTrial::Running);
        assert_eq!(trial_2.worker_id(), Some("worker-2"));

        // Claiming two of three trials must leave the unclaimed trial pending.
        let trial_3 = trials.iter().find(|trial| trial.number() == 3).unwrap();
        assert_eq!(trial_3.status(), StatusOfTrial::Pending);
        assert_eq!(trial_3.worker_id(), None);

        let duplicate_claim =
            start_trial(&database, *simulation.id(), 1, Some("another-worker")).await;
        assert!(matches!(
            duplicate_claim,
            Err(ErrorOfSimulationOperation::Persistence(
                ErrorOfSimulationPersistence::ConcurrentModification
            ))
        ));

        // A failed duplicate claim must not overwrite the original worker assignment.
        let trials_after_duplicate_claim = list_trials_of_simulation(&database, *simulation.id())
            .await
            .unwrap();
        let trial_1_after_duplicate_claim = trials_after_duplicate_claim
            .iter()
            .find(|trial| trial.number() == 1)
            .unwrap();
        assert_eq!(
            trial_1_after_duplicate_claim.status(),
            StatusOfTrial::Running
        );
        assert_eq!(trial_1_after_duplicate_claim.worker_id(), Some("worker-1"));
    }

    #[tokio::test]
    async fn atomically_claims_pending_trials_in_number_order_until_exhausted() {
        let (_directory, database, id_of_variant) = database_with_variant().await;
        let simulation = create_simulation(
            &database,
            request(id_of_variant, "ControlledAgent"),
            assessment(SeedabilityOfRandomSource::NotGuaranteed),
        )
        .await
        .unwrap();
        transition_simulation(
            &database,
            *simulation.id(),
            EventOfSimulationLifecycle::Start,
            None,
        )
        .await
        .unwrap();
        assert!(
            has_pending_trial(&database, *simulation.id())
                .await
                .unwrap()
        );

        let (first, second) = tokio::join!(
            claim_next_pending_trial(&database, *simulation.id(), "worker-1"),
            claim_next_pending_trial(&database, *simulation.id(), "worker-2"),
        );
        let first = first.unwrap().unwrap();
        let second = second.unwrap().unwrap();
        let third = claim_next_pending_trial(&database, *simulation.id(), "worker-3")
            .await
            .unwrap()
            .unwrap();
        let exhausted = claim_next_pending_trial(&database, *simulation.id(), "worker-4")
            .await
            .unwrap();

        let numbers_of_first_claims = [first.number(), second.number()]
            .into_iter()
            .collect::<std::collections::BTreeSet<_>>();
        assert_eq!(
            numbers_of_first_claims,
            std::collections::BTreeSet::from([1_u32, 2_u32])
        );
        assert_ne!(first.worker_id(), second.worker_id());
        assert_eq!(third.number(), 3);
        assert_eq!(third.worker_id(), Some("worker-3"));
        assert!(exhausted.is_none());
        assert!(
            !has_pending_trial(&database, *simulation.id())
                .await
                .unwrap()
        );

        let trials = list_trials_of_simulation(&database, *simulation.id())
            .await
            .unwrap();
        assert!(
            trials
                .iter()
                .all(|trial| trial.status() == StatusOfTrial::Running)
        );
        assert_eq!(
            trials
                .iter()
                .filter_map(|trial| trial.worker_id())
                .collect::<std::collections::BTreeSet<_>>()
                .len(),
            3,
        );
    }

    #[tokio::test]
    async fn persists_completed_and_truncated_trials_as_different_outcomes() {
        let (_directory, database, id_of_variant) = database_with_variant().await;
        let simulation = create_simulation(
            &database,
            request(id_of_variant, "ControlledAgent"),
            assessment(SeedabilityOfRandomSource::NotGuaranteed),
        )
        .await
        .unwrap();
        transition_simulation(
            &database,
            *simulation.id(),
            EventOfSimulationLifecycle::Start,
            None,
        )
        .await
        .unwrap();

        start_trial(&database, *simulation.id(), 1, None)
            .await
            .unwrap();
        finish_trial(
            &database,
            *simulation.id(),
            1,
            StatusOfTrial::Completed,
            Some(ResultOfTrial {
                termination_reason: TerminationReasonOfTrial::GameEnded,
                number_of_winning_player: Some(1),
                ranking: vec![
                    RankOfPlayer {
                        number_of_player: 1,
                        rank: 1.0,
                    },
                    RankOfPlayer {
                        number_of_player: 2,
                        rank: 2.0,
                    },
                ],
                end_type: Some("Decision".to_owned()),
                count_of_setup_moves: 0,
                count_of_playout_moves: 7,
                mappings_of_players_to_agents_at_initialization: vec![
                    crate::features::simulations::model::MappingOfPlayerToAgent {
                        number_of_player: 1,
                        slot_of_agent: 1,
                    },
                    crate::features::simulations::model::MappingOfPlayerToAgent {
                        number_of_player: 2,
                        slot_of_agent: 2,
                    },
                ],
                mappings_of_players_to_agents_at_completion: vec![
                    crate::features::simulations::model::MappingOfPlayerToAgent {
                        number_of_player: 1,
                        slot_of_agent: 1,
                    },
                    crate::features::simulations::model::MappingOfPlayerToAgent {
                        number_of_player: 2,
                        slot_of_agent: 2,
                    },
                ],
                timings_of_agents: Vec::new(),
                turns_of_players: vec![
                    crate::features::simulations::model::TurnsOfPlayer {
                        number_of_player: 1,
                        count_of_turns: 3,
                    },
                    crate::features::simulations::model::TurnsOfPlayer {
                        number_of_player: 2,
                        count_of_turns: 4,
                    },
                ],
                duration_in_milliseconds: 25,
                version_of_move_serialization: VERSION_OF_LUDII_TRIAL_SERIALIZATION,
                serialized_moves: vec!["move-1".to_owned()],
            }),
            None,
        )
        .await
        .unwrap();

        start_trial(&database, *simulation.id(), 2, None)
            .await
            .unwrap();
        finish_trial(
            &database,
            *simulation.id(),
            2,
            StatusOfTrial::Truncated,
            Some(ResultOfTrial {
                termination_reason: TerminationReasonOfTrial::MaxTurnLimitReached,
                number_of_winning_player: None,
                ranking: Vec::new(),
                end_type: None,
                count_of_setup_moves: 0,
                count_of_playout_moves: 100,
                mappings_of_players_to_agents_at_initialization: vec![
                    crate::features::simulations::model::MappingOfPlayerToAgent {
                        number_of_player: 1,
                        slot_of_agent: 1,
                    },
                    crate::features::simulations::model::MappingOfPlayerToAgent {
                        number_of_player: 2,
                        slot_of_agent: 2,
                    },
                ],
                mappings_of_players_to_agents_at_completion: vec![
                    crate::features::simulations::model::MappingOfPlayerToAgent {
                        number_of_player: 1,
                        slot_of_agent: 1,
                    },
                    crate::features::simulations::model::MappingOfPlayerToAgent {
                        number_of_player: 2,
                        slot_of_agent: 2,
                    },
                ],
                timings_of_agents: Vec::new(),
                turns_of_players: vec![
                    crate::features::simulations::model::TurnsOfPlayer {
                        number_of_player: 1,
                        count_of_turns: 100,
                    },
                    crate::features::simulations::model::TurnsOfPlayer {
                        number_of_player: 2,
                        count_of_turns: 99,
                    },
                ],
                duration_in_milliseconds: 350,
                version_of_move_serialization: VERSION_OF_LUDII_TRIAL_SERIALIZATION,
                serialized_moves: Vec::new(),
            }),
            None,
        )
        .await
        .unwrap();

        let trials = list_trials_of_simulation(&database, *simulation.id())
            .await
            .unwrap();
        assert_eq!(trials[0].status(), StatusOfTrial::Completed);
        assert_eq!(trials[0].result().unwrap().ranking.len(), 2);
        assert_eq!(trials[1].status(), StatusOfTrial::Truncated);
        assert!(trials[1].result().unwrap().ranking.is_empty());
    }

    #[tokio::test]
    async fn pause_persists_in_flight_results_and_cancel_skips_only_pending_trials() {
        let (_directory, database, id_of_variant) = database_with_variant().await;
        let simulation = create_simulation(
            &database,
            request(id_of_variant, "ControlledAgent"),
            assessment(SeedabilityOfRandomSource::NotGuaranteed),
        )
        .await
        .unwrap();
        let id_of_simulation = *simulation.id();
        transition_simulation(
            &database,
            id_of_simulation,
            EventOfSimulationLifecycle::Start,
            None,
        )
        .await
        .unwrap();

        start_trial(&database, id_of_simulation, 1, None)
            .await
            .unwrap();
        finish_trial(
            &database,
            id_of_simulation,
            1,
            StatusOfTrial::Completed,
            Some(completed_result()),
            None,
        )
        .await
        .unwrap();
        start_trial(&database, id_of_simulation, 2, None)
            .await
            .unwrap();
        transition_simulation(
            &database,
            id_of_simulation,
            EventOfSimulationLifecycle::RequestPause,
            None,
        )
        .await
        .unwrap();
        finish_trial(
            &database,
            id_of_simulation,
            2,
            StatusOfTrial::Completed,
            Some(completed_result()),
            None,
        )
        .await
        .unwrap();
        let paused = transition_simulation(
            &database,
            id_of_simulation,
            EventOfSimulationLifecycle::AcknowledgePause,
            None,
        )
        .await
        .unwrap();

        assert_eq!(
            paused.status(),
            super::super::model::StatusOfSimulation::Paused
        );
        let trials = list_trials_of_simulation(&database, id_of_simulation)
            .await
            .unwrap();
        assert_eq!(trials[0].status(), StatusOfTrial::Completed);
        assert_eq!(trials[1].status(), StatusOfTrial::Completed);
        assert!(
            trials[2..]
                .iter()
                .all(|trial| trial.status() == StatusOfTrial::Pending)
        );

        let cancelled = transition_simulation(
            &database,
            id_of_simulation,
            EventOfSimulationLifecycle::Cancel,
            None,
        )
        .await
        .unwrap();
        assert_eq!(
            cancelled.status(),
            super::super::model::StatusOfSimulation::Cancelled
        );
        let trials = list_trials_of_simulation(&database, id_of_simulation)
            .await
            .unwrap();
        assert_eq!(trials[0].status(), StatusOfTrial::Completed);
        assert_eq!(trials[1].status(), StatusOfTrial::Completed);
        assert!(trials[2..].iter().all(|trial| {
            trial.status() == StatusOfTrial::Skipped
                && trial.termination_reason() == Some(TerminationReasonOfTrial::SimulationCancelled)
        }));
    }

    #[tokio::test]
    async fn cancellation_is_rejected_while_simulation_is_queued_or_running() {
        let (_directory, database, id_of_variant) = database_with_variant().await;
        let simulation = create_simulation(
            &database,
            request(id_of_variant, "ControlledAgent"),
            assessment(SeedabilityOfRandomSource::NotGuaranteed),
        )
        .await
        .unwrap();
        let id_of_simulation = *simulation.id();

        assert!(
            transition_simulation(
                &database,
                id_of_simulation,
                EventOfSimulationLifecycle::Cancel,
                None,
            )
            .await
            .is_err()
        );

        transition_simulation(
            &database,
            id_of_simulation,
            EventOfSimulationLifecycle::Start,
            None,
        )
        .await
        .unwrap();
        assert!(
            transition_simulation(
                &database,
                id_of_simulation,
                EventOfSimulationLifecycle::Cancel,
                None,
            )
            .await
            .is_err()
        );
    }

    #[tokio::test]
    async fn summary_counts_trial_states_and_aggregates_only_completed_outcomes() {
        let (_directory, database, id_of_variant) = database_with_variant().await;
        let simulation = create_simulation(
            &database,
            request(id_of_variant, "ControlledAgent"),
            assessment(SeedabilityOfRandomSource::NotGuaranteed),
        )
        .await
        .unwrap();
        let id_of_simulation = *simulation.id();
        transition_simulation(
            &database,
            id_of_simulation,
            EventOfSimulationLifecycle::Start,
            None,
        )
        .await
        .unwrap();

        start_trial(&database, id_of_simulation, 1, None)
            .await
            .unwrap();
        finish_trial(
            &database,
            id_of_simulation,
            1,
            StatusOfTrial::Completed,
            Some(completed_result()),
            None,
        )
        .await
        .unwrap();

        let mut truncated_result = completed_result();
        truncated_result.termination_reason = TerminationReasonOfTrial::MaxTurnLimitReached;
        truncated_result.number_of_winning_player = None;
        truncated_result.ranking.clear();
        truncated_result.count_of_playout_moves = 2;
        truncated_result.duration_in_milliseconds = 50;
        truncated_result.turns_of_players = vec![
            crate::features::simulations::model::TurnsOfPlayer {
                number_of_player: 1,
                count_of_turns: 100,
            },
            crate::features::simulations::model::TurnsOfPlayer {
                number_of_player: 2,
                count_of_turns: 100,
            },
        ];
        start_trial(&database, id_of_simulation, 2, None)
            .await
            .unwrap();
        finish_trial(
            &database,
            id_of_simulation,
            2,
            StatusOfTrial::Truncated,
            Some(truncated_result),
            None,
        )
        .await
        .unwrap();

        let summary = get_simulation_summary(&database, id_of_simulation)
            .await
            .unwrap();
        assert_eq!(summary.count_of_trials_requested, 3);
        assert_eq!(summary.count_of_completed_trials, 1);
        assert_eq!(summary.count_of_truncated_trials, 1);
        assert_eq!(summary.count_of_pending_trials, 1);
        assert_eq!(summary.count_of_trials_without_unique_winner, 0);
        assert_eq!(summary.average_duration_in_milliseconds, Some(37.5));
        assert_eq!(summary.average_count_of_moves, Some(4.5));
        assert_eq!(summary.players[0].count_of_wins, 1);
        assert_eq!(summary.players[0].count_of_first_places, 1);
        assert_eq!(summary.players[0].average_rank, Some(1.0));
        assert_eq!(summary.players[1].average_rank, Some(2.0));
    }

    #[tokio::test]
    async fn lists_queued_simulations_in_persistent_fifo_order() {
        let (_directory, database, id_of_variant) = database_with_variant().await;
        let first = create_simulation(
            &database,
            request(id_of_variant, "ControlledAgent"),
            assessment(SeedabilityOfRandomSource::NotGuaranteed),
        )
        .await
        .unwrap();
        let second = create_simulation(
            &database,
            request(id_of_variant, "ControlledAgent"),
            assessment(SeedabilityOfRandomSource::NotGuaranteed),
        )
        .await
        .unwrap();

        let queue = list_queued_simulations(&database).await.unwrap();
        assert_eq!(queue.len(), 2);
        assert_eq!(queue[0].queue_position, 1);
        assert_eq!(*queue[0].simulation.simulation.id(), *first.id());
        assert_eq!(queue[1].queue_position, 2);
        assert_eq!(*queue[1].simulation.simulation.id(), *second.id());

        let (id_of_project, id_of_prototype) = sqlx::query_as::<_, (String, String)>(
            "SELECT prototypes.id_of_project, prototypes.id \
             FROM variants_of_prototype AS variants \
             INNER JOIN prototypes ON prototypes.id = variants.id_of_prototype \
             WHERE variants.id = ?",
        )
        .bind(id_of_variant.to_string())
        .fetch_one(&database)
        .await
        .unwrap();
        for queued in &queue {
            assert_eq!(queued.simulation.id_of_project.to_string(), id_of_project);
            assert_eq!(
                queued.simulation.id_of_prototype.to_string(),
                id_of_prototype
            );
            assert_eq!(
                queued.simulation.simulation.configuration().variant.id,
                id_of_variant
            );
        }
    }

    #[tokio::test]
    async fn loads_simulation_details_with_owning_project_and_prototype_ids() {
        let (_directory, database, id_of_variant) = database_with_variant().await;
        let simulation = create_simulation(
            &database,
            request(id_of_variant, "ControlledAgent"),
            assessment(SeedabilityOfRandomSource::NotGuaranteed),
        )
        .await
        .unwrap();

        let details = get_simulation_details(&database, *simulation.id())
            .await
            .unwrap();
        let (id_of_project, id_of_prototype) = sqlx::query_as::<_, (String, String)>(
            "SELECT prototypes.id_of_project, prototypes.id \
             FROM variants_of_prototype AS variants \
             INNER JOIN prototypes ON prototypes.id = variants.id_of_prototype \
             WHERE variants.id = ?",
        )
        .bind(id_of_variant.to_string())
        .fetch_one(&database)
        .await
        .unwrap();

        assert_eq!(*details.simulation.id(), *simulation.id());
        assert_eq!(details.simulation.configuration().variant.id, id_of_variant);
        assert_eq!(details.id_of_project.to_string(), id_of_project);
        assert_eq!(details.id_of_prototype.to_string(), id_of_prototype);
    }

    #[tokio::test]
    async fn failed_simulation_does_not_accept_more_trial_claims() {
        let (_directory, database, id_of_variant) = database_with_variant().await;
        let simulation = create_simulation(
            &database,
            request(id_of_variant, "ControlledAgent"),
            assessment(SeedabilityOfRandomSource::NotGuaranteed),
        )
        .await
        .unwrap();
        let id_of_simulation = *simulation.id();
        transition_simulation(
            &database,
            id_of_simulation,
            EventOfSimulationLifecycle::Start,
            None,
        )
        .await
        .unwrap();
        start_trial(&database, id_of_simulation, 1, None)
            .await
            .unwrap();
        finish_trial(
            &database,
            id_of_simulation,
            1,
            StatusOfTrial::Failed,
            None,
            Some("fixture failure".to_owned()),
        )
        .await
        .unwrap();
        transition_simulation(
            &database,
            id_of_simulation,
            EventOfSimulationLifecycle::Fail,
            Some("A trial failed.".to_owned()),
        )
        .await
        .unwrap();

        let next_trial = start_trial(&database, id_of_simulation, 2, None).await;
        assert!(matches!(
            next_trial,
            Err(ErrorOfSimulationOperation::Persistence(
                ErrorOfSimulationPersistence::ConcurrentModification
            ))
        ));
    }
}
