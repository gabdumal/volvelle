use crate::features::simulations::test_support::{
    DatabaseFixture, database_with_variant, database_with_variant_using_source,
};

use std::{
    collections::{BTreeMap, BTreeSet},
    sync::{
        Arc, Condvar, Mutex,
        atomic::{AtomicUsize, Ordering},
    },
    time::Duration,
};

use sqlx::SqlitePool;
use tokio::sync::{Mutex as AsyncMutex, oneshot, watch};

use crate::{
    app::{
        state::StateOfApp,
        workspace_execution_cleanup::{self, ErrorOfWorkspaceExecutionCleanup},
    },
    features::simulations::{
        memory_safety_admission::PolicyOfMemorySafetyAdmission,
        model::{
            AssessmentOfRandomSource, ConfigurationOfAgent, EventOfSimulationLifecycle,
            MappingOfPlayerToAgent, RankOfPlayer, ResultOfTrial, SeedabilityOfRandomSource,
            StatusOfSimulation, StatusOfTrial, TerminationReasonOfTrial, TimingOfAgent,
            TurnsOfPlayer,
        },
        operations::{
            self, AssessmentOfExecutionEnvironment, AssignmentRequestedByUser,
            RequestToCreateSimulation,
        },
    },
    infrastructure::database_changes::PublisherOfDatabaseChanges,
    integrations::ludii_simulation::{
        GenerationOfLudiiTrialExecution, OutcomeOfLudiiTrialExecution, RequestToExecuteLudiiTrial,
        ResponseOfLudiiTrialExecution, ServiceForLudiiTrialExecution, WorkerOfLudiiTrialExecution,
    },
    shared::domain::ids::{IdOfProject, IdOfPrototype, IdOfSimulation, IdOfVariant},
};

use super::{
    ControlOfSimulationWorker, CoordinatorOfSimulations, DirectiveOfSimulationWorker,
    FactoryOfLudiiRuntime,
};

const COUNT_OF_TRIALS_FOR_PAUSE_WITH_PENDING_WORK: u32 = 2;
const COUNT_OF_TRIAL_SLOTS_TO_OCCUPY: usize = 2;
const COUNT_OF_TRIALS_TO_FILL_SLOTS_AND_LEAVE_ONE_PENDING: u32 = 3;
const SOURCE_OF_REVIEWED_TIC_TAC_TOE: &str = include_str!(concat!(
    env!("CARGO_MANIFEST_DIR"),
    "/../../ludii-service/ludii-worker/src/test/resources/games/Tic-Tac-Toe.lud"
));
const MAX_TURNS_OF_TIC_TAC_TOE_FOR_TESTS: i32 = 5;

fn state_of_app_for_cleanup(database: &DatabaseFixture) -> StateOfApp {
    StateOfApp {
        workspace_database: database.workspace_database.clone(),
        execution_database: database.execution_database.clone(),
        workspace_execution_lock: AsyncMutex::new(()),
        database_changes: PublisherOfDatabaseChanges::without_application(),
    }
}

async fn prototype_id_for_cleanup(database: &SqlitePool) -> IdOfPrototype {
    let id_of_prototype = sqlx::query_scalar::<_, String>("SELECT id FROM prototypes LIMIT 1")
        .fetch_one(database)
        .await
        .unwrap();
    id_of_prototype.parse().unwrap()
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum BehaviorOfTestWorker {
    Complete,
    FailFirstTrial,
    FailFirstAndGateLaterTrials,
    TransportFailure,
    TransportFailureThenComplete,
    GateFirstTrial,
    GateEveryTrial,
    ReturnFailureOnShutdown,
    ReturnCompletedOnShutdown,
    ReturnFailureAfterRelease,
}

#[derive(Default)]
struct GateOfTestWorker {
    waiting_calls: BTreeSet<usize>,
    released_calls: BTreeSet<usize>,
    release_tokens: usize,
    terminated: bool,
}

struct WorkerForCoordinatorTest {
    behavior: BehaviorOfTestWorker,
    count_of_calls: AtomicUsize,
    runtime_generation: AtomicUsize,
    gate: Mutex<GateOfTestWorker>,
    condition: Condvar,
}

impl WorkerForCoordinatorTest {
    fn new(behavior: BehaviorOfTestWorker) -> Self {
        Self {
            behavior,
            count_of_calls: AtomicUsize::new(0),
            runtime_generation: AtomicUsize::new(0),
            gate: Mutex::new(GateOfTestWorker::default()),
            condition: Condvar::new(),
        }
    }

    fn runtime_instance_id(&self) -> String {
        format!(
            "runtime-generation-{}",
            self.runtime_generation.load(Ordering::SeqCst)
        )
    }

    async fn wait_for_call(&self, expected_count: usize) {
        let result = tokio::time::timeout(Duration::from_secs(5), async {
            while self.count_of_calls.load(Ordering::SeqCst) < expected_count {
                tokio::time::sleep(Duration::from_millis(1)).await;
            }
        })
        .await;

        assert!(
            result.is_ok(),
            "the coordinator did not dispatch the expected trial count: expected {expected_count}, observed {}",
            self.count_of_calls.load(Ordering::SeqCst),
        );
    }

    fn release(&self) {
        let mut gate = self.gate.lock().unwrap();
        if let Some(call_number) = gate.waiting_calls.first().copied() {
            gate.released_calls.insert(call_number);
        } else {
            gate.release_tokens += 1;
        }
        self.condition.notify_all();
    }

    fn release_calls(&self, number_of_calls: usize) {
        let mut gate = self.gate.lock().unwrap();
        gate.release_tokens = gate.release_tokens.saturating_add(number_of_calls);
        self.condition.notify_all();
    }

    fn release_call(&self, call_number: usize) {
        let mut gate = self.gate.lock().unwrap();
        gate.released_calls.insert(call_number);
        self.condition.notify_all();
    }

    fn wait_for_release_or_shutdown(&self, call_number: usize) -> Result<(), String> {
        let mut gate = self.gate.lock().unwrap();
        gate.waiting_calls.insert(call_number);
        self.condition.notify_all();
        while !gate.released_calls.contains(&call_number)
            && gate.release_tokens == 0
            && !gate.terminated
        {
            gate = self.condition.wait(gate).unwrap();
        }
        gate.waiting_calls.remove(&call_number);
        if gate.terminated {
            Err("The runtime was terminated.".to_owned())
        } else if gate.released_calls.remove(&call_number) {
            Ok(())
        } else {
            gate.release_tokens -= 1;
            Ok(())
        }
    }

    fn wait_for_shutdown(&self) {
        let mut gate = self.gate.lock().unwrap();
        while !gate.terminated {
            gate = self.condition.wait(gate).unwrap();
        }
    }
}

impl ServiceForLudiiTrialExecution for WorkerForCoordinatorTest {
    fn execute_trial(
        &self,
        _request: &RequestToExecuteLudiiTrial,
    ) -> Result<ResponseOfLudiiTrialExecution, String> {
        let number_of_call = self.count_of_calls.fetch_add(1, Ordering::SeqCst) + 1;
        let generation = self.runtime_generation.load(Ordering::SeqCst);

        if self.behavior == BehaviorOfTestWorker::GateFirstTrial && number_of_call == 1 {
            self.wait_for_release_or_shutdown(number_of_call)?;
        }
        if self.behavior == BehaviorOfTestWorker::GateEveryTrial {
            self.wait_for_release_or_shutdown(number_of_call)?;
        }
        if self.behavior == BehaviorOfTestWorker::FailFirstAndGateLaterTrials {
            self.wait_for_release_or_shutdown(number_of_call)?;
            if number_of_call == 1 {
                return Ok(ResponseOfLudiiTrialExecution {
                    outcome: OutcomeOfLudiiTrialExecution::Failed {
                        message_of_failure: "fixture worker failure".to_owned(),
                    },
                });
            }
        }
        if self.behavior == BehaviorOfTestWorker::ReturnFailureOnShutdown && number_of_call == 1 {
            self.wait_for_shutdown();
            return Ok(ResponseOfLudiiTrialExecution {
                outcome: OutcomeOfLudiiTrialExecution::Failed {
                    message_of_failure: "Agent failure during cancellation.".to_owned(),
                },
            });
        }
        if self.behavior == BehaviorOfTestWorker::ReturnCompletedOnShutdown && number_of_call == 1 {
            self.wait_for_shutdown();
            return Ok(ResponseOfLudiiTrialExecution {
                outcome: OutcomeOfLudiiTrialExecution::Completed {
                    result: completed_result(),
                },
            });
        }
        if self.behavior == BehaviorOfTestWorker::ReturnFailureAfterRelease && number_of_call == 1 {
            self.wait_for_release_or_shutdown(number_of_call)?;
            return Ok(ResponseOfLudiiTrialExecution {
                outcome: OutcomeOfLudiiTrialExecution::Failed {
                    message_of_failure: "The trial failed after a pause request.".to_owned(),
                },
            });
        }
        if self.behavior == BehaviorOfTestWorker::TransportFailure
            || (self.behavior == BehaviorOfTestWorker::TransportFailureThenComplete
                && generation == 0)
        {
            return Err("The JSON-RPC request timed out or the runtime exited.".to_owned());
        }

        let outcome = match self.behavior {
            BehaviorOfTestWorker::FailFirstTrial if number_of_call == 1 => {
                OutcomeOfLudiiTrialExecution::Failed {
                    message_of_failure: "fixture worker failure".to_owned(),
                }
            }
            BehaviorOfTestWorker::Complete
            | BehaviorOfTestWorker::FailFirstTrial
            | BehaviorOfTestWorker::FailFirstAndGateLaterTrials
            | BehaviorOfTestWorker::TransportFailure
            | BehaviorOfTestWorker::TransportFailureThenComplete
            | BehaviorOfTestWorker::GateFirstTrial
            | BehaviorOfTestWorker::GateEveryTrial
            | BehaviorOfTestWorker::ReturnFailureOnShutdown
            | BehaviorOfTestWorker::ReturnCompletedOnShutdown
            | BehaviorOfTestWorker::ReturnFailureAfterRelease => {
                OutcomeOfLudiiTrialExecution::Completed {
                    result: completed_result(),
                }
            }
        };
        Ok(ResponseOfLudiiTrialExecution { outcome })
    }
}

impl WorkerOfLudiiTrialExecution for WorkerForCoordinatorTest {
    fn acquire_generation(self: Arc<Self>) -> Result<GenerationOfLudiiTrialExecution, String> {
        let runtime_instance_id = self.runtime_instance_id();
        let worker: Arc<dyn WorkerOfLudiiTrialExecution> = self;
        Ok(GenerationOfLudiiTrialExecution::new(
            worker,
            runtime_instance_id,
        ))
    }

    fn is_alive(&self) -> bool {
        !self.gate.lock().unwrap().terminated
    }

    fn retire(&self) {
        self.runtime_generation.fetch_add(1, Ordering::SeqCst);
    }

    fn shutdown(&self) {
        let mut gate = self.gate.lock().unwrap();
        gate.terminated = true;
        self.condition.notify_all();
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
            MappingOfPlayerToAgent {
                number_of_player: 1,
                slot_of_agent: 1,
            },
            MappingOfPlayerToAgent {
                number_of_player: 2,
                slot_of_agent: 2,
            },
        ],
        mappings_of_players_to_agents_at_completion: vec![
            MappingOfPlayerToAgent {
                number_of_player: 1,
                slot_of_agent: 1,
            },
            MappingOfPlayerToAgent {
                number_of_player: 2,
                slot_of_agent: 2,
            },
        ],
        timings_of_agents: vec![
            TimingOfAgent {
                slot_of_agent: 1,
                count_of_decisions: 4,
                total_thinking_time_in_milliseconds: 3,
            },
            TimingOfAgent {
                slot_of_agent: 2,
                count_of_decisions: 3,
                total_thinking_time_in_milliseconds: 2,
            },
        ],
        turns_of_players: vec![
            TurnsOfPlayer {
                number_of_player: 1,
                count_of_turns: 4,
            },
            TurnsOfPlayer {
                number_of_player: 2,
                count_of_turns: 3,
            },
        ],
        duration_in_milliseconds: 25,
        serialized_moves: vec!["move-1".to_owned()],
    }
}

async fn create_queued_simulation(
    database: &DatabaseFixture,
    id_of_variant: IdOfVariant,
) -> IdOfSimulation {
    create_queued_simulation_with_trial_count(database, id_of_variant, 3).await
}

async fn create_queued_shareable_simulation(
    database: &DatabaseFixture,
    id_of_variant: IdOfVariant,
) -> IdOfSimulation {
    create_queued_shareable_simulation_with_trial_count(database, id_of_variant, 3).await
}

async fn create_queued_shareable_simulation_with_trial_count(
    database: &DatabaseFixture,
    id_of_variant: IdOfVariant,
    count_of_trials_requested: u32,
) -> IdOfSimulation {
    create_queued_simulation_with_trial_count_and_turn_limit(
        database,
        id_of_variant,
        count_of_trials_requested,
        MAX_TURNS_OF_TIC_TAC_TOE_FOR_TESTS,
    )
    .await
}

async fn create_queued_simulation_with_trial_count(
    database: &DatabaseFixture,
    id_of_variant: IdOfVariant,
    count_of_trials_requested: u32,
) -> IdOfSimulation {
    create_queued_simulation_with_trial_count_and_turn_limit(
        database,
        id_of_variant,
        count_of_trials_requested,
        100,
    )
    .await
}

async fn create_queued_simulation_with_trial_count_and_turn_limit(
    database: &DatabaseFixture,
    id_of_variant: IdOfVariant,
    count_of_trials_requested: u32,
    max_turns_per_player: i32,
) -> IdOfSimulation {
    let assessment = AssessmentOfExecutionEnvironment {
        version_of_ludii: "1.3.14".to_owned(),
        version_of_java: "25.0.5".to_owned(),
        assessment_of_game_randomness: AssessmentOfRandomSource {
            seedability: SeedabilityOfRandomSource::Guaranteed,
            details: vec![],
        },
        assessments_of_agents: BTreeMap::from([(
            "Random".to_owned(),
            AssessmentOfRandomSource {
                seedability: SeedabilityOfRandomSource::NotGuaranteed,
                details: vec!["Built-in agent RNG is not guaranteed".to_owned()],
            },
        )]),
        defaults_of_agents: BTreeMap::from([(
            "Random".to_owned(),
            crate::features::simulations::model::DefaultsOfAgent {
                max_seconds_per_move: Some(1.0),
                max_iterations_per_move: Some(100),
                max_search_depth_per_move: Some(10),
                leniency: Some(0.0),
            },
        )]),
    };
    let simulation = operations::create_simulation_in_workspace(
        &database.workspace_database,
        &database.execution_database,
        RequestToCreateSimulation {
            id_of_variant,
            name: "Coordinator test".to_owned(),
            notes: String::new(),
            count_of_trials_requested,
            max_turns_per_player: Some(max_turns_per_player),
            assignments: (1..=2)
                .map(|number_of_player| AssignmentRequestedByUser {
                    number_of_player,
                    registered_agent_name: "Random".to_owned(),
                    configuration: ConfigurationOfAgent::default(),
                })
                .collect(),
        },
        assessment,
    )
    .await
    .unwrap();
    *simulation.id()
}

fn coordinator_with_worker(
    database: &DatabaseFixture,
    worker: Arc<WorkerForCoordinatorTest>,
) -> CoordinatorOfSimulations {
    let factory: Arc<FactoryOfLudiiRuntime> = Arc::new(move || {
        let worker: Arc<dyn WorkerOfLudiiTrialExecution> = worker.clone();
        Ok(worker)
    });
    CoordinatorOfSimulations::with_worker_factory(database.execution_database.clone(), factory)
}

async fn wait_for_status(
    database: &SqlitePool,
    id: IdOfSimulation,
    expected_status: StatusOfSimulation,
) {
    tokio::time::timeout(Duration::from_secs(5), async {
        loop {
            let simulation = operations::get_simulation(database, id).await.unwrap();
            if simulation.status() == expected_status {
                return;
            }
            if simulation.status().is_terminal() {
                panic!(
                    "Simulation reached terminal state {:?} instead of {:?}; failure: {:?}",
                    simulation.status(),
                    expected_status,
                    simulation.message_of_failure(),
                );
            }
            tokio::time::sleep(Duration::from_millis(10)).await;
        }
    })
    .await
    .expect("Simulation did not reach its expected lifecycle state");
}

async fn runtime_instance_id_for_trial(
    database: &SqlitePool,
    id_of_simulation: IdOfSimulation,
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

#[tokio::test]
async fn scheduler_wakes_when_a_simulation_is_created_after_the_queue_was_idle() {
    let (_directory, database, id_of_variant) = database_with_variant().await;
    let worker = Arc::new(WorkerForCoordinatorTest::new(
        BehaviorOfTestWorker::Complete,
    ));
    let coordinator = coordinator_with_worker(&database, Arc::clone(&worker));

    coordinator.start_scheduler();
    let id_of_simulation = create_queued_simulation(&database, id_of_variant).await;
    coordinator.notify_queue_changed();

    wait_for_status(
        &database.execution_database,
        id_of_simulation,
        StatusOfSimulation::Completed,
    )
    .await;
    assert_eq!(worker.count_of_calls.load(Ordering::SeqCst), 3);
}

#[tokio::test]
async fn tears_down_every_simulation_nested_under_a_project() {
    let (_directory, database, id_of_variant) = database_with_variant().await;
    let id_of_project = "00000000-0000-4000-8000-000000000001"
        .parse::<IdOfProject>()
        .unwrap();
    let first = create_queued_simulation(&database, id_of_variant).await;
    let second = create_queued_simulation(&database, id_of_variant).await;
    let worker = Arc::new(WorkerForCoordinatorTest::new(
        BehaviorOfTestWorker::Complete,
    ));
    let coordinator = coordinator_with_worker(&database, worker);

    coordinator
        .teardown_simulations_of_project(&database.workspace_database, id_of_project)
        .await
        .unwrap();

    for id_of_simulation in [first, second] {
        let simulation = operations::get_simulation(&database.execution_database, id_of_simulation)
            .await
            .unwrap();
        assert_eq!(simulation.status(), StatusOfSimulation::Cancelled);
    }
    assert!(
        operations::list_queued_simulations_in_workspace(
            &database.execution_database,
            &database.workspace_database,
        )
        .await
        .unwrap()
        .is_empty()
    );
}

#[tokio::test]
async fn teardown_waits_for_control_release_after_simulation_record_disappears() {
    let (_directory, database, id_of_variant) = database_with_variant().await;
    let id_of_simulation = create_queued_simulation(&database, id_of_variant).await;
    operations::transition_simulation(
        &database.execution_database,
        id_of_simulation,
        EventOfSimulationLifecycle::CancelForTeardown,
        None,
    )
    .await
    .unwrap();
    operations::delete_simulation(&database.execution_database, id_of_simulation)
        .await
        .unwrap();

    let coordinator = coordinator_with_worker(
        &database,
        Arc::new(WorkerForCoordinatorTest::new(
            BehaviorOfTestWorker::Complete,
        )),
    );
    let (sender, _receiver) = watch::channel(DirectiveOfSimulationWorker::Continue);
    coordinator.controls.lock().await.insert(
        id_of_simulation.to_string(),
        ControlOfSimulationWorker { sender },
    );

    let coordinator_for_teardown = coordinator.clone();
    let mut task_of_teardown = tokio::spawn(async move {
        coordinator_for_teardown
            .teardown_and_wait_for_completion(id_of_simulation)
            .await
    });
    assert!(
        tokio::time::timeout(Duration::from_millis(20), &mut task_of_teardown)
            .await
            .is_err(),
        "teardown must wait while an execution control still exists",
    );
    coordinator.remove_control(id_of_simulation).await;
    task_of_teardown.await.unwrap().unwrap();
    assert!(
        !coordinator
            .controls
            .lock()
            .await
            .contains_key(&id_of_simulation.to_string())
    );
}

#[tokio::test]
async fn queued_simulation_is_cancelled_by_internal_teardown_before_deletion() {
    let (_directory, database, id_of_variant) = database_with_variant().await;
    let id_of_simulation = create_queued_simulation(&database, id_of_variant).await;
    let worker = Arc::new(WorkerForCoordinatorTest::new(
        BehaviorOfTestWorker::Complete,
    ));
    let coordinator = coordinator_with_worker(&database, worker);

    coordinator
        .teardown_and_wait_for_completion(id_of_simulation)
        .await
        .unwrap();

    let simulation = operations::get_simulation(&database.execution_database, id_of_simulation)
        .await
        .unwrap();
    assert_eq!(simulation.status(), StatusOfSimulation::Cancelled);
    assert_eq!(
        operations::list_queued_simulations_in_workspace(
            &database.execution_database,
            &database.workspace_database,
        )
        .await
        .unwrap()
        .len(),
        0
    );
    operations::delete_simulation(&database.execution_database, id_of_simulation)
        .await
        .unwrap();
    assert!(
        operations::get_simulation(&database.execution_database, id_of_simulation)
            .await
            .is_err()
    );
}

#[tokio::test]
async fn teardown_of_an_active_simulation_pauses_drains_and_then_cancels_it() {
    let (_directory, database, id_of_variant) = database_with_variant().await;
    let id_of_simulation = create_queued_simulation(&database, id_of_variant).await;
    let worker = Arc::new(WorkerForCoordinatorTest::new(
        BehaviorOfTestWorker::GateFirstTrial,
    ));
    let coordinator = coordinator_with_worker(&database, Arc::clone(&worker));
    coordinator.start_scheduler();
    worker.wait_for_call(1).await;

    let coordinator_for_teardown = coordinator.clone();
    let teardown = tokio::spawn(async move {
        coordinator_for_teardown
            .teardown_and_wait_for_completion(id_of_simulation)
            .await
    });

    wait_for_status(
        &database.execution_database,
        id_of_simulation,
        StatusOfSimulation::Pausing,
    )
    .await;
    let active_trials =
        operations::list_trials_of_simulation(&database.execution_database, id_of_simulation)
            .await
            .unwrap();
    assert_eq!(active_trials[0].status(), StatusOfTrial::Running);

    worker.release();
    tokio::time::timeout(Duration::from_secs(5), teardown)
        .await
        .expect("parent teardown did not finish after the trial boundary")
        .unwrap()
        .unwrap();

    let simulation = operations::get_simulation(&database.execution_database, id_of_simulation)
        .await
        .unwrap();
    assert_eq!(simulation.status(), StatusOfSimulation::Cancelled);
    let trials =
        operations::list_trials_of_simulation(&database.execution_database, id_of_simulation)
            .await
            .unwrap();
    assert_eq!(trials[0].status(), StatusOfTrial::Completed);
    assert!(trials[1..].iter().all(|trial| {
        trial.status() == StatusOfTrial::Skipped
            && trial.termination_reason() == Some(TerminationReasonOfTrial::SimulationCancelled)
    }));
    assert!(
        !coordinator
            .controls
            .lock()
            .await
            .contains_key(&id_of_simulation.to_string())
    );
}

#[tokio::test]
async fn variant_teardown_prevents_an_idle_scheduler_from_claiming_queued_descendants() {
    let (_directory, database, id_of_variant) = database_with_variant().await;
    let worker = Arc::new(WorkerForCoordinatorTest::new(
        BehaviorOfTestWorker::Complete,
    ));
    let coordinator = coordinator_with_worker(&database, Arc::clone(&worker));
    coordinator.start_scheduler();
    // Let the scheduler observe an empty queue and wait for its next notification.
    tokio::time::sleep(Duration::from_millis(20)).await;

    let first = create_queued_simulation(&database, id_of_variant).await;
    let second = create_queued_simulation(&database, id_of_variant).await;
    let third = create_queued_simulation(&database, id_of_variant).await;

    coordinator
        .teardown_simulations_of_variant(id_of_variant)
        .await
        .unwrap();

    for id_of_simulation in [first, second, third] {
        let simulation = operations::get_simulation(&database.execution_database, id_of_simulation)
            .await
            .unwrap();
        assert_eq!(simulation.status(), StatusOfSimulation::Cancelled);
    }
    assert_eq!(worker.count_of_calls.load(Ordering::SeqCst), 0);
    assert!(
        operations::list_queued_simulations_in_workspace(
            &database.execution_database,
            &database.workspace_database,
        )
        .await
        .unwrap()
        .is_empty()
    );
}

#[tokio::test]
async fn variant_teardown_cancels_queued_simulations_before_pausing_the_active_one() {
    let (_directory, database, id_of_variant) = database_with_variant().await;
    let id_of_active_simulation = create_queued_simulation(&database, id_of_variant).await;
    let id_of_first_queued_simulation = create_queued_simulation(&database, id_of_variant).await;
    let id_of_second_queued_simulation = create_queued_simulation(&database, id_of_variant).await;
    let worker = Arc::new(WorkerForCoordinatorTest::new(
        BehaviorOfTestWorker::GateFirstTrial,
    ));
    let coordinator = coordinator_with_worker(&database, Arc::clone(&worker));
    coordinator.start_scheduler();
    worker.wait_for_call(1).await;

    let coordinator_for_teardown = coordinator.clone();
    let teardown = tokio::spawn(async move {
        coordinator_for_teardown
            .teardown_simulations_of_variant(id_of_variant)
            .await
    });

    wait_for_status(
        &database.execution_database,
        id_of_first_queued_simulation,
        StatusOfSimulation::Cancelled,
    )
    .await;
    wait_for_status(
        &database.execution_database,
        id_of_second_queued_simulation,
        StatusOfSimulation::Cancelled,
    )
    .await;
    wait_for_status(
        &database.execution_database,
        id_of_active_simulation,
        StatusOfSimulation::Pausing,
    )
    .await;

    worker.release();
    tokio::time::timeout(Duration::from_secs(5), teardown)
        .await
        .expect("variant teardown did not finish after the active trial boundary")
        .unwrap()
        .unwrap();

    assert_eq!(worker.count_of_calls.load(Ordering::SeqCst), 1);
    assert_eq!(
        operations::get_simulation(&database.execution_database, id_of_active_simulation)
            .await
            .unwrap()
            .status(),
        StatusOfSimulation::Cancelled,
    );
    assert!(
        operations::list_queued_simulations_in_workspace(
            &database.execution_database,
            &database.workspace_database,
        )
        .await
        .unwrap()
        .is_empty()
    );
}

#[tokio::test]
async fn teardown_of_a_paused_simulation_waits_for_its_existing_control() {
    let (_directory, database, id_of_variant) = database_with_variant().await;
    let id_of_simulation = create_queued_simulation(&database, id_of_variant).await;
    operations::transition_simulation(
        &database.execution_database,
        id_of_simulation,
        EventOfSimulationLifecycle::Start,
        None,
    )
    .await
    .unwrap();
    operations::transition_simulation(
        &database.execution_database,
        id_of_simulation,
        EventOfSimulationLifecycle::RequestPause,
        None,
    )
    .await
    .unwrap();
    operations::transition_simulation(
        &database.execution_database,
        id_of_simulation,
        EventOfSimulationLifecycle::AcknowledgePause,
        None,
    )
    .await
    .unwrap();

    let coordinator = coordinator_with_worker(
        &database,
        Arc::new(WorkerForCoordinatorTest::new(
            BehaviorOfTestWorker::Complete,
        )),
    );
    let (sender, _receiver) = watch::channel(DirectiveOfSimulationWorker::Continue);
    coordinator.controls.lock().await.insert(
        id_of_simulation.to_string(),
        ControlOfSimulationWorker { sender },
    );

    let coordinator_for_teardown = coordinator.clone();
    let mut task_of_teardown = tokio::spawn(async move {
        coordinator_for_teardown
            .teardown_and_wait_for_completion(id_of_simulation)
            .await
    });
    wait_for_status(
        &database.execution_database,
        id_of_simulation,
        StatusOfSimulation::Cancelled,
    )
    .await;
    assert!(
        tokio::time::timeout(Duration::from_millis(20), &mut task_of_teardown)
            .await
            .is_err(),
        "teardown must not finish before the paused simulation releases its control",
    );
    coordinator.remove_control(id_of_simulation).await;
    task_of_teardown.await.unwrap().unwrap();

    let simulation = operations::get_simulation(&database.execution_database, id_of_simulation)
        .await
        .unwrap();
    assert_eq!(simulation.status(), StatusOfSimulation::Cancelled);
}

#[tokio::test]
async fn scheduler_runs_trials_sequentially_and_persists_each_result_and_summary() {
    let (_directory, database, id_of_variant) = database_with_variant().await;
    let id_of_simulation = create_queued_simulation(&database, id_of_variant).await;
    let worker = Arc::new(WorkerForCoordinatorTest::new(
        BehaviorOfTestWorker::Complete,
    ));
    let coordinator = coordinator_with_worker(&database, Arc::clone(&worker));

    coordinator.start_scheduler();
    wait_for_status(
        &database.execution_database,
        id_of_simulation,
        StatusOfSimulation::Completed,
    )
    .await;

    let trials =
        operations::list_trials_of_simulation(&database.execution_database, id_of_simulation)
            .await
            .unwrap();
    let summary =
        operations::get_simulation_summary(&database.execution_database, id_of_simulation)
            .await
            .unwrap();
    assert_eq!(worker.count_of_calls.load(Ordering::SeqCst), 3);
    assert!(
        trials
            .iter()
            .all(|trial| trial.status() == StatusOfTrial::Completed)
    );
    let count_of_runtimes = sqlx::query_scalar::<_, i64>(
        "SELECT COUNT(DISTINCT runtime_instance_id) FROM trial_attempts \
         WHERE id_of_trial IN (SELECT id FROM trials_of_simulation WHERE id_of_simulation = ?)",
    )
    .bind(id_of_simulation.to_string())
    .fetch_one(&database.execution_database)
    .await
    .unwrap();
    assert_eq!(count_of_runtimes, 1);
    assert!(trials.iter().all(|trial| trial.result().is_some()));
    assert_eq!(summary.count_of_completed_trials, 3);
    assert_eq!(summary.count_of_pending_trials, 0);
}

#[tokio::test]
async fn dispatcher_multiplexes_trials_on_one_runtime_and_replenishes_slots() {
    let (_directory, database, id_of_variant) =
        database_with_variant_using_source(SOURCE_OF_REVIEWED_TIC_TAC_TOE).await;
    let id_of_simulation = create_queued_shareable_simulation(&database, id_of_variant).await;
    let workers = Arc::new(Mutex::new(Vec::<Arc<WorkerForCoordinatorTest>>::new()));
    let workers_for_factory = Arc::clone(&workers);
    let factory: Arc<FactoryOfLudiiRuntime> = Arc::new(move || {
        let worker = Arc::new(WorkerForCoordinatorTest::new(
            BehaviorOfTestWorker::GateEveryTrial,
        ));
        workers_for_factory
            .lock()
            .unwrap()
            .push(Arc::clone(&worker));
        let worker: Arc<dyn WorkerOfLudiiTrialExecution> = worker;
        Ok(worker)
    });
    let coordinator = CoordinatorOfSimulations::with_trial_slot_capacity(
        database.execution_database.clone(),
        factory,
        2,
        crate::infrastructure::database_changes::PublisherOfDatabaseChanges::without_application(),
        None,
    );

    coordinator.start_scheduler();
    let worker = tokio::time::timeout(Duration::from_secs(5), async {
        loop {
            if let Some(worker) = workers.lock().unwrap().first().cloned() {
                break worker;
            }
            tokio::task::yield_now().await;
        }
    })
    .await
    .expect("the runtime was not started");
    worker.wait_for_call(2).await;

    let trials_with_two_requests_in_flight =
        operations::list_trials_of_simulation(&database.execution_database, id_of_simulation)
            .await
            .unwrap();
    assert_eq!(
        trials_with_two_requests_in_flight
            .iter()
            .filter(|trial| trial.status() == StatusOfTrial::Running)
            .count(),
        2,
        "two trial requests must be in flight concurrently",
    );
    assert_eq!(
        trials_with_two_requests_in_flight
            .iter()
            .filter(|trial| trial.status() == StatusOfTrial::Pending)
            .count(),
        1,
    );

    let runtime_instance_id =
        runtime_instance_id_for_trial(&database.execution_database, id_of_simulation, 1)
            .await
            .expect("the first running Attempt should have a runtime generation owner");
    assert_eq!(
        runtime_instance_id_for_trial(&database.execution_database, id_of_simulation, 2)
            .await
            .as_deref(),
        Some(runtime_instance_id.as_str()),
        "both requests must use the same runtime generation",
    );
    assert_eq!(workers.lock().unwrap().len(), 1);

    // Complete trial 2 first. Its slot is reusable while trial 1 remains in flight.
    worker.release_call(2);
    tokio::time::timeout(Duration::from_secs(5), async {
        loop {
            let trials = operations::list_trials_of_simulation(
                &database.execution_database,
                id_of_simulation,
            )
            .await
            .unwrap();
            if trials[1].status() == StatusOfTrial::Completed {
                assert_eq!(trials[0].status(), StatusOfTrial::Running);
                break;
            }
            tokio::task::yield_now().await;
        }
    })
    .await
    .expect("Trial 2 did not complete before trial 1");
    worker.wait_for_call(3).await;
    assert_eq!(
        runtime_instance_id_for_trial(&database.execution_database, id_of_simulation, 3)
            .await
            .as_deref(),
        Some(runtime_instance_id.as_str()),
    );

    worker.release_call(1);
    worker.release_call(3);
    wait_for_status(
        &database.execution_database,
        id_of_simulation,
        StatusOfSimulation::Completed,
    )
    .await;

    let trials =
        operations::list_trials_of_simulation(&database.execution_database, id_of_simulation)
            .await
            .unwrap();
    assert!(
        trials
            .iter()
            .all(|trial| trial.status() == StatusOfTrial::Completed)
    );
    assert_eq!(worker.count_of_calls.load(Ordering::SeqCst), 3);
    coordinator.shutdown_all().await;
}
#[tokio::test]
async fn pause_drains_every_in_flight_trial_before_releasing_the_simulation_lease() {
    let (_directory, database, id_of_variant) =
        database_with_variant_using_source(SOURCE_OF_REVIEWED_TIC_TAC_TOE).await;
    let id_of_simulation = create_queued_shareable_simulation(&database, id_of_variant).await;
    let workers = Arc::new(Mutex::new(Vec::<Arc<WorkerForCoordinatorTest>>::new()));
    let workers_for_factory = Arc::clone(&workers);
    let factory: Arc<FactoryOfLudiiRuntime> = Arc::new(move || {
        let worker = Arc::new(WorkerForCoordinatorTest::new(
            BehaviorOfTestWorker::GateEveryTrial,
        ));
        workers_for_factory
            .lock()
            .unwrap()
            .push(Arc::clone(&worker));
        let worker: Arc<dyn WorkerOfLudiiTrialExecution> = worker;
        Ok(worker)
    });
    let coordinator = CoordinatorOfSimulations::with_trial_slot_capacity(
        database.execution_database.clone(),
        factory,
        2,
        crate::infrastructure::database_changes::PublisherOfDatabaseChanges::without_application(),
        None,
    );

    coordinator.start_scheduler();
    let worker = tokio::time::timeout(Duration::from_secs(5), async {
        loop {
            if let Some(worker) = workers.lock().unwrap().first().cloned() {
                break worker;
            }
            tokio::task::yield_now().await;
        }
    })
    .await
    .expect("the runtime was not started");
    worker.wait_for_call(2).await;

    coordinator.pause(id_of_simulation).await.unwrap();
    wait_for_status(
        &database.execution_database,
        id_of_simulation,
        StatusOfSimulation::Pausing,
    )
    .await;
    assert_eq!(
        operations::get_simulation_queue_status(&database.execution_database)
            .await
            .unwrap()
            .id_of_active_simulation,
        Some(id_of_simulation),
        "the execution lease must remain held while in-flight trials drain",
    );

    worker.release_call(2);
    tokio::time::timeout(Duration::from_secs(5), async {
        loop {
            let trials = operations::list_trials_of_simulation(
                &database.execution_database,
                id_of_simulation,
            )
            .await
            .unwrap();
            if trials[1].status() == StatusOfTrial::Completed {
                assert_eq!(trials[0].status(), StatusOfTrial::Running);
                break;
            }
            tokio::task::yield_now().await;
        }
    })
    .await
    .expect("the second trial did not finish while the first remained active");
    assert_eq!(
        operations::get_simulation(&database.execution_database, id_of_simulation)
            .await
            .unwrap()
            .status(),
        StatusOfSimulation::Pausing,
    );

    worker.release_call(1);
    wait_for_status(
        &database.execution_database,
        id_of_simulation,
        StatusOfSimulation::Paused,
    )
    .await;
    let trials =
        operations::list_trials_of_simulation(&database.execution_database, id_of_simulation)
            .await
            .unwrap();
    assert_eq!(trials[0].status(), StatusOfTrial::Completed);
    assert_eq!(trials[1].status(), StatusOfTrial::Completed);
    assert_eq!(trials[2].status(), StatusOfTrial::Pending);
    assert_eq!(
        operations::get_simulation_queue_status(&database.execution_database)
            .await
            .unwrap()
            .id_of_active_simulation,
        None,
    );
}
#[tokio::test]
async fn a_failed_trial_stops_dispatch_but_drains_and_preserves_other_active_results() {
    let (_directory, database, id_of_variant) =
        database_with_variant_using_source(SOURCE_OF_REVIEWED_TIC_TAC_TOE).await;
    let id_of_simulation = create_queued_shareable_simulation(&database, id_of_variant).await;
    let workers = Arc::new(Mutex::new(Vec::<Arc<WorkerForCoordinatorTest>>::new()));
    let workers_for_factory = Arc::clone(&workers);
    let factory: Arc<FactoryOfLudiiRuntime> = Arc::new(move || {
        let worker = Arc::new(WorkerForCoordinatorTest::new(
            BehaviorOfTestWorker::FailFirstAndGateLaterTrials,
        ));
        workers_for_factory
            .lock()
            .unwrap()
            .push(Arc::clone(&worker));
        let worker: Arc<dyn WorkerOfLudiiTrialExecution> = worker;
        Ok(worker)
    });
    let coordinator = CoordinatorOfSimulations::with_trial_slot_capacity(
        database.execution_database.clone(),
        factory,
        2,
        crate::infrastructure::database_changes::PublisherOfDatabaseChanges::without_application(),
        None,
    );

    coordinator.start_scheduler();
    let worker = tokio::time::timeout(Duration::from_secs(5), async {
        loop {
            if let Some(worker) = workers.lock().unwrap().first().cloned() {
                break worker;
            }
            tokio::task::yield_now().await;
        }
    })
    .await
    .expect("the runtime was not started");
    worker.wait_for_call(2).await;
    worker.release_call(1);

    tokio::time::timeout(Duration::from_secs(5), async {
        loop {
            let trials = operations::list_trials_of_simulation(
                &database.execution_database,
                id_of_simulation,
            )
            .await
            .unwrap();
            if trials[0].status() == StatusOfTrial::Failed {
                assert_eq!(trials[1].status(), StatusOfTrial::Running);
                assert_eq!(trials[2].status(), StatusOfTrial::Pending);
                assert_eq!(
                    operations::get_simulation(&database.execution_database, id_of_simulation)
                        .await
                        .unwrap()
                        .status(),
                    StatusOfSimulation::Running,
                    "the simulation must wait for other already-running trials to drain",
                );
                break;
            }
            tokio::task::yield_now().await;
        }
    })
    .await
    .expect("the first trial did not fail while the second remained active");

    worker.release_call(2);
    wait_for_status(
        &database.execution_database,
        id_of_simulation,
        StatusOfSimulation::Failed,
    )
    .await;
    let trials =
        operations::list_trials_of_simulation(&database.execution_database, id_of_simulation)
            .await
            .unwrap();
    assert_eq!(trials[0].status(), StatusOfTrial::Failed);
    assert_eq!(trials[1].status(), StatusOfTrial::Completed);
    assert!(
        trials[1].result().is_some(),
        "the drained result must be preserved"
    );
    assert_eq!(trials[2].status(), StatusOfTrial::Skipped);
}
#[tokio::test]
async fn cancelling_a_paused_simulation_does_not_terminate_the_shared_runtime() {
    let (_directory, database, id_of_variant) =
        database_with_variant_using_source(SOURCE_OF_REVIEWED_TIC_TAC_TOE).await;
    let id_of_simulation = create_queued_shareable_simulation_with_trial_count(
        &database,
        id_of_variant,
        COUNT_OF_TRIALS_TO_FILL_SLOTS_AND_LEAVE_ONE_PENDING,
    )
    .await;
    let workers = Arc::new(Mutex::new(Vec::<Arc<WorkerForCoordinatorTest>>::new()));
    let workers_for_factory = Arc::clone(&workers);
    let factory: Arc<FactoryOfLudiiRuntime> = Arc::new(move || {
        let worker = Arc::new(WorkerForCoordinatorTest::new(
            BehaviorOfTestWorker::GateEveryTrial,
        ));
        workers_for_factory
            .lock()
            .unwrap()
            .push(Arc::clone(&worker));
        let worker: Arc<dyn WorkerOfLudiiTrialExecution> = worker;
        Ok(worker)
    });
    let coordinator = CoordinatorOfSimulations::with_trial_slot_capacity(
        database.execution_database.clone(),
        factory,
        COUNT_OF_TRIAL_SLOTS_TO_OCCUPY,
        crate::infrastructure::database_changes::PublisherOfDatabaseChanges::without_application(),
        None,
    );

    // Prewarm the one runtime and verify that slot leases do not create processes.
    let mut leases = Vec::new();
    for _ in 0..COUNT_OF_TRIAL_SLOTS_TO_OCCUPY {
        leases.push(
            coordinator
                .runtime_supervisor
                .try_acquire()
                .await
                .unwrap()
                .unwrap(),
        );
    }
    assert_eq!(workers.lock().unwrap().len(), 1);
    assert_eq!(
        leases
            .iter()
            .map(|lease| lease.id().to_owned())
            .collect::<std::collections::BTreeSet<_>>()
            .len(),
        1,
    );
    drop(leases);

    coordinator.start_scheduler();
    let worker = tokio::time::timeout(Duration::from_secs(5), async {
        loop {
            if let Some(worker) = workers.lock().unwrap().first().cloned() {
                break worker;
            }
            tokio::task::yield_now().await;
        }
    })
    .await
    .expect("the runtime was not started");
    worker.wait_for_call(COUNT_OF_TRIAL_SLOTS_TO_OCCUPY).await;

    coordinator.pause(id_of_simulation).await.unwrap();
    for call_number in 1..=COUNT_OF_TRIAL_SLOTS_TO_OCCUPY {
        worker.release_call(call_number);
    }
    wait_for_status(
        &database.execution_database,
        id_of_simulation,
        StatusOfSimulation::Paused,
    )
    .await;
    let trials =
        operations::list_trials_of_simulation(&database.execution_database, id_of_simulation)
            .await
            .unwrap();
    assert!(
        trials[..COUNT_OF_TRIAL_SLOTS_TO_OCCUPY]
            .iter()
            .all(|trial| trial.status() == StatusOfTrial::Completed)
    );
    assert_eq!(
        trials[COUNT_OF_TRIAL_SLOTS_TO_OCCUPY].status(),
        StatusOfTrial::Pending
    );

    coordinator.cancel(id_of_simulation).await.unwrap();
    wait_for_status(
        &database.execution_database,
        id_of_simulation,
        StatusOfSimulation::Cancelled,
    )
    .await;
    let trials =
        operations::list_trials_of_simulation(&database.execution_database, id_of_simulation)
            .await
            .unwrap();
    assert!(
        trials[..COUNT_OF_TRIAL_SLOTS_TO_OCCUPY]
            .iter()
            .all(|trial| trial.status() == StatusOfTrial::Completed)
    );
    assert_eq!(
        trials[COUNT_OF_TRIAL_SLOTS_TO_OCCUPY].status(),
        StatusOfTrial::Skipped
    );
    assert!(worker.is_alive());
}
#[tokio::test]
async fn a_trial_failure_during_pause_fails_the_simulation() {
    let (_directory, database, id_of_variant) = database_with_variant().await;
    let id_of_simulation = create_queued_simulation(&database, id_of_variant).await;
    let worker = Arc::new(WorkerForCoordinatorTest::new(
        BehaviorOfTestWorker::ReturnFailureAfterRelease,
    ));
    let coordinator = coordinator_with_worker(&database, Arc::clone(&worker));

    coordinator.start_scheduler();
    worker.wait_for_call(1).await;
    coordinator.pause(id_of_simulation).await.unwrap();
    wait_for_status(
        &database.execution_database,
        id_of_simulation,
        StatusOfSimulation::Pausing,
    )
    .await;
    worker.release();
    wait_for_status(
        &database.execution_database,
        id_of_simulation,
        StatusOfSimulation::Failed,
    )
    .await;

    let trials =
        operations::list_trials_of_simulation(&database.execution_database, id_of_simulation)
            .await
            .unwrap();
    assert_eq!(trials[0].status(), StatusOfTrial::Failed);
    assert!(
        trials[1..]
            .iter()
            .all(|trial| trial.status() == StatusOfTrial::Skipped)
    );
}

#[tokio::test]
async fn a_paused_simulation_does_not_block_the_next_simulation_from_running() {
    let (_directory, database, id_of_variant) = database_with_variant().await;
    let id_of_first_simulation = create_queued_simulation(&database, id_of_variant).await;
    let id_of_second_simulation = create_queued_simulation(&database, id_of_variant).await;
    let workers = Arc::new(Mutex::new(Vec::<Arc<WorkerForCoordinatorTest>>::new()));
    let workers_for_factory = Arc::clone(&workers);
    let factory: Arc<FactoryOfLudiiRuntime> = Arc::new(move || {
        let behavior = if workers_for_factory.lock().unwrap().is_empty() {
            BehaviorOfTestWorker::GateFirstTrial
        } else {
            BehaviorOfTestWorker::Complete
        };
        let worker = Arc::new(WorkerForCoordinatorTest::new(behavior));
        workers_for_factory
            .lock()
            .unwrap()
            .push(Arc::clone(&worker));
        let worker: Arc<dyn WorkerOfLudiiTrialExecution> = worker;
        Ok(worker)
    });
    let coordinator =
        CoordinatorOfSimulations::with_worker_factory(database.execution_database.clone(), factory);

    coordinator.start_scheduler();
    tokio::time::timeout(Duration::from_secs(5), async {
        loop {
            if !workers.lock().unwrap().is_empty() {
                break;
            }
            tokio::task::yield_now().await;
        }
    })
    .await
    .expect("the first simulation worker was not created");
    let first_worker = Arc::clone(&workers.lock().unwrap()[0]);
    first_worker.wait_for_call(1).await;
    coordinator.pause(id_of_first_simulation).await.unwrap();
    first_worker.release();
    wait_for_status(
        &database.execution_database,
        id_of_first_simulation,
        StatusOfSimulation::Paused,
    )
    .await;

    first_worker.wait_for_call(4).await;
    wait_for_status(
        &database.execution_database,
        id_of_second_simulation,
        StatusOfSimulation::Completed,
    )
    .await;
    assert_eq!(
        operations::get_simulation(&database.execution_database, id_of_first_simulation)
            .await
            .unwrap()
            .status(),
        StatusOfSimulation::Paused,
    );

    coordinator.resume(id_of_first_simulation).await.unwrap();
    wait_for_status(
        &database.execution_database,
        id_of_first_simulation,
        StatusOfSimulation::Completed,
    )
    .await;
    let workers = workers.lock().unwrap();
    assert_eq!(
        workers.len(),
        1,
        "live workers are reused across simulations"
    );
    assert_eq!(workers[0].count_of_calls.load(Ordering::SeqCst), 6);
}

#[tokio::test]
async fn resuming_a_paused_simulation_places_it_at_the_fifo_tail() {
    let (_directory, database, id_of_variant) = database_with_variant().await;
    let id_of_first_simulation = create_queued_simulation_with_trial_count(
        &database,
        id_of_variant,
        COUNT_OF_TRIALS_FOR_PAUSE_WITH_PENDING_WORK,
    )
    .await;
    let id_of_second_simulation =
        create_queued_simulation_with_trial_count(&database, id_of_variant, 1).await;
    let id_of_third_simulation =
        create_queued_simulation_with_trial_count(&database, id_of_variant, 1).await;
    let worker = Arc::new(WorkerForCoordinatorTest::new(
        BehaviorOfTestWorker::GateEveryTrial,
    ));
    let coordinator = coordinator_with_worker(&database, Arc::clone(&worker));

    coordinator.start_scheduler();
    worker.wait_for_call(1).await;
    coordinator.pause(id_of_first_simulation).await.unwrap();
    wait_for_status(
        &database.execution_database,
        id_of_first_simulation,
        StatusOfSimulation::Pausing,
    )
    .await;
    worker.release();
    wait_for_status(
        &database.execution_database,
        id_of_first_simulation,
        StatusOfSimulation::Paused,
    )
    .await;
    let trials_of_first_simulation =
        operations::list_trials_of_simulation(&database.execution_database, id_of_first_simulation)
            .await
            .unwrap();
    assert_eq!(
        trials_of_first_simulation[0].status(),
        StatusOfTrial::Completed
    );
    assert_eq!(
        trials_of_first_simulation[1].status(),
        StatusOfTrial::Pending
    );

    // The second simulation owns the single execution lease. The third is still
    // ahead of the resumed first simulation in the waiting queue.
    worker.wait_for_call(2).await;
    wait_for_status(
        &database.execution_database,
        id_of_second_simulation,
        StatusOfSimulation::Running,
    )
    .await;
    coordinator.resume(id_of_first_simulation).await.unwrap();

    let queued = operations::list_queued_simulations_in_workspace(
        &database.execution_database,
        &database.workspace_database,
    )
    .await
    .unwrap();
    assert_eq!(queued.len(), 2);
    assert_eq!(
        queued[0].simulation.simulation.id(),
        &id_of_third_simulation
    );
    assert_eq!(queued[0].queue_position, 1);
    assert_eq!(
        queued[1].simulation.simulation.id(),
        &id_of_first_simulation
    );
    assert_eq!(queued[1].queue_position, 2);

    worker.release();
    wait_for_status(
        &database.execution_database,
        id_of_second_simulation,
        StatusOfSimulation::Completed,
    )
    .await;
    worker.wait_for_call(3).await;
    wait_for_status(
        &database.execution_database,
        id_of_third_simulation,
        StatusOfSimulation::Running,
    )
    .await;
    worker.release();
    wait_for_status(
        &database.execution_database,
        id_of_third_simulation,
        StatusOfSimulation::Completed,
    )
    .await;
    worker.wait_for_call(4).await;
    wait_for_status(
        &database.execution_database,
        id_of_first_simulation,
        StatusOfSimulation::Running,
    )
    .await;
    worker.release();
    wait_for_status(
        &database.execution_database,
        id_of_first_simulation,
        StatusOfSimulation::Completed,
    )
    .await;
}

#[tokio::test]
async fn only_one_simulation_runs_at_a_time_and_the_scheduler_activates_fifo_successors() {
    let (_directory, database, id_of_variant) = database_with_variant().await;
    let id_of_first_simulation = create_queued_simulation(&database, id_of_variant).await;
    let id_of_second_simulation = create_queued_simulation(&database, id_of_variant).await;
    let workers = Arc::new(Mutex::new(Vec::<Arc<WorkerForCoordinatorTest>>::new()));
    let workers_for_factory = Arc::clone(&workers);
    let factory: Arc<FactoryOfLudiiRuntime> = Arc::new(move || {
        let behavior = if workers_for_factory.lock().unwrap().is_empty() {
            BehaviorOfTestWorker::GateFirstTrial
        } else {
            BehaviorOfTestWorker::Complete
        };
        let worker = Arc::new(WorkerForCoordinatorTest::new(behavior));
        workers_for_factory
            .lock()
            .unwrap()
            .push(Arc::clone(&worker));
        let worker: Arc<dyn WorkerOfLudiiTrialExecution> = worker;
        Ok(worker)
    });
    let coordinator =
        CoordinatorOfSimulations::with_worker_factory(database.execution_database.clone(), factory);

    coordinator.start_scheduler();
    tokio::time::timeout(Duration::from_secs(5), async {
        while workers.lock().unwrap().is_empty() {
            tokio::task::yield_now().await;
        }
    })
    .await
    .expect("the first simulation worker was not created");
    let first_worker = Arc::clone(&workers.lock().unwrap()[0]);
    first_worker.wait_for_call(1).await;

    let first = operations::get_simulation(&database.execution_database, id_of_first_simulation)
        .await
        .unwrap();
    let second = operations::get_simulation(&database.execution_database, id_of_second_simulation)
        .await
        .unwrap();
    assert_eq!(first.status(), StatusOfSimulation::Running);
    assert_eq!(second.status(), StatusOfSimulation::Queued);

    first_worker.release();
    wait_for_status(
        &database.execution_database,
        id_of_first_simulation,
        StatusOfSimulation::Completed,
    )
    .await;
    wait_for_status(
        &database.execution_database,
        id_of_second_simulation,
        StatusOfSimulation::Completed,
    )
    .await;

    {
        let workers = workers.lock().unwrap();
        assert_eq!(workers.len(), 1);
        assert_eq!(workers[0].count_of_calls.load(Ordering::SeqCst), 6);
    }
    let queue_status = operations::get_simulation_queue_status(&database.execution_database)
        .await
        .unwrap();
    assert_eq!(queue_status.id_of_active_simulation, None);
    assert_eq!(queue_status.count_of_queued_simulations, 0);
}

#[tokio::test]
async fn pause_takes_effect_between_trials_and_resume_continues_pending_trials() {
    let (_directory, database, id_of_variant) = database_with_variant().await;
    let id_of_simulation = create_queued_simulation(&database, id_of_variant).await;
    let workers = Arc::new(Mutex::new(Vec::<Arc<WorkerForCoordinatorTest>>::new()));
    let workers_for_factory = Arc::clone(&workers);
    let factory: Arc<FactoryOfLudiiRuntime> = Arc::new(move || {
        let behavior = if workers_for_factory.lock().unwrap().is_empty() {
            BehaviorOfTestWorker::GateFirstTrial
        } else {
            BehaviorOfTestWorker::Complete
        };
        let worker = Arc::new(WorkerForCoordinatorTest::new(behavior));
        workers_for_factory
            .lock()
            .unwrap()
            .push(Arc::clone(&worker));
        let worker: Arc<dyn WorkerOfLudiiTrialExecution> = worker;
        Ok(worker)
    });
    let coordinator =
        CoordinatorOfSimulations::with_worker_factory(database.execution_database.clone(), factory);

    coordinator.start_scheduler();
    tokio::time::timeout(Duration::from_secs(5), async {
        while workers.lock().unwrap().is_empty() {
            tokio::task::yield_now().await;
        }
    })
    .await
    .expect("the simulation worker was not created");
    let first_worker = Arc::clone(&workers.lock().unwrap()[0]);
    first_worker.wait_for_call(1).await;
    coordinator.pause(id_of_simulation).await.unwrap();
    first_worker.release();
    wait_for_status(
        &database.execution_database,
        id_of_simulation,
        StatusOfSimulation::Paused,
    )
    .await;

    let paused_trials =
        operations::list_trials_of_simulation(&database.execution_database, id_of_simulation)
            .await
            .unwrap();
    assert_eq!(paused_trials[0].status(), StatusOfTrial::Completed);
    assert!(
        paused_trials[1..]
            .iter()
            .all(|trial| trial.status() == StatusOfTrial::Pending)
    );
    assert_eq!(first_worker.count_of_calls.load(Ordering::SeqCst), 1);

    coordinator.resume(id_of_simulation).await.unwrap();
    wait_for_status(
        &database.execution_database,
        id_of_simulation,
        StatusOfSimulation::Completed,
    )
    .await;
    let workers = workers.lock().unwrap();
    assert_eq!(workers.len(), 1);
    assert_eq!(workers[0].count_of_calls.load(Ordering::SeqCst), 3);
}

#[tokio::test]
async fn application_shutdown_pauses_active_simulation_and_preserves_queue() {
    let (_directory, database, id_of_variant) =
        database_with_variant_using_source(SOURCE_OF_REVIEWED_TIC_TAC_TOE).await;
    let id_of_simulation = create_queued_shareable_simulation(&database, id_of_variant).await;
    let id_of_queued_simulation =
        create_queued_shareable_simulation(&database, id_of_variant).await;
    let workers = Arc::new(Mutex::new(Vec::<Arc<WorkerForCoordinatorTest>>::new()));
    let workers_for_factory = Arc::clone(&workers);
    let factory: Arc<FactoryOfLudiiRuntime> = Arc::new(move || {
        let worker = Arc::new(WorkerForCoordinatorTest::new(
            BehaviorOfTestWorker::GateEveryTrial,
        ));
        workers_for_factory
            .lock()
            .unwrap()
            .push(Arc::clone(&worker));
        let worker: Arc<dyn WorkerOfLudiiTrialExecution> = worker;
        Ok(worker)
    });
    let coordinator = CoordinatorOfSimulations::with_trial_slot_capacity(
        database.execution_database.clone(),
        factory,
        2,
        crate::infrastructure::database_changes::PublisherOfDatabaseChanges::without_application(),
        None,
    );

    coordinator.start_scheduler();
    let worker = tokio::time::timeout(Duration::from_secs(5), async {
        loop {
            if let Some(worker) = workers.lock().unwrap().first().cloned() {
                break worker;
            }
            tokio::task::yield_now().await;
        }
    })
    .await
    .expect("the runtime was not started");
    worker.wait_for_call(2).await;

    let coordinator_for_shutdown = coordinator.clone();
    let shutdown_task = tokio::spawn(async move {
        coordinator_for_shutdown.shutdown_all().await;
    });
    wait_for_status(
        &database.execution_database,
        id_of_simulation,
        StatusOfSimulation::Pausing,
    )
    .await;
    worker.release_call(1);
    worker.release_call(2);
    shutdown_task.await.unwrap();

    // shutdown_all joins the scheduler after active trial RPCs have returned,
    // their results have been persisted, and the simulation has reached Paused.
    let simulation = operations::get_simulation(&database.execution_database, id_of_simulation)
        .await
        .unwrap();
    assert_eq!(simulation.status(), StatusOfSimulation::Paused);
    let trials =
        operations::list_trials_of_simulation(&database.execution_database, id_of_simulation)
            .await
            .unwrap();
    assert_eq!(trials[0].status(), StatusOfTrial::Completed);
    assert_eq!(trials[1].status(), StatusOfTrial::Completed);
    assert_eq!(trials[2].status(), StatusOfTrial::Pending);
    assert!(!worker.is_alive());
    assert_eq!(
        operations::get_simulation(&database.execution_database, id_of_queued_simulation)
            .await
            .unwrap()
            .status(),
        StatusOfSimulation::Queued,
        "application shutdown must preserve simulations that never acquired the execution lease",
    );
    let queue_status = operations::get_simulation_queue_status(&database.execution_database)
        .await
        .unwrap();
    assert_eq!(queue_status.id_of_active_simulation, None);
    assert_eq!(queue_status.count_of_queued_simulations, 1);
}
#[tokio::test]
async fn worker_execution_failure_fails_the_simulation_and_skips_pending_trials() {
    let (_directory, database, id_of_variant) = database_with_variant().await;
    let id_of_simulation = create_queued_simulation(&database, id_of_variant).await;
    let worker = Arc::new(WorkerForCoordinatorTest::new(
        BehaviorOfTestWorker::FailFirstTrial,
    ));
    let coordinator = coordinator_with_worker(&database, Arc::clone(&worker));

    coordinator.start_scheduler();
    wait_for_status(
        &database.execution_database,
        id_of_simulation,
        StatusOfSimulation::Failed,
    )
    .await;

    let trials =
        operations::list_trials_of_simulation(&database.execution_database, id_of_simulation)
            .await
            .unwrap();
    assert_eq!(trials[0].status(), StatusOfTrial::Failed);
    assert!(
        trials[1..]
            .iter()
            .all(|trial| trial.status() == StatusOfTrial::Skipped)
    );
}

#[tokio::test]
async fn worker_transport_failure_fails_the_active_trial_and_skips_pending_trials() {
    let (_directory, database, id_of_variant) = database_with_variant().await;
    let id_of_simulation = create_queued_simulation(&database, id_of_variant).await;
    let worker = Arc::new(WorkerForCoordinatorTest::new(
        BehaviorOfTestWorker::TransportFailure,
    ));
    let coordinator = coordinator_with_worker(&database, Arc::clone(&worker));

    coordinator.start_scheduler();
    wait_for_status(
        &database.execution_database,
        id_of_simulation,
        StatusOfSimulation::Failed,
    )
    .await;

    let trials =
        operations::list_trials_of_simulation(&database.execution_database, id_of_simulation)
            .await
            .unwrap();
    assert_eq!(worker.count_of_calls.load(Ordering::SeqCst), 1);
    assert_eq!(trials[0].status(), StatusOfTrial::Failed);
    assert!(
        trials[1..]
            .iter()
            .all(|trial| trial.status() == StatusOfTrial::Skipped)
    );
}

#[tokio::test]
async fn a_transport_failed_runtime_generation_is_restarted_for_later_queued_work() {
    let (_directory, database, id_of_variant) = database_with_variant().await;
    let id_of_first_simulation = create_queued_simulation(&database, id_of_variant).await;
    let id_of_second_simulation = create_queued_simulation(&database, id_of_variant).await;
    let worker = Arc::new(WorkerForCoordinatorTest::new(
        BehaviorOfTestWorker::TransportFailureThenComplete,
    ));
    let coordinator = coordinator_with_worker(&database, Arc::clone(&worker));

    coordinator.start_scheduler();
    wait_for_status(
        &database.execution_database,
        id_of_first_simulation,
        StatusOfSimulation::Failed,
    )
    .await;
    wait_for_status(
        &database.execution_database,
        id_of_second_simulation,
        StatusOfSimulation::Completed,
    )
    .await;

    let id_of_failed_generation =
        runtime_instance_id_for_trial(&database.execution_database, id_of_first_simulation, 1)
            .await
            .expect("the failed Attempt must retain its original runtime generation");
    let id_of_replacement_generation =
        runtime_instance_id_for_trial(&database.execution_database, id_of_second_simulation, 1)
            .await
            .expect("later work must run on a replacement runtime generation");
    assert_ne!(id_of_failed_generation, id_of_replacement_generation);
    assert_eq!(worker.runtime_generation.load(Ordering::SeqCst), 1);
    assert_eq!(worker.count_of_calls.load(Ordering::SeqCst), 4);
    assert!(
        worker.is_alive(),
        "the replacement generation remains alive"
    );
}

#[tokio::test]
async fn worker_startup_failure_fails_the_simulation_without_running_a_trial() {
    let (_directory, database, id_of_variant) = database_with_variant().await;
    let id_of_simulation = create_queued_simulation(&database, id_of_variant).await;
    let factory: Arc<FactoryOfLudiiRuntime> =
        Arc::new(|| Err("Java runtime unavailable".to_owned()));
    let coordinator =
        CoordinatorOfSimulations::with_worker_factory(database.execution_database.clone(), factory);

    coordinator.start_scheduler();
    wait_for_status(
        &database.execution_database,
        id_of_simulation,
        StatusOfSimulation::Failed,
    )
    .await;

    let trials =
        operations::list_trials_of_simulation(&database.execution_database, id_of_simulation)
            .await
            .unwrap();
    assert!(
        trials
            .iter()
            .all(|trial| trial.status() == StatusOfTrial::Skipped)
    );
}

#[tokio::test]
async fn a_failed_simulation_releases_the_lease_and_the_scheduler_runs_the_next_queued_simulation()
{
    let (_directory, database, id_of_variant) = database_with_variant().await;
    let id_of_first_simulation = create_queued_simulation(&database, id_of_variant).await;
    let id_of_second_simulation = create_queued_simulation(&database, id_of_variant).await;
    let workers = Arc::new(Mutex::new(Vec::<Arc<WorkerForCoordinatorTest>>::new()));
    let workers_for_factory = Arc::clone(&workers);
    let count_of_created_workers = Arc::new(AtomicUsize::new(0));
    let count_for_factory = Arc::clone(&count_of_created_workers);
    let factory: Arc<FactoryOfLudiiRuntime> = Arc::new(move || {
        let index = count_for_factory.fetch_add(1, Ordering::SeqCst);
        let behavior = if index == 0 {
            BehaviorOfTestWorker::FailFirstTrial
        } else {
            BehaviorOfTestWorker::Complete
        };
        let worker = Arc::new(WorkerForCoordinatorTest::new(behavior));
        workers_for_factory
            .lock()
            .unwrap()
            .push(Arc::clone(&worker));
        let worker: Arc<dyn WorkerOfLudiiTrialExecution> = worker;
        Ok(worker)
    });
    let coordinator =
        CoordinatorOfSimulations::with_worker_factory(database.execution_database.clone(), factory);

    coordinator.start_scheduler();
    wait_for_status(
        &database.execution_database,
        id_of_first_simulation,
        StatusOfSimulation::Failed,
    )
    .await;
    wait_for_status(
        &database.execution_database,
        id_of_second_simulation,
        StatusOfSimulation::Completed,
    )
    .await;

    assert_eq!(count_of_created_workers.load(Ordering::SeqCst), 1);
    assert_eq!(
        workers.lock().unwrap()[0]
            .count_of_calls
            .load(Ordering::SeqCst),
        4
    );
    let queue_status = operations::get_simulation_queue_status(&database.execution_database)
        .await
        .unwrap();
    assert_eq!(queue_status.id_of_active_simulation, None);
    assert_eq!(queue_status.count_of_queued_simulations, 0);
}

#[tokio::test]
async fn startup_recovery_releases_an_interrupted_lease_before_the_scheduler_resumes_the_queue() {
    let (_directory, database, id_of_variant) = database_with_variant().await;
    let id_of_interrupted_simulation = create_queued_simulation(&database, id_of_variant).await;
    let id_of_queued_simulation = create_queued_simulation(&database, id_of_variant).await;
    operations::transition_simulation(
        &database.execution_database,
        id_of_interrupted_simulation,
        EventOfSimulationLifecycle::Start,
        None,
    )
    .await
    .unwrap();
    operations::claim_trial_for_test(
        &database.execution_database,
        id_of_interrupted_simulation,
        1,
        "test-worker",
    )
    .await
    .unwrap();

    let worker = Arc::new(WorkerForCoordinatorTest::new(
        BehaviorOfTestWorker::Complete,
    ));
    let coordinator = coordinator_with_worker(&database, worker);
    coordinator.recover_interrupted().await.unwrap();
    coordinator.start_scheduler();

    wait_for_status(
        &database.execution_database,
        id_of_interrupted_simulation,
        StatusOfSimulation::Failed,
    )
    .await;
    wait_for_status(
        &database.execution_database,
        id_of_queued_simulation,
        StatusOfSimulation::Completed,
    )
    .await;

    let queue_status = operations::get_simulation_queue_status(&database.execution_database)
        .await
        .unwrap();
    assert_eq!(queue_status.id_of_active_simulation, None);
    assert_eq!(queue_status.count_of_queued_simulations, 0);
}

#[tokio::test]
async fn startup_recovery_preserves_paused_simulations_until_the_user_resumes_them() {
    let (_directory, database, id_of_variant) = database_with_variant().await;
    let id_of_paused_simulation = create_queued_simulation(&database, id_of_variant).await;
    let id_of_queued_simulation = create_queued_simulation(&database, id_of_variant).await;

    operations::transition_simulation(
        &database.execution_database,
        id_of_paused_simulation,
        EventOfSimulationLifecycle::Start,
        None,
    )
    .await
    .unwrap();
    operations::transition_simulation(
        &database.execution_database,
        id_of_paused_simulation,
        EventOfSimulationLifecycle::RequestPause,
        None,
    )
    .await
    .unwrap();
    operations::transition_simulation(
        &database.execution_database,
        id_of_paused_simulation,
        EventOfSimulationLifecycle::AcknowledgePause,
        None,
    )
    .await
    .unwrap();

    let worker = Arc::new(WorkerForCoordinatorTest::new(
        BehaviorOfTestWorker::Complete,
    ));
    let coordinator = coordinator_with_worker(&database, worker);
    coordinator.recover_interrupted().await.unwrap();
    coordinator.start_scheduler();

    wait_for_status(
        &database.execution_database,
        id_of_queued_simulation,
        StatusOfSimulation::Completed,
    )
    .await;
    assert_eq!(
        operations::get_simulation(&database.execution_database, id_of_paused_simulation)
            .await
            .unwrap()
            .status(),
        StatusOfSimulation::Paused,
    );
    assert_eq!(
        operations::get_simulation_queue_status(&database.execution_database)
            .await
            .unwrap()
            .count_of_queued_simulations,
        0,
    );
}

#[tokio::test]
async fn startup_recovery_marks_interrupted_execution_failed_and_skips_pending_trials() {
    let (_directory, database, id_of_variant) = database_with_variant().await;
    let id_of_simulation = create_queued_simulation(&database, id_of_variant).await;
    operations::transition_simulation(
        &database.execution_database,
        id_of_simulation,
        EventOfSimulationLifecycle::Start,
        None,
    )
    .await
    .unwrap();
    operations::claim_trial_for_test(
        &database.execution_database,
        id_of_simulation,
        1,
        "interrupted-runtime-1",
    )
    .await
    .unwrap();
    operations::claim_trial_for_test(
        &database.execution_database,
        id_of_simulation,
        2,
        "interrupted-runtime-2",
    )
    .await
    .unwrap();
    let factory: Arc<FactoryOfLudiiRuntime> =
        Arc::new(|| Err("unused test worker factory".to_owned()));
    let coordinator =
        CoordinatorOfSimulations::with_worker_factory(database.execution_database.clone(), factory);

    coordinator.recover_interrupted().await.unwrap();

    let simulation = operations::get_simulation(&database.execution_database, id_of_simulation)
        .await
        .unwrap();
    let trials =
        operations::list_trials_of_simulation(&database.execution_database, id_of_simulation)
            .await
            .unwrap();
    assert_eq!(simulation.status(), StatusOfSimulation::Failed);
    assert_eq!(trials[0].status(), StatusOfTrial::Failed);
    assert_eq!(
        runtime_instance_id_for_trial(&database.execution_database, id_of_simulation, 1)
            .await
            .as_deref(),
        Some("interrupted-runtime-1")
    );
    assert_eq!(trials[1].status(), StatusOfTrial::Failed);
    assert_eq!(
        runtime_instance_id_for_trial(&database.execution_database, id_of_simulation, 2)
            .await
            .as_deref(),
        Some("interrupted-runtime-2")
    );
    assert_eq!(trials[2].status(), StatusOfTrial::Skipped);
    let interrupted_attempts = sqlx::query_scalar::<_, i64>(
        "SELECT COUNT(*) FROM trial_attempts \
         WHERE status = 'interrupted' AND failure_code = 'process_interrupted'",
    )
    .fetch_one(&database.execution_database)
    .await
    .unwrap();
    assert_eq!(interrupted_attempts, 2);
}

#[tokio::test]
async fn startup_recovery_fails_an_interrupted_pause_without_retrying_active_trials() {
    let (_directory, database, id_of_variant) = database_with_variant().await;
    let id_of_simulation = create_queued_simulation(&database, id_of_variant).await;
    operations::transition_simulation(
        &database.execution_database,
        id_of_simulation,
        EventOfSimulationLifecycle::Start,
        None,
    )
    .await
    .unwrap();
    operations::claim_trial_for_test(
        &database.execution_database,
        id_of_simulation,
        1,
        "interrupted-runtime-1",
    )
    .await
    .unwrap();
    operations::claim_trial_for_test(
        &database.execution_database,
        id_of_simulation,
        2,
        "interrupted-runtime-2",
    )
    .await
    .unwrap();
    operations::transition_simulation(
        &database.execution_database,
        id_of_simulation,
        EventOfSimulationLifecycle::RequestPause,
        None,
    )
    .await
    .unwrap();
    let factory: Arc<FactoryOfLudiiRuntime> =
        Arc::new(|| Err("unused test worker factory".to_owned()));
    let coordinator =
        CoordinatorOfSimulations::with_worker_factory(database.execution_database.clone(), factory);

    coordinator.recover_interrupted().await.unwrap();

    let simulation = operations::get_simulation(&database.execution_database, id_of_simulation)
        .await
        .unwrap();
    let trials =
        operations::list_trials_of_simulation(&database.execution_database, id_of_simulation)
            .await
            .unwrap();
    assert_eq!(simulation.status(), StatusOfSimulation::Failed);
    assert_eq!(trials[0].status(), StatusOfTrial::Failed);
    assert_eq!(trials[1].status(), StatusOfTrial::Failed);
    assert_eq!(trials[2].status(), StatusOfTrial::Skipped);
}

#[tokio::test]
async fn dispatcher_uses_eight_resource_admitted_slots_on_one_runtime() {
    let (_directory, database, id_of_variant) =
        database_with_variant_using_source(SOURCE_OF_REVIEWED_TIC_TAC_TOE).await;
    let id_of_simulation =
        create_queued_shareable_simulation_with_trial_count(&database, id_of_variant, 8).await;
    let worker = Arc::new(WorkerForCoordinatorTest::new(
        BehaviorOfTestWorker::GateEveryTrial,
    ));
    let worker_for_factory: Arc<dyn WorkerOfLudiiTrialExecution> = worker.clone();
    let factory: Arc<FactoryOfLudiiRuntime> = Arc::new(move || Ok(Arc::clone(&worker_for_factory)));
    let coordinator = CoordinatorOfSimulations::with_trial_slot_capacity(
        database.execution_database.clone(),
        factory,
        8,
        crate::infrastructure::database_changes::PublisherOfDatabaseChanges::without_application(),
        None,
    );

    coordinator.start_scheduler();
    worker.wait_for_call(8).await;
    let running_trials = tokio::time::timeout(Duration::from_secs(5), async {
        loop {
            let trials = operations::list_trials_of_simulation(
                &database.execution_database,
                id_of_simulation,
            )
            .await
            .unwrap();
            let running_trials = trials
                .iter()
                .filter(|trial| trial.status() == StatusOfTrial::Running)
                .count();
            if running_trials == 8 {
                break trials;
            }
            tokio::task::yield_now().await;
        }
    })
    .await
    .expect("the dispatcher did not claim all eight verified Random/Random trials");
    assert_eq!(
        running_trials
            .iter()
            .filter(|trial| trial.status() == StatusOfTrial::Running)
            .count(),
        8,
    );

    let id_of_runtime_instance =
        runtime_instance_id_for_trial(&database.execution_database, id_of_simulation, 1)
            .await
            .expect("the first Attempt should identify the shared runtime generation");
    let runtime_ids = sqlx::query_scalar::<_, String>(
        "SELECT DISTINCT runtime_instance_id FROM trial_attempts \
         WHERE id_of_trial IN (SELECT id FROM trials_of_simulation WHERE id_of_simulation = ?)",
    )
    .bind(id_of_simulation.to_string())
    .fetch_all(&database.execution_database)
    .await
    .unwrap();
    assert_eq!(
        runtime_ids.as_slice(),
        std::slice::from_ref(&id_of_runtime_instance),
    );
    assert_eq!(coordinator.trial_slot_occupancy(), (8, 8));

    worker.release_calls(8);
    wait_for_status(
        &database.execution_database,
        id_of_simulation,
        StatusOfSimulation::Completed,
    )
    .await;
    assert_eq!(coordinator.trial_slot_occupancy(), (0, 8));
}

#[tokio::test]
async fn dispatcher_runs_shareable_trials_on_two_slots_of_one_runtime() {
    let (_directory, database, id_of_variant) =
        database_with_variant_using_source(SOURCE_OF_REVIEWED_TIC_TAC_TOE).await;
    let id_of_simulation = create_queued_shareable_simulation(&database, id_of_variant).await;
    let worker = Arc::new(WorkerForCoordinatorTest::new(
        BehaviorOfTestWorker::GateEveryTrial,
    ));
    let worker_for_factory: Arc<dyn WorkerOfLudiiTrialExecution> = worker.clone();
    let factory: Arc<FactoryOfLudiiRuntime> = Arc::new(move || Ok(Arc::clone(&worker_for_factory)));
    let coordinator = CoordinatorOfSimulations::with_trial_slot_capacity(
        database.execution_database.clone(),
        factory,
        2,
        crate::infrastructure::database_changes::PublisherOfDatabaseChanges::without_application(),
        None,
    );

    coordinator.start_scheduler();
    worker.wait_for_call(2).await;
    let trials_with_two_requests_in_flight = tokio::time::timeout(Duration::from_secs(5), async {
        loop {
            let trials = operations::list_trials_of_simulation(
                &database.execution_database,
                id_of_simulation,
            )
            .await
            .unwrap();
            let running_trials = trials
                .iter()
                .filter(|trial| trial.status() == StatusOfTrial::Running)
                .collect::<Vec<_>>();
            if running_trials.len() == 2 {
                break trials;
            }
            tokio::task::yield_now().await;
        }
    })
    .await
    .expect("two same-JVM trial requests were not in flight concurrently");
    assert_eq!(
        trials_with_two_requests_in_flight
            .iter()
            .filter(|trial| trial.status() == StatusOfTrial::Running)
            .count(),
        2,
    );

    let id_of_runtime_instance =
        runtime_instance_id_for_trial(&database.execution_database, id_of_simulation, 1)
            .await
            .expect("the first running Attempt should have a runtime generation owner");
    assert_eq!(
        runtime_instance_id_for_trial(&database.execution_database, id_of_simulation, 2)
            .await
            .as_deref(),
        Some(id_of_runtime_instance.as_str()),
        "both concurrent trials must be multiplexed through one runtime generation",
    );
    assert_eq!(coordinator.execution_slot_capacity(), 2);
    assert_eq!(worker.count_of_calls.load(Ordering::SeqCst), 2);

    for expected_completed_trials in 1..=3 {
        worker.release();
        tokio::time::timeout(Duration::from_secs(5), async {
            loop {
                let trials = operations::list_trials_of_simulation(
                    &database.execution_database,
                    id_of_simulation,
                )
                .await
                .unwrap();
                let completed_trials = trials
                    .iter()
                    .filter(|trial| trial.status() == StatusOfTrial::Completed)
                    .count();
                if completed_trials >= expected_completed_trials {
                    break;
                }
                tokio::task::yield_now().await;
            }
        })
        .await
        .expect("the released same-JVM trial did not persist its result");
    }

    wait_for_status(
        &database.execution_database,
        id_of_simulation,
        StatusOfSimulation::Completed,
    )
    .await;
    let completed_trials =
        operations::list_trials_of_simulation(&database.execution_database, id_of_simulation)
            .await
            .unwrap();
    assert!(
        completed_trials
            .iter()
            .all(|trial| trial.status() == StatusOfTrial::Completed)
    );
    let distinct_runtime_count = sqlx::query_scalar::<_, i64>(
        "SELECT COUNT(DISTINCT runtime_instance_id) FROM trial_attempts \
         WHERE id_of_trial IN (SELECT id FROM trials_of_simulation WHERE id_of_simulation = ?)",
    )
    .bind(id_of_simulation.to_string())
    .fetch_one(&database.execution_database)
    .await
    .unwrap();
    assert_eq!(distinct_runtime_count, 1);
    assert_eq!(worker.count_of_calls.load(Ordering::SeqCst), 3);
    coordinator.shutdown_all().await;
}

#[tokio::test]
async fn dispatcher_drains_active_trials_and_waits_for_memory_recovery_before_new_claims() {
    let (_directory, database, id_of_variant) = database_with_variant().await;
    let id_of_simulation =
        create_queued_simulation_with_trial_count(&database, id_of_variant, 3).await;
    let worker = Arc::new(WorkerForCoordinatorTest::new(
        BehaviorOfTestWorker::GateFirstTrial,
    ));
    let worker_for_factory: Arc<dyn WorkerOfLudiiTrialExecution> = worker.clone();
    let factory: Arc<FactoryOfLudiiRuntime> = Arc::new(move || Ok(Arc::clone(&worker_for_factory)));
    let mut coordinator = CoordinatorOfSimulations::with_trial_slot_capacity(
        database.execution_database.clone(),
        factory,
        1,
        crate::infrastructure::database_changes::PublisherOfDatabaseChanges::without_application(),
        None,
    );

    const SYSTEM_APPLICATION_RESERVE_BYTES: u64 = 2 * 1_073_741_824;
    const RECOVERY_MARGIN_BYTES: u64 = 512 * 1_073_741_824;
    const RECOVERY_THRESHOLD_BYTES: u64 = SYSTEM_APPLICATION_RESERVE_BYTES + RECOVERY_MARGIN_BYTES;
    coordinator.memory_safety_admission = PolicyOfMemorySafetyAdmission::new(
        coordinator.execution_slot_capacity(),
        Some(SYSTEM_APPLICATION_RESERVE_BYTES),
        Some(512 * 1_073_741_824),
    );

    coordinator.start_scheduler();
    worker.wait_for_call(1).await;
    assert_eq!(
        coordinator.effective_execution_slot_capacity(),
        coordinator.execution_slot_capacity()
    );

    // Confirmed pressure closes future admission but does not cancel the running trial.
    coordinator.observe_available_memory_for_admission(Some(1));
    coordinator.observe_available_memory_for_admission(Some(1));
    assert_eq!(coordinator.effective_execution_slot_capacity(), 0);
    let running_trials =
        operations::list_trials_of_simulation(&database.execution_database, id_of_simulation)
            .await
            .unwrap();
    assert_eq!(
        running_trials
            .iter()
            .filter(|trial| trial.status() == StatusOfTrial::Running)
            .count(),
        1
    );

    worker.release();
    tokio::time::timeout(Duration::from_secs(5), async {
        loop {
            let trials = operations::list_trials_of_simulation(
                &database.execution_database,
                id_of_simulation,
            )
            .await
            .unwrap();
            if trials[0].status() == StatusOfTrial::Completed {
                break;
            }
            tokio::task::yield_now().await;
        }
    })
    .await
    .expect("the in-flight trial should finish while new admission is closed");

    tokio::time::sleep(Duration::from_millis(50)).await;
    assert_eq!(worker.count_of_calls.load(Ordering::SeqCst), 1);

    // Three healthy samples reopen one slot, waking the dispatcher without polling.
    for _ in 0..3 {
        coordinator.observe_available_memory_for_admission(Some(RECOVERY_THRESHOLD_BYTES));
    }
    assert_eq!(coordinator.effective_execution_slot_capacity(), 1);
    wait_for_status(
        &database.execution_database,
        id_of_simulation,
        StatusOfSimulation::Completed,
    )
    .await;

    let trials =
        operations::list_trials_of_simulation(&database.execution_database, id_of_simulation)
            .await
            .unwrap();
    assert_eq!(trials.len(), 3);
    assert!(
        trials
            .iter()
            .all(|trial| trial.status() == StatusOfTrial::Completed)
    );
    assert_eq!(worker.count_of_calls.load(Ordering::SeqCst), 3);
    coordinator.shutdown_all().await;
}

#[tokio::test]
async fn application_project_cleanup_removes_workspace_and_execution_records() {
    let (_directory, database, id_of_variant) = database_with_variant().await;
    let id_of_project = "00000000-0000-4000-8000-000000000001"
        .parse::<IdOfProject>()
        .unwrap();
    let id_of_simulation = create_queued_simulation(&database, id_of_variant).await;
    let coordinator = coordinator_with_worker(
        &database,
        Arc::new(WorkerForCoordinatorTest::new(
            BehaviorOfTestWorker::Complete,
        )),
    );
    let state = state_of_app_for_cleanup(&database);
    workspace_execution_cleanup::delete_project(&state, &coordinator, id_of_project)
        .await
        .unwrap();
    // A repeated request is rejected as not-found and must not recreate or alter execution data.
    assert!(
        workspace_execution_cleanup::delete_project(&state, &coordinator, id_of_project)
            .await
            .is_err()
    );

    let count_of_projects =
        sqlx::query_scalar::<_, i64>("SELECT COUNT(*) FROM projects WHERE id = ?")
            .bind(id_of_project.to_string())
            .fetch_one(&database.workspace_database)
            .await
            .unwrap();
    let count_of_simulations =
        sqlx::query_scalar::<_, i64>("SELECT COUNT(*) FROM simulations WHERE id = ?")
            .bind(id_of_simulation.to_string())
            .fetch_one(&database.execution_database)
            .await
            .unwrap();

    assert_eq!(count_of_projects, 0);
    assert_eq!(count_of_simulations, 0);
}

#[tokio::test]
async fn application_project_cleanup_drains_active_trials_before_deleting_workspace() {
    let (_directory, database, _id_of_variant) = database_with_variant().await;
    let id_of_project = "00000000-0000-4000-8000-000000000001"
        .parse::<IdOfProject>()
        .unwrap();
    let id_of_simulation = create_queued_simulation(&database, _id_of_variant).await;
    let worker = Arc::new(WorkerForCoordinatorTest::new(
        BehaviorOfTestWorker::GateFirstTrial,
    ));
    let coordinator = coordinator_with_worker(&database, Arc::clone(&worker));
    coordinator.start_scheduler();
    worker.wait_for_call(1).await;

    let state = state_of_app_for_cleanup(&database);
    let coordinator_for_cleanup = coordinator.clone();
    let cleanup = tokio::spawn(async move {
        workspace_execution_cleanup::delete_project(&state, &coordinator_for_cleanup, id_of_project)
            .await
    });

    wait_for_status(
        &database.execution_database,
        id_of_simulation,
        StatusOfSimulation::Pausing,
    )
    .await;
    worker.release();
    tokio::time::timeout(Duration::from_secs(5), cleanup)
        .await
        .expect("application cleanup did not finish after the active Trial drained")
        .unwrap()
        .unwrap();

    let count_of_projects =
        sqlx::query_scalar::<_, i64>("SELECT COUNT(*) FROM projects WHERE id = ?")
            .bind(id_of_project.to_string())
            .fetch_one(&database.workspace_database)
            .await
            .unwrap();
    let count_of_simulations =
        sqlx::query_scalar::<_, i64>("SELECT COUNT(*) FROM simulations WHERE id = ?")
            .bind(id_of_simulation.to_string())
            .fetch_one(&database.execution_database)
            .await
            .unwrap();
    assert_eq!(count_of_projects, 0);
    assert_eq!(count_of_simulations, 0);
    assert_eq!(worker.count_of_calls.load(Ordering::SeqCst), 1);
    coordinator.shutdown_all().await;
}

#[tokio::test]
async fn application_project_cleanup_preserves_workspace_when_execution_cleanup_fails() {
    let (_directory, database, _id_of_variant) = database_with_variant().await;
    let id_of_project = "00000000-0000-4000-8000-000000000001"
        .parse::<IdOfProject>()
        .unwrap();
    let coordinator = coordinator_with_worker(
        &database,
        Arc::new(WorkerForCoordinatorTest::new(
            BehaviorOfTestWorker::Complete,
        )),
    );
    let state = state_of_app_for_cleanup(&database);
    // Closing the execution pool makes the coordinator's first cleanup query fail while the
    // workspace database remains available for checking that its Project was not deleted.
    database.execution_database.close().await;
    let result =
        workspace_execution_cleanup::delete_project(&state, &coordinator, id_of_project).await;
    assert!(matches!(
        result,
        Err(ErrorOfWorkspaceExecutionCleanup::Execution(_))
    ));

    let count_of_projects =
        sqlx::query_scalar::<_, i64>("SELECT COUNT(*) FROM projects WHERE id = ?")
            .bind(id_of_project.to_string())
            .fetch_one(&database.workspace_database)
            .await
            .unwrap();
    assert_eq!(count_of_projects, 1);
}

#[tokio::test]
async fn application_prototype_cleanup_removes_variant_and_execution_history() {
    let (_directory, database, id_of_variant) = database_with_variant().await;
    let id_of_project = "00000000-0000-4000-8000-000000000001"
        .parse::<IdOfProject>()
        .unwrap();
    let id_of_prototype = prototype_id_for_cleanup(&database.workspace_database).await;
    let id_of_simulation = create_queued_simulation(&database, id_of_variant).await;
    let coordinator = coordinator_with_worker(
        &database,
        Arc::new(WorkerForCoordinatorTest::new(
            BehaviorOfTestWorker::Complete,
        )),
    );
    let state = state_of_app_for_cleanup(&database);

    workspace_execution_cleanup::delete_prototype(
        &state,
        &coordinator,
        id_of_project,
        id_of_prototype,
    )
    .await
    .unwrap();

    let count_of_prototypes =
        sqlx::query_scalar::<_, i64>("SELECT COUNT(*) FROM prototypes WHERE id = ?")
            .bind(id_of_prototype.to_string())
            .fetch_one(&database.workspace_database)
            .await
            .unwrap();
    let count_of_variants =
        sqlx::query_scalar::<_, i64>("SELECT COUNT(*) FROM variants_of_prototype WHERE id = ?")
            .bind(id_of_variant.to_string())
            .fetch_one(&database.workspace_database)
            .await
            .unwrap();
    let count_of_simulations =
        sqlx::query_scalar::<_, i64>("SELECT COUNT(*) FROM simulations WHERE id = ?")
            .bind(id_of_simulation.to_string())
            .fetch_one(&database.execution_database)
            .await
            .unwrap();

    assert_eq!(count_of_prototypes, 0);
    assert_eq!(count_of_variants, 0);
    assert_eq!(count_of_simulations, 0);
}

#[tokio::test]
async fn application_variant_cleanup_removes_its_execution_history() {
    let (_directory, database, id_of_variant) = database_with_variant().await;
    let id_of_prototype = prototype_id_for_cleanup(&database.workspace_database).await;
    let id_of_simulation = create_queued_simulation(&database, id_of_variant).await;
    let coordinator = coordinator_with_worker(
        &database,
        Arc::new(WorkerForCoordinatorTest::new(
            BehaviorOfTestWorker::Complete,
        )),
    );
    let state = state_of_app_for_cleanup(&database);

    workspace_execution_cleanup::delete_variant(
        &state,
        &coordinator,
        id_of_prototype,
        id_of_variant,
    )
    .await
    .unwrap();

    let count_of_variants =
        sqlx::query_scalar::<_, i64>("SELECT COUNT(*) FROM variants_of_prototype WHERE id = ?")
            .bind(id_of_variant.to_string())
            .fetch_one(&database.workspace_database)
            .await
            .unwrap();
    let count_of_simulations =
        sqlx::query_scalar::<_, i64>("SELECT COUNT(*) FROM simulations WHERE id = ?")
            .bind(id_of_simulation.to_string())
            .fetch_one(&database.execution_database)
            .await
            .unwrap();

    assert_eq!(count_of_variants, 0);
    assert_eq!(count_of_simulations, 0);
}

#[tokio::test]
async fn application_cleanup_waits_for_the_shared_snapshot_lock() {
    let (_directory, database, id_of_variant) = database_with_variant().await;
    let id_of_project = "00000000-0000-4000-8000-000000000001"
        .parse::<IdOfProject>()
        .unwrap();
    let id_of_simulation = create_queued_simulation(&database, id_of_variant).await;
    let coordinator = coordinator_with_worker(
        &database,
        Arc::new(WorkerForCoordinatorTest::new(
            BehaviorOfTestWorker::Complete,
        )),
    );
    let state = Arc::new(state_of_app_for_cleanup(&database));
    let guard = state.workspace_execution_lock.lock().await;
    let state_for_cleanup = Arc::clone(&state);
    let coordinator_for_cleanup = coordinator.clone();
    let (started, has_started) = oneshot::channel();
    let mut cleanup = tokio::spawn(async move {
        let _ = started.send(());
        workspace_execution_cleanup::delete_project(
            &state_for_cleanup,
            &coordinator_for_cleanup,
            id_of_project,
        )
        .await
    });

    has_started.await.unwrap();
    assert!(
        tokio::time::timeout(Duration::from_millis(25), &mut cleanup)
            .await
            .is_err(),
        "cleanup must wait while Simulation snapshot creation or backup holds the shared lock"
    );
    drop(guard);
    tokio::time::timeout(Duration::from_secs(5), cleanup)
        .await
        .expect("cleanup did not continue after the shared lock was released")
        .unwrap()
        .unwrap();

    let count_of_simulations =
        sqlx::query_scalar::<_, i64>("SELECT COUNT(*) FROM simulations WHERE id = ?")
            .bind(id_of_simulation.to_string())
            .fetch_one(&database.execution_database)
            .await
            .unwrap();
    assert_eq!(count_of_simulations, 0);
}
