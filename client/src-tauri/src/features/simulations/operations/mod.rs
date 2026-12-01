use std::collections::BTreeMap;

use sqlx::SqlitePool;
use thiserror::Error;

use crate::shared::domain::ids::{IdOfSimulation, IdOfVariant};

use super::{
    model::{
        AssessmentOfRandomSource, AssignmentOfAgentToPlayer, AttributesOfSimulation,
        ConfigurationOfAgent, EventOfSimulationLifecycle, ResultOfTrial, Simulation,
        SnapshotOfVariant, StatusOfTrial,
    },
    persistence::{self, ErrorOfSimulationPersistence},
};

#[derive(Debug, Clone, PartialEq)]
pub struct AssignmentRequestedByUser {
    pub player_number: u32,
    pub registered_agent_name: String,
    pub configuration: ConfigurationOfAgent,
}

#[derive(Debug, Clone, PartialEq)]
pub struct RequestToCreateSimulation {
    pub id_of_variant: IdOfVariant,
    pub name: String,
    pub notes: String,
    pub count_of_trials_requested: u32,
    pub seed: i64,
    pub max_turns_per_player: Option<u32>,
    pub rotate_starting_player: bool,
    pub assignments: Vec<AssignmentRequestedByUser>,
}

/// Facts returned by the trusted Ludii runtime, not supplied by the Frontend.
#[derive(Debug, Clone, PartialEq)]
pub struct AssessmentOfExecutionEnvironment {
    pub version_of_ludii: String,
    pub version_of_java: String,
    pub assessment_of_game_randomness: AssessmentOfRandomSource,
    pub assessments_of_agents: BTreeMap<String, AssessmentOfRandomSource>,
}

#[derive(Debug, Error)]
pub enum ErrorOfSimulationOperation {
    #[error(transparent)]
    Persistence(#[from] ErrorOfSimulationPersistence),
    #[error("The selected Agent '{0}' is not registered or is not compatible with this Variant.")]
    AgentNotCompatible(String),
    #[error("The Simulation settings are invalid: {0}")]
    InvalidConfiguration(#[from] super::model::ErrorOfSimulation),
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
            Ok(AssignmentOfAgentToPlayer {
                player_number: assignment.player_number,
                agent_slot: assignment.player_number,
                registered_agent_name: assignment.registered_agent_name,
                configuration: assignment.configuration,
                assessment_of_randomness,
            })
        })
        .collect::<Result<Vec<_>, ErrorOfSimulationOperation>>()?;

    let simulation = Simulation::build(AttributesOfSimulation {
        name: request.name,
        notes: request.notes,
        variant: SnapshotOfVariant {
            id: stored_variant.id,
            fingerprint_of_source_content: stored_variant.fingerprint_of_source_content,
            fingerprint: stored_variant.fingerprint,
            options_in_effect: stored_variant.options_in_effect,
            metadata_of_game: stored_variant.metadata_of_game,
        },
        count_of_trials_requested: request.count_of_trials_requested,
        seed: request.seed,
        max_turns_per_player: request.max_turns_per_player,
        rotate_starting_player: request.rotate_starting_player,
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

pub async fn list_simulations_of_variant(
    database: &SqlitePool,
    id_of_variant: IdOfVariant,
) -> Result<Vec<Simulation>, ErrorOfSimulationOperation> {
    Ok(persistence::list_simulations_of_variant(database, id_of_variant).await?)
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

pub async fn start_trial(
    database: &SqlitePool,
    id_of_simulation: IdOfSimulation,
    number_of_trial: u32,
) -> Result<(), ErrorOfSimulationOperation> {
    persistence::start_trial(database, id_of_simulation, number_of_trial).await?;
    Ok(())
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
    use crate::infrastructure::database::connect_database;
    use crate::shared::domain::ids::IdOfPrototype;
    use tempfile::tempdir;

    async fn database_with_variant() -> (tempfile::TempDir, SqlitePool, IdOfVariant) {
        let directory = tempdir().unwrap();
        let database = connect_database(directory.path().join("volvelle.sqlite3"))
            .await
            .unwrap();
        let id_of_project = "project-1";
        let id_of_prototype = IdOfPrototype::new_v4().to_string();
        let id_of_variant = IdOfVariant::new_v4();

        sqlx::query("INSERT INTO projects (id, name, key_of_name, notes) VALUES (?, 'Project', 'project', '')")
            .bind(id_of_project).execute(&database).await.unwrap();
        sqlx::query("INSERT INTO prototypes (id, id_of_project, name, key_of_name, notes, name_of_source_file, content) VALUES (?, ?, 'Prototype', 'prototype', '', 'game.lud', '(game \"test\")')")
            .bind(&id_of_prototype).bind(id_of_project).execute(&database).await.unwrap();
        sqlx::query("INSERT INTO catalogues_of_variants_of_prototype (id_of_prototype, json_of_inspection, count_of_candidates, count_of_successful_candidates, count_of_failed_candidates, version_of_fingerprint_algorithm) VALUES (?, '{}', 1, 1, 0, 1)")
            .bind(&id_of_prototype).execute(&database).await.unwrap();
        sqlx::query("INSERT INTO variants_of_prototype (id, id_of_prototype, name, key_of_name, notes, fingerprint, version_of_fingerprint, json_of_options_in_effect, json_of_primary_origin, json_of_metadata_of_game) VALUES (?, ?, NULL, NULL, '', 'variant-fingerprint', 1, '[]', '{\"kind\":\"defaultGame\"}', '{\"name\":\"Tic-Tac-Toe\",\"countOfPlayers\":2,\"countOfBoardSites\":9}')")
            .bind(id_of_variant.to_string()).bind(&id_of_prototype).execute(&database).await.unwrap();
        (directory, database, id_of_variant)
    }

    fn request(id_of_variant: IdOfVariant, agent_name: &str) -> RequestToCreateSimulation {
        RequestToCreateSimulation {
            id_of_variant,
            name: "Seeded matchup".to_owned(),
            notes: String::new(),
            count_of_trials_requested: 3,
            seed: 12345,
            max_turns_per_player: Some(100),
            rotate_starting_player: true,
            assignments: (1..=2)
                .map(|player_number| AssignmentRequestedByUser {
                    player_number,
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
                        vec!["The configured Agent path is not certified deterministic".to_owned()]
                    },
                },
            )]),
        }
    }

    fn completed_result() -> ResultOfTrial {
        ResultOfTrial {
            termination_reason: TerminationReasonOfTrial::GameEnded,
            winner_player_number: Some(1),
            ranking: vec![
                RankOfPlayer {
                    player_number: 1,
                    rank: 1.0,
                },
                RankOfPlayer {
                    player_number: 2,
                    rank: 2.0,
                },
            ],
            end_type: Some("Decision".to_owned()),
            count_of_setup_moves: 0,
            count_of_playout_moves: 7,
            initial_player_to_agent: vec![
                crate::features::simulations::model::PlayerToAgentMapping {
                    player_number: 1,
                    agent_slot: 1,
                },
                crate::features::simulations::model::PlayerToAgentMapping {
                    player_number: 2,
                    agent_slot: 2,
                },
            ],
            final_player_to_agent: vec![
                crate::features::simulations::model::PlayerToAgentMapping {
                    player_number: 1,
                    agent_slot: 1,
                },
                crate::features::simulations::model::PlayerToAgentMapping {
                    player_number: 2,
                    agent_slot: 2,
                },
            ],
            timings_of_agents: Vec::new(),
            turns_by_player: vec![
                crate::features::simulations::model::TurnsOfPlayer {
                    player_number: 1,
                    count_of_turns: 3,
                },
                crate::features::simulations::model::TurnsOfPlayer {
                    player_number: 2,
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
        assert_eq!(simulation.name().as_ref(), "Seeded matchup");
        assert_eq!(simulation.notes().as_ref(), "");
        assert_eq!(trials.len(), 3);
        assert!(
            trials
                .iter()
                .all(|trial| trial.status() == StatusOfTrial::Pending)
        );
    }

    #[tokio::test]
    async fn rejects_duplicate_configuration_and_seed_only_when_reproducibility_is_guaranteed() {
        let (_directory, database, id_of_variant) = database_with_variant().await;
        create_simulation(
            &database,
            request(id_of_variant, "ControlledAgent"),
            assessment(SeedabilityOfRandomSource::Guaranteed),
        )
        .await
        .unwrap();

        let mut duplicate_request = request(id_of_variant, "ControlledAgent");
        duplicate_request.name = "A differently named run".to_owned();
        duplicate_request.notes = "Annotations do not change execution identity".to_owned();
        let duplicate = create_simulation(
            &database,
            duplicate_request,
            assessment(SeedabilityOfRandomSource::Guaranteed),
        )
        .await;
        assert!(matches!(
            duplicate,
            Err(ErrorOfSimulationOperation::Persistence(
                ErrorOfSimulationPersistence::DuplicateGuaranteedConfigurationAndSeed
            ))
        ));

        let best_effort_assessment = assessment(SeedabilityOfRandomSource::NotGuaranteed);
        let best_effort_after_guaranteed = create_simulation(
            &database,
            request(id_of_variant, "ControlledAgent"),
            best_effort_assessment.clone(),
        )
        .await
        .unwrap();
        let another_best_effort = create_simulation(
            &database,
            request(id_of_variant, "ControlledAgent"),
            best_effort_assessment,
        )
        .await
        .unwrap();
        assert_ne!(best_effort_after_guaranteed.id(), another_best_effort.id());
    }

    #[tokio::test]
    async fn a_guaranteed_run_is_rejected_if_the_same_data_and_seed_were_previously_used_best_effort()
     {
        let (_directory, database, id_of_variant) = database_with_variant().await;
        create_simulation(
            &database,
            request(id_of_variant, "ControlledAgent"),
            assessment(SeedabilityOfRandomSource::NotGuaranteed),
        )
        .await
        .unwrap();

        let guaranteed_duplicate = create_simulation(
            &database,
            request(id_of_variant, "ControlledAgent"),
            assessment(SeedabilityOfRandomSource::Guaranteed),
        )
        .await;
        assert!(matches!(
            guaranteed_duplicate,
            Err(ErrorOfSimulationOperation::Persistence(
                ErrorOfSimulationPersistence::DuplicateGuaranteedConfigurationAndSeed
            ))
        ));
    }

    #[tokio::test]
    async fn guaranteed_configuration_can_be_reused_with_a_different_seed() {
        let (_directory, database, id_of_variant) = database_with_variant().await;
        create_simulation(
            &database,
            request(id_of_variant, "ControlledAgent"),
            assessment(SeedabilityOfRandomSource::Guaranteed),
        )
        .await
        .unwrap();

        let mut request_with_another_seed = request(id_of_variant, "ControlledAgent");
        request_with_another_seed.seed += 1;
        create_simulation(
            &database,
            request_with_another_seed,
            assessment(SeedabilityOfRandomSource::Guaranteed),
        )
        .await
        .unwrap();
    }

    #[tokio::test]
    async fn sequential_scheduler_starts_trials_in_requested_order() {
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

        let second_start = start_trial(&database, *simulation.id(), 2).await;
        assert!(matches!(
            second_start,
            Err(ErrorOfSimulationOperation::Persistence(
                ErrorOfSimulationPersistence::ConcurrentModification
            ))
        ));
    }

    #[tokio::test]
    async fn sequential_scheduler_rejects_overlapping_trials() {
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
        start_trial(&database, *simulation.id(), 1).await.unwrap();

        let second_start = start_trial(&database, *simulation.id(), 2).await;
        assert!(matches!(
            second_start,
            Err(ErrorOfSimulationOperation::Persistence(
                ErrorOfSimulationPersistence::ConcurrentModification
            ))
        ));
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

        start_trial(&database, *simulation.id(), 1).await.unwrap();
        finish_trial(
            &database,
            *simulation.id(),
            1,
            StatusOfTrial::Completed,
            Some(ResultOfTrial {
                termination_reason: TerminationReasonOfTrial::GameEnded,
                winner_player_number: Some(1),
                ranking: vec![
                    RankOfPlayer {
                        player_number: 1,
                        rank: 1.0,
                    },
                    RankOfPlayer {
                        player_number: 2,
                        rank: 2.0,
                    },
                ],
                end_type: Some("Decision".to_owned()),
                count_of_setup_moves: 0,
                count_of_playout_moves: 7,
                initial_player_to_agent: vec![
                    crate::features::simulations::model::PlayerToAgentMapping {
                        player_number: 1,
                        agent_slot: 1,
                    },
                    crate::features::simulations::model::PlayerToAgentMapping {
                        player_number: 2,
                        agent_slot: 2,
                    },
                ],
                final_player_to_agent: vec![
                    crate::features::simulations::model::PlayerToAgentMapping {
                        player_number: 1,
                        agent_slot: 2,
                    },
                    crate::features::simulations::model::PlayerToAgentMapping {
                        player_number: 2,
                        agent_slot: 1,
                    },
                ],
                timings_of_agents: Vec::new(),
                turns_by_player: vec![
                    crate::features::simulations::model::TurnsOfPlayer {
                        player_number: 1,
                        count_of_turns: 3,
                    },
                    crate::features::simulations::model::TurnsOfPlayer {
                        player_number: 2,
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

        start_trial(&database, *simulation.id(), 2).await.unwrap();
        finish_trial(
            &database,
            *simulation.id(),
            2,
            StatusOfTrial::Truncated,
            Some(ResultOfTrial {
                termination_reason: TerminationReasonOfTrial::MaxTurnLimitReached,
                winner_player_number: None,
                ranking: Vec::new(),
                end_type: None,
                count_of_setup_moves: 0,
                count_of_playout_moves: 100,
                initial_player_to_agent: vec![
                    crate::features::simulations::model::PlayerToAgentMapping {
                        player_number: 1,
                        agent_slot: 1,
                    },
                    crate::features::simulations::model::PlayerToAgentMapping {
                        player_number: 2,
                        agent_slot: 2,
                    },
                ],
                final_player_to_agent: vec![
                    crate::features::simulations::model::PlayerToAgentMapping {
                        player_number: 1,
                        agent_slot: 1,
                    },
                    crate::features::simulations::model::PlayerToAgentMapping {
                        player_number: 2,
                        agent_slot: 2,
                    },
                ],
                timings_of_agents: Vec::new(),
                turns_by_player: vec![
                    crate::features::simulations::model::TurnsOfPlayer {
                        player_number: 1,
                        count_of_turns: 100,
                    },
                    crate::features::simulations::model::TurnsOfPlayer {
                        player_number: 2,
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
    async fn stop_finishes_the_active_trial_and_preserves_completed_trials() {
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

        start_trial(&database, id_of_simulation, 1).await.unwrap();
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
        start_trial(&database, id_of_simulation, 2).await.unwrap();

        transition_simulation(
            &database,
            id_of_simulation,
            EventOfSimulationLifecycle::RequestStop,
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
        let stopped = transition_simulation(
            &database,
            id_of_simulation,
            EventOfSimulationLifecycle::FinishStop,
            None,
        )
        .await
        .unwrap();

        let trials = list_trials_of_simulation(&database, id_of_simulation)
            .await
            .unwrap();
        assert_eq!(
            stopped.status(),
            super::super::model::StatusOfSimulation::Stopped
        );
        assert_eq!(trials[0].status(), StatusOfTrial::Completed);
        assert_eq!(trials[1].status(), StatusOfTrial::Completed);
        assert_eq!(trials[2].status(), StatusOfTrial::Skipped);
    }

    #[tokio::test]
    async fn forceful_cancel_preserves_completed_trials_and_records_active_trial_without_result() {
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

        start_trial(&database, id_of_simulation, 1).await.unwrap();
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
        start_trial(&database, id_of_simulation, 2).await.unwrap();
        transition_simulation(
            &database,
            id_of_simulation,
            EventOfSimulationLifecycle::RequestCancel,
            None,
        )
        .await
        .unwrap();
        finish_trial(
            &database,
            id_of_simulation,
            2,
            StatusOfTrial::Cancelled,
            None,
            None,
        )
        .await
        .unwrap();
        let cancelled = transition_simulation(
            &database,
            id_of_simulation,
            EventOfSimulationLifecycle::FinishCancel,
            None,
        )
        .await
        .unwrap();

        let trials = list_trials_of_simulation(&database, id_of_simulation)
            .await
            .unwrap();
        assert_eq!(
            cancelled.status(),
            super::super::model::StatusOfSimulation::Cancelled
        );
        assert_eq!(trials[0].status(), StatusOfTrial::Completed);
        assert_eq!(trials[1].status(), StatusOfTrial::Cancelled);
        assert!(trials[1].result().is_none());
        assert_eq!(trials[2].status(), StatusOfTrial::Skipped);
    }

    #[tokio::test]
    async fn sequential_scheduler_does_not_continue_after_a_failed_trial() {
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
        start_trial(&database, id_of_simulation, 1).await.unwrap();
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

        let next_trial = start_trial(&database, id_of_simulation, 2).await;
        assert!(matches!(
            next_trial,
            Err(ErrorOfSimulationOperation::Persistence(
                ErrorOfSimulationPersistence::ConcurrentModification
            ))
        ));
    }
}
