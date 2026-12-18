use super::*;
use crate::features::simulations::model::{
    EventOfSimulationLifecycle, ResultOfTrial, SeedabilityOfRandomSource, StatusOfTrial,
};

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

mod persistence_tests {
    use super::*;
    use crate::features::simulations::model::{
        RankOfPlayer, SeedabilityOfRandomSource, TerminationReasonOfTrial,
    };
    use crate::features::simulations::test_support::{DatabaseFixture, database_with_variant};

    async fn create_simulation_for_test(
        databases: &DatabaseFixture,
        request: RequestToCreateSimulation,
        assessment: AssessmentOfExecutionEnvironment,
    ) -> Result<crate::features::simulations::model::Simulation, ErrorOfSimulationOperation> {
        create_simulation_in_workspace(
            &databases.workspace_database,
            &databases.execution_database,
            request,
            assessment,
        )
        .await
    }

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

    async fn finish_trial_for_test(
        database: &sqlx::SqlitePool,
        id_of_simulation: crate::shared::domain::ids::IdOfSimulation,
        id_of_attempt: crate::shared::domain::ids::IdOfTrialAttempt,
        number_of_trial: u32,
        status: StatusOfTrial,
        result: Option<ResultOfTrial>,
        message_of_failure: Option<String>,
    ) -> Result<(), ErrorOfSimulationOperation> {
        super::finish_trial(
            database,
            id_of_simulation,
            id_of_attempt,
            number_of_trial,
            status,
            result,
            message_of_failure,
        )
        .await
    }

    async fn attempt_id_for_trial(
        database: &sqlx::SqlitePool,
        id_of_simulation: crate::shared::domain::ids::IdOfSimulation,
        number_of_trial: u32,
    ) -> Option<String> {
        sqlx::query_scalar::<_, String>(
            "SELECT attempt.id FROM trial_attempts AS attempt \
             INNER JOIN trials_of_simulation AS trial ON trial.id = attempt.id_of_trial \
             WHERE trial.id_of_simulation = ? AND trial.number_of_trial = ? ORDER BY attempt.attempt_number DESC LIMIT 1",
        )
        .bind(id_of_simulation.to_string())
        .bind(i64::from(number_of_trial))
        .fetch_optional(database)
        .await
        .unwrap()
    }

    async fn runtime_instance_id_for_trial(
        database: &sqlx::SqlitePool,
        id_of_simulation: crate::shared::domain::ids::IdOfSimulation,
        number_of_trial: u32,
    ) -> Option<String> {
        sqlx::query_scalar::<_, String>(
            "SELECT attempt.runtime_instance_id FROM trial_attempts AS attempt \
             INNER JOIN trials_of_simulation AS trial ON trial.id = attempt.id_of_trial \
             WHERE trial.id_of_simulation = ? AND trial.number_of_trial = ? ORDER BY attempt.attempt_number DESC LIMIT 1",
        )
        .bind(id_of_simulation.to_string())
        .bind(i64::from(number_of_trial))
        .fetch_optional(database)
        .await
        .unwrap()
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
            serialized_moves: vec!["move-1".to_owned()],
        }
    }

    #[tokio::test]
    async fn creates_configuration_and_all_pending_trials_in_one_transaction() {
        let (_directory, database, id_of_variant) = database_with_variant().await;
        let simulation = create_simulation_for_test(
            &database,
            request(id_of_variant, "ControlledAgent"),
            assessment(SeedabilityOfRandomSource::Guaranteed),
        )
        .await
        .unwrap();
        let trials = list_trials_of_simulation(&database.execution_database, *simulation.id())
            .await
            .unwrap();

        assert_eq!(
            simulation.status(),
            crate::features::simulations::model::StatusOfSimulation::Queued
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
            DefaultsOfAgent {
                max_seconds_per_move: Some(3.5),
                max_iterations_per_move: Some(7_500),
                max_search_depth_per_move: Some(42),
                leniency: Some(0.25),
            },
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
    async fn creates_the_execution_snapshot_in_a_separate_database() {
        let (_directory, databases, id_of_variant) = database_with_variant().await;

        let simulation = create_simulation_in_workspace(
            &databases.workspace_database,
            &databases.execution_database,
            request(id_of_variant, "ControlledAgent"),
            assessment(SeedabilityOfRandomSource::Guaranteed),
        )
        .await
        .unwrap();
        let trial_page =
            get_trial_summaries(&databases.execution_database, *simulation.id(), 50, 0)
                .await
                .unwrap();

        assert_eq!(trial_page.items.len(), 3);
        assert_eq!(trial_page.next_offset, None);
        let simulation_count_in_execution_database =
            sqlx::query_scalar::<_, i64>("SELECT COUNT(*) FROM simulations")
                .fetch_one(&databases.execution_database)
                .await
                .unwrap();
        assert_eq!(
            simulation_count_in_execution_database, 1,
            "the Simulation snapshot must be written to the execution database",
        );

        let simulation_table_count_in_workspace_database = sqlx::query_scalar::<_, i64>(
            "SELECT COUNT(*) FROM sqlite_master WHERE type = 'table' AND name = 'simulations'",
        )
        .fetch_one(&databases.workspace_database)
        .await
        .unwrap();
        assert_eq!(
            simulation_table_count_in_workspace_database, 0,
            "the workspace database must not own Simulation tables",
        );

        sqlx::query("DELETE FROM variants_of_prototype WHERE id = ?")
            .bind(id_of_variant.to_string())
            .execute(&databases.workspace_database)
            .await
            .unwrap();
        let reloaded = get_simulation(&databases.execution_database, *simulation.id())
            .await
            .unwrap();
        assert_eq!(
            reloaded.configuration().variant.content_of_source,
            "(game \"test\")",
            "execution must remain self-contained after the workspace Variant is deleted",
        );
    }

    #[tokio::test]
    async fn explicit_agent_overrides_remain_distinct_from_captured_defaults_after_reload() {
        let (_directory, database, id_of_variant) = database_with_variant().await;
        let mut request = request(id_of_variant, "ControlledAgent");
        request.assignments[0].configuration.max_seconds_per_move = Some(1.25);

        let created = create_simulation_for_test(
            &database,
            request,
            assessment(SeedabilityOfRandomSource::Guaranteed),
        )
        .await
        .unwrap();
        let reloaded = get_simulation(&database.execution_database, *created.id())
            .await
            .unwrap();
        let assignment = &reloaded.configuration().assignments[0];

        assert_eq!(assignment.configuration.max_seconds_per_move, Some(1.25));
        assert_eq!(assignment.defaults_of_agent.max_seconds_per_move, Some(3.5),);
    }

    #[tokio::test]
    async fn configuration_fingerprint_includes_the_captured_agent_defaults() {
        let (_directory, database, id_of_variant) = database_with_variant().await;
        let first = create_simulation_for_test(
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
        let second = create_simulation_for_test(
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
    async fn identical_configurations_create_independent_simulations_with_unique_trial_seeds() {
        let (_directory, database, id_of_variant) = database_with_variant().await;
        let first = create_simulation_for_test(
            &database,
            request(id_of_variant, "ControlledAgent"),
            assessment(SeedabilityOfRandomSource::NotGuaranteed),
        )
        .await
        .unwrap();
        let second = create_simulation_for_test(
            &database,
            request(id_of_variant, "ControlledAgent"),
            assessment(SeedabilityOfRandomSource::NotGuaranteed),
        )
        .await
        .unwrap();

        assert_ne!(first.id(), second.id());
        let first_trials = list_trials_of_simulation(&database.execution_database, *first.id())
            .await
            .unwrap();
        let second_trials = list_trials_of_simulation(&database.execution_database, *second.id())
            .await
            .unwrap();
        assert_eq!(first_trials.len(), 3);
        assert_eq!(second_trials.len(), 3);
        for trials in [&first_trials, &second_trials] {
            let seeds = trials
                .iter()
                .map(|trial| trial.seed_of_game())
                .collect::<Vec<_>>();
            assert_eq!(
                seeds.iter().collect::<std::collections::HashSet<_>>().len(),
                3
            );
        }
        assert_eq!(
            first.fingerprint_of_configuration(),
            second.fingerprint_of_configuration(),
            "configuration fingerprints remain useful for comparison but do not deduplicate runs",
        );
    }

    #[tokio::test]
    async fn scheduler_allows_one_active_simulation_and_releases_the_fifo_successor() {
        let (_directory, database, id_of_variant) = database_with_variant().await;
        let first = create_simulation_for_test(
            &database,
            request(id_of_variant, "ControlledAgent"),
            assessment(SeedabilityOfRandomSource::NotGuaranteed),
        )
        .await
        .unwrap();
        let second = create_simulation_for_test(
            &database,
            request(id_of_variant, "ControlledAgent"),
            assessment(SeedabilityOfRandomSource::NotGuaranteed),
        )
        .await
        .unwrap();

        assert_eq!(
            activate_next_queued_simulation(&database.execution_database)
                .await
                .unwrap(),
            Some(*first.id())
        );
        assert_eq!(
            activate_next_queued_simulation(&database.execution_database)
                .await
                .unwrap(),
            None,
            "the single-active Simulation constraint prevents a second activation",
        );
        let queue_status = get_simulation_queue_status(&database.execution_database)
            .await
            .unwrap();
        assert_eq!(queue_status.id_of_active_simulation, Some(*first.id()));
        assert_eq!(queue_status.count_of_queued_simulations, 1);

        transition_simulation(
            &database.execution_database,
            *first.id(),
            EventOfSimulationLifecycle::Fail,
            Some("fixture failure".to_owned()),
        )
        .await
        .unwrap();
        assert_eq!(
            activate_next_queued_simulation(&database.execution_database)
                .await
                .unwrap(),
            Some(*second.id())
        );
        let second_after_activation = get_simulation(&database.execution_database, *second.id())
            .await
            .unwrap();
        assert_eq!(
            second_after_activation.status(),
            crate::features::simulations::model::StatusOfSimulation::Running
        );
    }

    #[tokio::test]
    async fn pending_trials_are_claimed_once_in_order_until_exhausted() {
        let (_directory, database, id_of_variant) = database_with_variant().await;
        let simulation = create_simulation_for_test(
            &database,
            request(id_of_variant, "ControlledAgent"),
            assessment(SeedabilityOfRandomSource::NotGuaranteed),
        )
        .await
        .unwrap();
        transition_simulation(
            &database.execution_database,
            *simulation.id(),
            EventOfSimulationLifecycle::Start,
            None,
        )
        .await
        .unwrap();

        claim_trial_for_test(
            &database.execution_database,
            *simulation.id(),
            1,
            "runtime-1",
        )
        .await
        .unwrap();
        claim_trial_for_test(
            &database.execution_database,
            *simulation.id(),
            2,
            "runtime-2",
        )
        .await
        .unwrap();

        let trials = list_trials_of_simulation(&database.execution_database, *simulation.id())
            .await
            .unwrap();
        assert_eq!(trials.len(), 3);

        let trial_1 = trials.iter().find(|trial| trial.number() == 1).unwrap();
        assert_eq!(trial_1.status(), StatusOfTrial::Running);
        assert_eq!(
            runtime_instance_id_for_trial(&database.execution_database, *simulation.id(), 1)
                .await
                .as_deref(),
            Some("runtime-1"),
        );

        let trial_2 = trials.iter().find(|trial| trial.number() == 2).unwrap();
        assert_eq!(trial_2.status(), StatusOfTrial::Running);
        assert_eq!(
            runtime_instance_id_for_trial(&database.execution_database, *simulation.id(), 2)
                .await
                .as_deref(),
            Some("runtime-2"),
        );

        // The third claim receives the only remaining trial; a fourth claim is exhausted.
        let third_attempt = claim_trial_for_test(
            &database.execution_database,
            *simulation.id(),
            3,
            "runtime-3",
        )
        .await
        .unwrap();
        let exhausted_claim =
            claim_next_pending_trial(&database.execution_database, *simulation.id(), "runtime-4")
                .await;
        assert!(matches!(exhausted_claim, Ok(None)));

        let trials_after_all_claims =
            list_trials_of_simulation(&database.execution_database, *simulation.id())
                .await
                .unwrap();
        let third_trial = trials_after_all_claims
            .iter()
            .find(|trial| trial.number() == 3)
            .unwrap();
        assert_eq!(third_trial.status(), StatusOfTrial::Running);
        assert_eq!(
            runtime_instance_id_for_trial(&database.execution_database, *simulation.id(), 3)
                .await
                .as_deref(),
            Some("runtime-3"),
        );
        let persisted_third_attempt =
            attempt_id_for_trial(&database.execution_database, *simulation.id(), 3).await;
        assert_eq!(persisted_third_attempt, Some(third_attempt.to_string()));

        // Later claims never alter the physical attribution of earlier Attempts.
        let trial_1_after_later_claims = trials_after_all_claims
            .iter()
            .find(|trial| trial.number() == 1)
            .unwrap();
        assert_eq!(trial_1_after_later_claims.status(), StatusOfTrial::Running);
        assert_eq!(
            runtime_instance_id_for_trial(&database.execution_database, *simulation.id(), 1)
                .await
                .as_deref(),
            Some("runtime-1"),
        );
    }

    #[tokio::test]
    async fn finishing_a_trial_requires_the_exact_attempt_created_by_its_claim() {
        let (_directory, database, id_of_variant) = database_with_variant().await;
        let simulation = create_simulation_for_test(
            &database,
            request(id_of_variant, "ControlledAgent"),
            assessment(SeedabilityOfRandomSource::Guaranteed),
        )
        .await
        .unwrap();
        let id_of_simulation = *simulation.id();
        transition_simulation(
            &database.execution_database,
            id_of_simulation,
            EventOfSimulationLifecycle::Start,
            None,
        )
        .await
        .unwrap();

        let first_attempt = claim_trial_for_test(
            &database.execution_database,
            id_of_simulation,
            1,
            "runtime-1",
        )
        .await
        .unwrap();
        let second_attempt = claim_trial_for_test(
            &database.execution_database,
            id_of_simulation,
            2,
            "runtime-2",
        )
        .await
        .unwrap();

        let result = finish_trial(
            &database.execution_database,
            id_of_simulation,
            second_attempt,
            1,
            StatusOfTrial::Completed,
            Some(completed_result()),
            None,
        )
        .await;
        assert!(matches!(
            result,
            Err(ErrorOfSimulationOperation::Persistence(
                ErrorOfSimulationPersistence::ConcurrentModification
            ))
        ));

        let trials = list_trials_of_simulation(&database.execution_database, id_of_simulation)
            .await
            .unwrap();
        assert_eq!(trials[0].status(), StatusOfTrial::Running);
        assert_eq!(trials[1].status(), StatusOfTrial::Running);
        let running_attempts = sqlx::query_scalar::<_, i64>(
            "SELECT COUNT(*) FROM trial_attempts WHERE status = 'running'",
        )
        .fetch_one(&database.execution_database)
        .await
        .unwrap();
        assert_eq!(running_attempts, 2);

        finish_trial(
            &database.execution_database,
            id_of_simulation,
            first_attempt,
            1,
            StatusOfTrial::Completed,
            Some(completed_result()),
            None,
        )
        .await
        .unwrap();
    }

    #[tokio::test]
    async fn atomically_claims_pending_trials_in_number_order_until_exhausted() {
        let (_directory, database, id_of_variant) = database_with_variant().await;
        let simulation = create_simulation_for_test(
            &database,
            request(id_of_variant, "ControlledAgent"),
            assessment(SeedabilityOfRandomSource::NotGuaranteed),
        )
        .await
        .unwrap();
        transition_simulation(
            &database.execution_database,
            *simulation.id(),
            EventOfSimulationLifecycle::Start,
            None,
        )
        .await
        .unwrap();
        assert!(
            has_pending_trial(&database.execution_database, *simulation.id())
                .await
                .unwrap()
        );

        let (first, second) = tokio::join!(
            claim_next_pending_trial(
                &database.execution_database,
                *simulation.id(),
                "runtime-generation-1"
            ),
            claim_next_pending_trial(
                &database.execution_database,
                *simulation.id(),
                "runtime-generation-1"
            ),
        );
        let first = first.unwrap().unwrap();
        let second = second.unwrap().unwrap();
        let third = claim_next_pending_trial(
            &database.execution_database,
            *simulation.id(),
            "runtime-generation-1",
        )
        .await
        .unwrap()
        .unwrap();
        let exhausted =
            claim_next_pending_trial(&database.execution_database, *simulation.id(), "runtime-4")
                .await
                .unwrap();

        let numbers_of_first_claims = [first.trial.number(), second.trial.number()]
            .into_iter()
            .collect::<std::collections::BTreeSet<_>>();
        assert_eq!(
            numbers_of_first_claims,
            std::collections::BTreeSet::from([1_u32, 2_u32])
        );
        assert_eq!(third.trial.number(), 3);
        let runtime_instance_id_of_first_trial = runtime_instance_id_for_trial(
            &database.execution_database,
            *simulation.id(),
            first.trial.number(),
        )
        .await;
        let runtime_instance_id_of_second_trial = runtime_instance_id_for_trial(
            &database.execution_database,
            *simulation.id(),
            second.trial.number(),
        )
        .await;
        let runtime_instance_id_of_third_trial = runtime_instance_id_for_trial(
            &database.execution_database,
            *simulation.id(),
            third.trial.number(),
        )
        .await;
        assert_eq!(
            runtime_instance_id_of_first_trial,
            Some("runtime-generation-1".to_owned())
        );
        assert_eq!(
            runtime_instance_id_of_second_trial,
            runtime_instance_id_of_first_trial
        );
        assert_eq!(
            runtime_instance_id_of_third_trial,
            Some("runtime-generation-1".to_owned())
        );
        assert!(exhausted.is_none());
        assert!(
            !has_pending_trial(&database.execution_database, *simulation.id())
                .await
                .unwrap()
        );
        let trials = list_trials_of_simulation(&database.execution_database, *simulation.id())
            .await
            .unwrap();
        assert!(
            trials
                .iter()
                .all(|trial| trial.status() == StatusOfTrial::Running)
        );
        let distinct_runtimes = sqlx::query_scalar::<_, i64>(
            "SELECT COUNT(DISTINCT runtime_instance_id) FROM trial_attempts \
             WHERE id_of_trial IN (SELECT id FROM trials_of_simulation WHERE id_of_simulation = ?)",
        )
        .bind(simulation.id().to_string())
        .fetch_one(&database.execution_database)
        .await
        .unwrap();
        assert_eq!(
            distinct_runtimes, 1,
            "all running trials belong to one runtime generation"
        );
    }

    #[tokio::test]
    async fn persists_completed_and_truncated_trials_as_different_outcomes() {
        let (_directory, database, id_of_variant) = database_with_variant().await;
        let simulation = create_simulation_for_test(
            &database,
            request(id_of_variant, "ControlledAgent"),
            assessment(SeedabilityOfRandomSource::NotGuaranteed),
        )
        .await
        .unwrap();
        transition_simulation(
            &database.execution_database,
            *simulation.id(),
            EventOfSimulationLifecycle::Start,
            None,
        )
        .await
        .unwrap();

        let id_of_attempt = claim_trial_for_test(
            &database.execution_database,
            *simulation.id(),
            1,
            "test-worker",
        )
        .await
        .unwrap();
        finish_trial_for_test(
            &database.execution_database,
            *simulation.id(),
            id_of_attempt,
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
                serialized_moves: vec!["move-1".to_owned()],
            }),
            None,
        )
        .await
        .unwrap();

        let id_of_attempt = claim_trial_for_test(
            &database.execution_database,
            *simulation.id(),
            2,
            "test-worker",
        )
        .await
        .unwrap();
        finish_trial_for_test(
            &database.execution_database,
            *simulation.id(),
            id_of_attempt,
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
                serialized_moves: Vec::new(),
            }),
            None,
        )
        .await
        .unwrap();

        let trials = list_trials_of_simulation(&database.execution_database, *simulation.id())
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
        let simulation = create_simulation_for_test(
            &database,
            request(id_of_variant, "ControlledAgent"),
            assessment(SeedabilityOfRandomSource::NotGuaranteed),
        )
        .await
        .unwrap();
        let id_of_simulation = *simulation.id();
        transition_simulation(
            &database.execution_database,
            id_of_simulation,
            EventOfSimulationLifecycle::Start,
            None,
        )
        .await
        .unwrap();

        let id_of_attempt = claim_trial_for_test(
            &database.execution_database,
            id_of_simulation,
            1,
            "test-worker",
        )
        .await
        .unwrap();
        finish_trial_for_test(
            &database.execution_database,
            id_of_simulation,
            id_of_attempt,
            1,
            StatusOfTrial::Completed,
            Some(completed_result()),
            None,
        )
        .await
        .unwrap();
        let id_of_attempt = claim_trial_for_test(
            &database.execution_database,
            id_of_simulation,
            2,
            "test-worker",
        )
        .await
        .unwrap();
        transition_simulation(
            &database.execution_database,
            id_of_simulation,
            EventOfSimulationLifecycle::RequestPause,
            None,
        )
        .await
        .unwrap();
        finish_trial_for_test(
            &database.execution_database,
            id_of_simulation,
            id_of_attempt,
            2,
            StatusOfTrial::Completed,
            Some(completed_result()),
            None,
        )
        .await
        .unwrap();
        let paused = transition_simulation(
            &database.execution_database,
            id_of_simulation,
            EventOfSimulationLifecycle::AcknowledgePause,
            None,
        )
        .await
        .unwrap();

        assert_eq!(
            paused.status(),
            crate::features::simulations::model::StatusOfSimulation::Paused
        );
        let trials = list_trials_of_simulation(&database.execution_database, id_of_simulation)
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
            &database.execution_database,
            id_of_simulation,
            EventOfSimulationLifecycle::Cancel,
            None,
        )
        .await
        .unwrap();
        assert_eq!(
            cancelled.status(),
            crate::features::simulations::model::StatusOfSimulation::Cancelled
        );
        let trials = list_trials_of_simulation(&database.execution_database, id_of_simulation)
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
        let simulation = create_simulation_for_test(
            &database,
            request(id_of_variant, "ControlledAgent"),
            assessment(SeedabilityOfRandomSource::NotGuaranteed),
        )
        .await
        .unwrap();
        let id_of_simulation = *simulation.id();

        assert!(
            transition_simulation(
                &database.execution_database,
                id_of_simulation,
                EventOfSimulationLifecycle::Cancel,
                None,
            )
            .await
            .is_err()
        );

        transition_simulation(
            &database.execution_database,
            id_of_simulation,
            EventOfSimulationLifecycle::Start,
            None,
        )
        .await
        .unwrap();
        assert!(
            transition_simulation(
                &database.execution_database,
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
        let simulation = create_simulation_for_test(
            &database,
            request(id_of_variant, "ControlledAgent"),
            assessment(SeedabilityOfRandomSource::NotGuaranteed),
        )
        .await
        .unwrap();
        let id_of_simulation = *simulation.id();
        transition_simulation(
            &database.execution_database,
            id_of_simulation,
            EventOfSimulationLifecycle::Start,
            None,
        )
        .await
        .unwrap();

        let id_of_attempt = claim_trial_for_test(
            &database.execution_database,
            id_of_simulation,
            1,
            "test-worker",
        )
        .await
        .unwrap();
        finish_trial_for_test(
            &database.execution_database,
            id_of_simulation,
            id_of_attempt,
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
        let id_of_attempt = claim_trial_for_test(
            &database.execution_database,
            id_of_simulation,
            2,
            "test-worker",
        )
        .await
        .unwrap();
        finish_trial_for_test(
            &database.execution_database,
            id_of_simulation,
            id_of_attempt,
            2,
            StatusOfTrial::Truncated,
            Some(truncated_result),
            None,
        )
        .await
        .unwrap();

        let summary = get_simulation_summary(&database.execution_database, id_of_simulation)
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
        let first = create_simulation_for_test(
            &database,
            request(id_of_variant, "ControlledAgent"),
            assessment(SeedabilityOfRandomSource::NotGuaranteed),
        )
        .await
        .unwrap();
        let second = create_simulation_for_test(
            &database,
            request(id_of_variant, "ControlledAgent"),
            assessment(SeedabilityOfRandomSource::NotGuaranteed),
        )
        .await
        .unwrap();

        let queue = list_queued_simulations_in_workspace(
            &database.execution_database,
            &database.workspace_database,
        )
        .await
        .unwrap();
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
        .fetch_one(&database.workspace_database)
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
        let simulation = create_simulation_for_test(
            &database,
            request(id_of_variant, "ControlledAgent"),
            assessment(SeedabilityOfRandomSource::NotGuaranteed),
        )
        .await
        .unwrap();

        let details = get_simulation_details_in_workspace(
            &database.execution_database,
            &database.workspace_database,
            *simulation.id(),
        )
        .await
        .unwrap();
        let (id_of_project, id_of_prototype) = sqlx::query_as::<_, (String, String)>(
            "SELECT prototypes.id_of_project, prototypes.id \
             FROM variants_of_prototype AS variants \
             INNER JOIN prototypes ON prototypes.id = variants.id_of_prototype \
             WHERE variants.id = ?",
        )
        .bind(id_of_variant.to_string())
        .fetch_one(&database.workspace_database)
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
        let simulation = create_simulation_for_test(
            &database,
            request(id_of_variant, "ControlledAgent"),
            assessment(SeedabilityOfRandomSource::NotGuaranteed),
        )
        .await
        .unwrap();
        let id_of_simulation = *simulation.id();
        transition_simulation(
            &database.execution_database,
            id_of_simulation,
            EventOfSimulationLifecycle::Start,
            None,
        )
        .await
        .unwrap();
        let id_of_attempt = claim_trial_for_test(
            &database.execution_database,
            id_of_simulation,
            1,
            "test-worker",
        )
        .await
        .unwrap();
        finish_trial_for_test(
            &database.execution_database,
            id_of_simulation,
            id_of_attempt,
            1,
            StatusOfTrial::Failed,
            None,
            Some("fixture failure".to_owned()),
        )
        .await
        .unwrap();
        transition_simulation(
            &database.execution_database,
            id_of_simulation,
            EventOfSimulationLifecycle::Fail,
            Some("A trial failed.".to_owned()),
        )
        .await
        .unwrap();

        let next_trial = claim_trial_for_test(
            &database.execution_database,
            id_of_simulation,
            2,
            "test-worker",
        )
        .await;
        assert!(matches!(
            next_trial,
            Err(ErrorOfSimulationOperation::Persistence(
                ErrorOfSimulationPersistence::ConcurrentModification
            ))
        ));
    }
}
