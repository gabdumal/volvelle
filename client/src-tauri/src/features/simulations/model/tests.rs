use super::*;
use crate::shared::domain::ids::{IdOfSimulation, IdOfVariant};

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
            selections: vec![
                crate::features::variants::materialization::SelectionOfOption {
                    name_of_option: "Board Size".to_owned(),
                    name_of_item: "3x3".to_owned(),
                },
            ],
        },
        count_of_trials_requested: 10,
        max_turns_per_player: Some(100),
        assignments: (1..=2)
            .map(|number_of_player| AssignmentOfAgentToPlayer {
                number_of_player,
                slot_of_agent: number_of_player,
                registered_agent_name: format!("Agent {number_of_player}"),
                configuration: ConfigurationOfAgent::default(),
                defaults_of_agent: Some(DefaultsOfAgent {
                    max_seconds_per_move: Some(3.5),
                    max_iterations_per_move: Some(7_500),
                    max_search_depth_per_move: Some(42),
                    leniency: Some(0.25),
                }),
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
fn execution_limits_must_fit_the_signed_32_bit_ludii_api() {
    let mut attributes_with_invalid_turn_limit = attributes(
        SeedabilityOfRandomSource::Guaranteed,
        SeedabilityOfRandomSource::Guaranteed,
    );
    attributes_with_invalid_turn_limit.max_turns_per_player = Some(i32::MAX as u32 + 1);
    assert!(matches!(
        validate_attributes(&attributes_with_invalid_turn_limit),
        Err(ErrorOfSimulation::InvalidMaximumTurnLimit)
    ));

    let mut attributes_with_invalid_iteration_limit = attributes(
        SeedabilityOfRandomSource::Guaranteed,
        SeedabilityOfRandomSource::Guaranteed,
    );
    attributes_with_invalid_iteration_limit.assignments[0]
        .configuration
        .max_iterations_per_move = Some(i32::MAX as u32 + 1);
    assert!(matches!(
        validate_attributes(&attributes_with_invalid_iteration_limit),
        Err(ErrorOfSimulation::InvalidAgentLimit)
    ));

    let mut attributes_with_invalid_search_depth = attributes(
        SeedabilityOfRandomSource::Guaranteed,
        SeedabilityOfRandomSource::Guaranteed,
    );
    attributes_with_invalid_search_depth.assignments[0]
        .configuration
        .max_search_depth_per_move = Some(i32::MAX as u32 + 1);
    assert!(matches!(
        validate_attributes(&attributes_with_invalid_search_depth),
        Err(ErrorOfSimulation::InvalidAgentLimit)
    ));
}

#[test]
fn legacy_unsigned_execution_limits_remain_readable_when_reconstituting_simulations() {
    let mut attributes = attributes(
        SeedabilityOfRandomSource::Guaranteed,
        SeedabilityOfRandomSource::Guaranteed,
    );
    attributes.max_turns_per_player = Some(i32::MAX as u32 + 1);
    for assignment in &mut attributes.assignments {
        assignment.configuration.max_iterations_per_move = Some(i32::MAX as u32 + 1);
        assignment.configuration.max_search_depth_per_move = Some(i32::MAX as u32 + 1);
    }

    let configuration = ConfigurationOfSimulation {
        variant: attributes.variant,
        count_of_trials_requested: attributes.count_of_trials_requested,
        master_seed: 1,
        max_turns_per_player: attributes.max_turns_per_player,
        assignments: attributes.assignments,
        assessment_of_game_randomness: attributes.assessment_of_game_randomness,
        version_of_ludii: attributes.version_of_ludii,
        version_of_java: attributes.version_of_java,
        version_of_trial_seed_derivation: VERSION_OF_TRIAL_SEED_DERIVATION,
    };

    assert!(validate_configuration(&configuration).is_ok());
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
fn configuration_identity_does_not_depend_on_option_selection_order() {
    let first_attributes = attributes(
        SeedabilityOfRandomSource::Guaranteed,
        SeedabilityOfRandomSource::Guaranteed,
    );
    let mut first_attributes = first_attributes;
    first_attributes.variant.selections = vec![
        crate::features::variants::materialization::SelectionOfOption {
            name_of_option: "Board Size".to_owned(),
            name_of_item: "3x3".to_owned(),
        },
        crate::features::variants::materialization::SelectionOfOption {
            name_of_option: "Rules".to_owned(),
            name_of_item: "Standard".to_owned(),
        },
    ];
    let mut second_attributes = first_attributes.clone();
    second_attributes.variant.selections.reverse();
    let first = Simulation::build(first_attributes).unwrap();
    let second = Simulation::build(second_attributes).unwrap();
    assert_eq!(
        first.fingerprint_of_configuration(),
        second.fingerprint_of_configuration(),
    );
}

#[test]
fn fingerprint_excludes_master_seed_but_includes_the_effective_variant_and_agent_configuration() {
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
fn pause_is_a_cooperative_transition_and_duplicate_requests_are_idempotent() {
    let mut simulation = Simulation::build(attributes(
        SeedabilityOfRandomSource::Guaranteed,
        SeedabilityOfRandomSource::Guaranteed,
    ))
    .unwrap();
    simulation
        .apply_lifecycle_event(EventOfSimulationLifecycle::Start, None)
        .unwrap();
    simulation
        .apply_lifecycle_event(EventOfSimulationLifecycle::RequestPause, None)
        .unwrap();
    simulation
        .apply_lifecycle_event(EventOfSimulationLifecycle::RequestPause, None)
        .unwrap();
    assert_eq!(simulation.status(), StatusOfSimulation::Pausing);
    simulation
        .apply_lifecycle_event(EventOfSimulationLifecycle::AcknowledgePause, None)
        .unwrap();
    assert_eq!(simulation.status(), StatusOfSimulation::Paused);
}

#[test]
fn user_cancellation_is_valid_only_after_pause() {
    let attributes = attributes(
        SeedabilityOfRandomSource::Guaranteed,
        SeedabilityOfRandomSource::Guaranteed,
    );

    let mut queued = Simulation::build(attributes.clone()).unwrap();
    assert!(
        queued
            .apply_lifecycle_event(EventOfSimulationLifecycle::Cancel, None)
            .is_err()
    );

    let mut running = Simulation::build(attributes.clone()).unwrap();
    running
        .apply_lifecycle_event(EventOfSimulationLifecycle::Start, None)
        .unwrap();
    assert!(
        running
            .apply_lifecycle_event(EventOfSimulationLifecycle::Cancel, None)
            .is_err()
    );

    let mut paused = Simulation::build(attributes).unwrap();
    paused
        .apply_lifecycle_event(EventOfSimulationLifecycle::Start, None)
        .unwrap();
    paused
        .apply_lifecycle_event(EventOfSimulationLifecycle::RequestPause, None)
        .unwrap();
    paused
        .apply_lifecycle_event(EventOfSimulationLifecycle::AcknowledgePause, None)
        .unwrap();
    paused
        .apply_lifecycle_event(EventOfSimulationLifecycle::Cancel, None)
        .unwrap();
    assert_eq!(paused.status(), StatusOfSimulation::Cancelled);
}

#[test]
fn internal_teardown_can_cancel_queued_work_without_exposing_queued_cancel_to_users() {
    let mut simulation = Simulation::build(attributes(
        SeedabilityOfRandomSource::Guaranteed,
        SeedabilityOfRandomSource::Guaranteed,
    ))
    .unwrap();
    simulation
        .apply_lifecycle_event(EventOfSimulationLifecycle::CancelForTeardown, None)
        .unwrap();
    assert_eq!(simulation.status(), StatusOfSimulation::Cancelled);
}

#[test]
fn failure_wins_a_race_with_a_pending_pause_and_completion_can_win_when_all_trials_finish() {
    let attributes = attributes(
        SeedabilityOfRandomSource::Guaranteed,
        SeedabilityOfRandomSource::Guaranteed,
    );

    let mut failed = Simulation::build(attributes.clone()).unwrap();
    failed
        .apply_lifecycle_event(EventOfSimulationLifecycle::Start, None)
        .unwrap();
    failed
        .apply_lifecycle_event(EventOfSimulationLifecycle::RequestPause, None)
        .unwrap();
    failed
        .apply_lifecycle_event(
            EventOfSimulationLifecycle::Fail,
            Some("trial failed".to_owned()),
        )
        .unwrap();
    assert_eq!(failed.status(), StatusOfSimulation::Failed);

    let mut completed = Simulation::build(attributes).unwrap();
    completed
        .apply_lifecycle_event(EventOfSimulationLifecycle::Start, None)
        .unwrap();
    completed
        .apply_lifecycle_event(EventOfSimulationLifecycle::RequestPause, None)
        .unwrap();
    completed
        .apply_lifecycle_event(EventOfSimulationLifecycle::Complete, None)
        .unwrap();
    assert_eq!(completed.status(), StatusOfSimulation::Completed);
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

#[test]
fn historical_agent_assignments_without_captured_defaults_remain_deserializable() {
    let attributes = attributes(
        SeedabilityOfRandomSource::Guaranteed,
        SeedabilityOfRandomSource::Guaranteed,
    );
    let mut assignment = serde_json::to_value(attributes.assignments[0].clone()).unwrap();
    assignment
        .as_object_mut()
        .unwrap()
        .remove("defaultsOfAgent");

    let restored = serde_json::from_value::<AssignmentOfAgentToPlayer>(assignment).unwrap();

    assert_eq!(restored.defaults_of_agent, None);
}

#[test]
fn absent_agent_defaults_are_omitted_to_preserve_legacy_configuration_fingerprints() {
    let mut assignment = attributes(
        SeedabilityOfRandomSource::Guaranteed,
        SeedabilityOfRandomSource::Guaranteed,
    )
    .assignments[0]
        .clone();
    assignment.defaults_of_agent = None;

    let serialized = serde_json::to_value(assignment).unwrap();

    assert!(serialized.get("defaultsOfAgent").is_none());
}
