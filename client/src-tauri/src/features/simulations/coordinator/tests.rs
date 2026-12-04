use crate::features::simulations::test_support::database_with_variant;

use std::{
    collections::{BTreeMap, HashMap},
    sync::{
        Arc, Condvar, Mutex,
        atomic::{AtomicUsize, Ordering},
    },
    time::Duration,
};

use sqlx::SqlitePool;
use tokio::sync::{Notify, watch};

use crate::{
    features::simulations::{
        model::{
            AssessmentOfRandomSource, ConfigurationOfAgent, EventOfSimulationLifecycle,
            MappingOfPlayerToAgent, RankOfPlayer, ResultOfTrial, SeedabilityOfRandomSource,
            StatusOfSimulation, StatusOfTrial, TerminationReasonOfTrial, TimingOfAgent,
            TurnsOfPlayer, VERSION_OF_LUDII_TRIAL_SERIALIZATION,
        },
        operations::{
            self, AssessmentOfExecutionEnvironment, AssignmentRequestedByUser,
            RequestToCreateSimulation,
        },
    },
    integrations::ludii_simulation::{
        OutcomeOfLudiiTrialExecution, RequestToExecuteLudiiTrial, ResponseOfLudiiTrialExecution,
        ServiceForLudiiTrialExecution, WorkerOfLudiiTrialExecution,
    },
    shared::domain::ids::{IdOfProject, IdOfSimulation, IdOfVariant},
};

use super::{
    ControlOfSimulationWorker, CoordinatorOfSimulations, DirectiveOfSimulationWorker,
    FactoryOfLudiiTrialWorker,
};

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum BehaviorOfTestWorker {
    Complete,
    FailFirstTrial,
    TransportFailure,
    GateFirstTrial,
    ReturnFailureOnShutdown,
    ReturnCompletedOnShutdown,
    ReturnFailureAfterRelease,
}

#[derive(Default)]
struct GateOfTestWorker {
    released: bool,
    terminated: bool,
}

struct WorkerForCoordinatorTest {
    behavior: BehaviorOfTestWorker,
    count_of_calls: AtomicUsize,
    gate: Mutex<GateOfTestWorker>,
    condition: Condvar,
    notification_of_start: Notify,
}

impl WorkerForCoordinatorTest {
    fn new(behavior: BehaviorOfTestWorker) -> Self {
        Self {
            behavior,
            count_of_calls: AtomicUsize::new(0),
            gate: Mutex::new(GateOfTestWorker::default()),
            condition: Condvar::new(),
            notification_of_start: Notify::new(),
        }
    }

    async fn wait_for_call(&self, expected_count: usize) {
        tokio::time::timeout(Duration::from_secs(5), async {
            while self.count_of_calls.load(Ordering::SeqCst) < expected_count {
                self.notification_of_start.notified().await;
            }
        })
        .await
        .expect("the coordinator did not dispatch the expected trial");
    }

    fn release(&self) {
        let mut gate = self.gate.lock().unwrap();
        gate.released = true;
        self.condition.notify_all();
    }

    fn wait_for_release_or_shutdown(&self) -> Result<(), String> {
        let mut gate = self.gate.lock().unwrap();
        while !gate.released && !gate.terminated {
            gate = self.condition.wait(gate).unwrap();
        }
        if gate.terminated {
            Err("The dedicated worker was terminated.".to_owned())
        } else {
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
        self.notification_of_start.notify_one();

        if self.behavior == BehaviorOfTestWorker::GateFirstTrial && number_of_call == 1 {
            self.wait_for_release_or_shutdown()?;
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
            self.wait_for_release_or_shutdown()?;
            return Ok(ResponseOfLudiiTrialExecution {
                outcome: OutcomeOfLudiiTrialExecution::Failed {
                    message_of_failure: "The trial failed after a stop request.".to_owned(),
                },
            });
        }
        if self.behavior == BehaviorOfTestWorker::TransportFailure {
            return Err("The JSON-RPC request timed out or the worker exited.".to_owned());
        }

        let outcome = match self.behavior {
            BehaviorOfTestWorker::FailFirstTrial if number_of_call == 1 => {
                OutcomeOfLudiiTrialExecution::Failed {
                    message_of_failure: "fixture worker failure".to_owned(),
                }
            }
            BehaviorOfTestWorker::Complete
            | BehaviorOfTestWorker::FailFirstTrial
            | BehaviorOfTestWorker::TransportFailure
            | BehaviorOfTestWorker::GateFirstTrial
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
    fn is_alive(&self) -> bool {
        !self.gate.lock().unwrap().terminated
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
        version_of_move_serialization: VERSION_OF_LUDII_TRIAL_SERIALIZATION,
        serialized_moves: vec!["move-1".to_owned()],
    }
}

async fn create_queued_simulation(
    database: &SqlitePool,
    id_of_variant: IdOfVariant,
) -> IdOfSimulation {
    create_queued_simulation_with_trial_count(database, id_of_variant, 3).await
}

async fn create_queued_simulation_with_trial_count(
    database: &SqlitePool,
    id_of_variant: IdOfVariant,
    count_of_trials_requested: u32,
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
    };
    let simulation = operations::create_simulation(
        database,
        RequestToCreateSimulation {
            id_of_variant,
            name: "Coordinator test".to_owned(),
            notes: String::new(),
            count_of_trials_requested,
            max_turns_per_player: Some(100),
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
    database: SqlitePool,
    worker: Arc<WorkerForCoordinatorTest>,
) -> CoordinatorOfSimulations {
    let factory: Arc<FactoryOfLudiiTrialWorker> = Arc::new(move || {
        let worker: Arc<dyn WorkerOfLudiiTrialExecution> = worker.clone();
        Ok(worker)
    });
    CoordinatorOfSimulations::with_worker_factory(database, factory)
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

#[tokio::test]
async fn scheduler_wakes_when_a_simulation_is_created_after_the_queue_was_idle() {
    let (_directory, database, id_of_variant) = database_with_variant().await;
    let worker = Arc::new(WorkerForCoordinatorTest::new(
        BehaviorOfTestWorker::Complete,
    ));
    let coordinator = coordinator_with_worker(database.clone(), Arc::clone(&worker));

    coordinator.start_scheduler();
    let id_of_simulation = create_queued_simulation(&database, id_of_variant).await;
    coordinator.notify_queue_changed();

    wait_for_status(&database, id_of_simulation, StatusOfSimulation::Completed).await;
    assert_eq!(worker.count_of_calls.load(Ordering::SeqCst), 3);
}

#[tokio::test]
async fn cancels_and_waits_for_every_simulation_nested_under_a_project() {
    let (_directory, database, id_of_variant) = database_with_variant().await;
    let id_of_project = "00000000-0000-4000-8000-000000000001"
        .parse::<IdOfProject>()
        .unwrap();
    let first = create_queued_simulation(&database, id_of_variant).await;
    let second = create_queued_simulation(&database, id_of_variant).await;
    let worker = Arc::new(WorkerForCoordinatorTest::new(
        BehaviorOfTestWorker::Complete,
    ));
    let coordinator = coordinator_with_worker(database.clone(), worker);

    coordinator
        .cancel_and_wait_for_simulations_of_project(id_of_project)
        .await
        .unwrap();

    for id_of_simulation in [first, second] {
        let simulation = operations::get_simulation(&database, id_of_simulation)
            .await
            .unwrap();
        assert_eq!(simulation.status(), StatusOfSimulation::Cancelled);
    }
    assert!(
        operations::list_queued_simulations(&database)
            .await
            .unwrap()
            .is_empty()
    );
}

#[tokio::test]
async fn signals_and_waits_for_control_release_when_simulation_was_already_deleted() {
    let (_directory, database, id_of_variant) = database_with_variant().await;
    let id_of_simulation = create_queued_simulation(&database, id_of_variant).await;
    operations::transition_simulation(
        &database,
        id_of_simulation,
        EventOfSimulationLifecycle::RequestCancel,
        None,
    )
    .await
    .unwrap();
    operations::delete_simulation(&database, id_of_simulation)
        .await
        .unwrap();

    let coordinator = coordinator_with_worker(
        database,
        Arc::new(WorkerForCoordinatorTest::new(
            BehaviorOfTestWorker::Complete,
        )),
    );
    let (sender, mut receiver) = watch::channel(DirectiveOfSimulationWorker::Continue);
    coordinator.controls.lock().await.insert(
        id_of_simulation.to_string(),
        ControlOfSimulationWorker {
            sender,
            workers: HashMap::new(),
        },
    );

    let coordinator_for_removal = coordinator.clone();
    let task_of_removal = tokio::spawn(async move {
        receiver.changed().await.unwrap();
        coordinator_for_removal
            .remove_control(id_of_simulation)
            .await;
    });

    coordinator
        .cancel_and_wait_for_completion(id_of_simulation)
        .await
        .unwrap();
    task_of_removal.await.unwrap();
    assert!(
        !coordinator
            .controls
            .lock()
            .await
            .contains_key(&id_of_simulation.to_string())
    );
}

#[tokio::test]
async fn queued_simulation_can_be_cancelled_and_waited_for_before_deletion() {
    let (_directory, database, id_of_variant) = database_with_variant().await;
    let id_of_simulation = create_queued_simulation(&database, id_of_variant).await;
    let worker = Arc::new(WorkerForCoordinatorTest::new(
        BehaviorOfTestWorker::Complete,
    ));
    let coordinator = coordinator_with_worker(database.clone(), worker);

    coordinator
        .cancel_and_wait_for_completion(id_of_simulation)
        .await
        .unwrap();

    let simulation = operations::get_simulation(&database, id_of_simulation)
        .await
        .unwrap();
    assert_eq!(simulation.status(), StatusOfSimulation::Cancelled);
    assert_eq!(
        operations::list_queued_simulations(&database)
            .await
            .unwrap()
            .len(),
        0
    );
    operations::delete_simulation(&database, id_of_simulation)
        .await
        .unwrap();
    assert!(
        operations::get_simulation(&database, id_of_simulation)
            .await
            .is_err()
    );
}

#[tokio::test]
async fn deleting_a_paused_simulation_signals_its_existing_control_before_waiting() {
    let (_directory, database, id_of_variant) = database_with_variant().await;
    let id_of_simulation = create_queued_simulation(&database, id_of_variant).await;
    operations::transition_simulation(
        &database,
        id_of_simulation,
        EventOfSimulationLifecycle::Start,
        None,
    )
    .await
    .unwrap();
    operations::transition_simulation(
        &database,
        id_of_simulation,
        EventOfSimulationLifecycle::RequestPause,
        None,
    )
    .await
    .unwrap();
    operations::transition_simulation(
        &database,
        id_of_simulation,
        EventOfSimulationLifecycle::AcknowledgePause,
        None,
    )
    .await
    .unwrap();

    let coordinator = coordinator_with_worker(
        database.clone(),
        Arc::new(WorkerForCoordinatorTest::new(
            BehaviorOfTestWorker::Complete,
        )),
    );
    let (sender, mut receiver) = watch::channel(DirectiveOfSimulationWorker::Continue);
    coordinator.controls.lock().await.insert(
        id_of_simulation.to_string(),
        ControlOfSimulationWorker {
            sender,
            workers: HashMap::new(),
        },
    );

    let coordinator_for_removal = coordinator.clone();
    tokio::spawn(async move {
        receiver.changed().await.unwrap();
        coordinator_for_removal
            .remove_control(id_of_simulation)
            .await;
    });

    coordinator
        .cancel_and_wait_for_completion(id_of_simulation)
        .await
        .unwrap();

    let simulation = operations::get_simulation(&database, id_of_simulation)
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
    let coordinator = coordinator_with_worker(database.clone(), Arc::clone(&worker));

    coordinator.start_scheduler();
    wait_for_status(&database, id_of_simulation, StatusOfSimulation::Completed).await;

    let trials = operations::list_trials_of_simulation(&database, id_of_simulation)
        .await
        .unwrap();
    let summary = operations::get_simulation_summary(&database, id_of_simulation)
        .await
        .unwrap();
    assert_eq!(worker.count_of_calls.load(Ordering::SeqCst), 3);
    assert!(
        trials
            .iter()
            .all(|trial| trial.status() == StatusOfTrial::Completed)
    );
    let id_of_worker = trials[0].worker_id().unwrap();
    assert!(
        trials
            .iter()
            .all(|trial| trial.worker_id() == Some(id_of_worker))
    );
    assert!(trials.iter().all(|trial| trial.result().is_some()));
    assert_eq!(summary.count_of_completed_trials, 3);
    assert_eq!(summary.count_of_pending_trials, 0);
}

#[tokio::test]
async fn dispatcher_runs_trials_on_distinct_workers_and_replenishes_freed_capacity() {
    let (_directory, database, id_of_variant) = database_with_variant().await;
    let id_of_simulation = create_queued_simulation(&database, id_of_variant).await;
    let workers = Arc::new(Mutex::new(Vec::<Arc<WorkerForCoordinatorTest>>::new()));
    let workers_for_factory = Arc::clone(&workers);
    let factory: Arc<FactoryOfLudiiTrialWorker> = Arc::new(move || {
        let worker = Arc::new(WorkerForCoordinatorTest::new(
            BehaviorOfTestWorker::GateFirstTrial,
        ));
        workers_for_factory
            .lock()
            .unwrap()
            .push(Arc::clone(&worker));
        let worker: Arc<dyn WorkerOfLudiiTrialExecution> = worker;
        Ok(worker)
    });
    let coordinator =
        CoordinatorOfSimulations::with_worker_pool_capacity(database.clone(), factory, 2);

    coordinator.start_scheduler();
    tokio::time::timeout(Duration::from_secs(5), async {
        loop {
            if workers.lock().unwrap().len() == 2 {
                break;
            }
            tokio::task::yield_now().await;
        }
    })
    .await
    .expect("the dispatcher did not acquire two distinct workers");

    let (first_worker, second_worker) = {
        let workers = workers.lock().unwrap();
        (Arc::clone(&workers[0]), Arc::clone(&workers[1]))
    };
    first_worker.wait_for_call(1).await;
    second_worker.wait_for_call(1).await;

    let trials_while_both_workers_are_blocked =
        operations::list_trials_of_simulation(&database, id_of_simulation)
            .await
            .unwrap();
    assert_eq!(
        trials_while_both_workers_are_blocked
            .iter()
            .filter(|trial| trial.status() == StatusOfTrial::Running)
            .count(),
        2,
        "two trial requests must be in flight concurrently",
    );
    assert_eq!(
        trials_while_both_workers_are_blocked
            .iter()
            .filter(|trial| trial.status() == StatusOfTrial::Pending)
            .count(),
        1,
    );
    let first_worker_id = trials_while_both_workers_are_blocked[0]
        .worker_id()
        .unwrap()
        .to_owned();
    let second_worker_id = trials_while_both_workers_are_blocked[1]
        .worker_id()
        .unwrap()
        .to_owned();
    assert_ne!(first_worker_id, second_worker_id);

    // Complete trial 2 first. The dispatcher should immediately reuse the freed
    // second worker for trial 3 while trial 1 remains blocked on worker 1.
    second_worker.release();
    tokio::time::timeout(Duration::from_secs(5), async {
        loop {
            let trials = operations::list_trials_of_simulation(&database, id_of_simulation)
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
    .expect("trial 2 did not complete before trial 1");
    second_worker.wait_for_call(2).await;

    first_worker.release();
    wait_for_status(&database, id_of_simulation, StatusOfSimulation::Completed).await;

    let trials = operations::list_trials_of_simulation(&database, id_of_simulation)
        .await
        .unwrap();
    assert!(
        trials
            .iter()
            .all(|trial| trial.status() == StatusOfTrial::Completed)
    );
    assert_eq!(trials[2].worker_id(), Some(second_worker_id.as_str()));
    assert_eq!(
        first_worker.count_of_calls.load(Ordering::SeqCst)
            + second_worker.count_of_calls.load(Ordering::SeqCst),
        3,
    );
    assert_eq!(first_worker.count_of_calls.load(Ordering::SeqCst), 1);
    assert_eq!(second_worker.count_of_calls.load(Ordering::SeqCst), 2);
}

#[tokio::test]
async fn pause_drains_every_in_flight_trial_before_releasing_the_simulation_lease() {
    let (_directory, database, id_of_variant) = database_with_variant().await;
    let id_of_simulation = create_queued_simulation(&database, id_of_variant).await;
    let workers = Arc::new(Mutex::new(Vec::<Arc<WorkerForCoordinatorTest>>::new()));
    let workers_for_factory = Arc::clone(&workers);
    let factory: Arc<FactoryOfLudiiTrialWorker> = Arc::new(move || {
        let worker = Arc::new(WorkerForCoordinatorTest::new(
            BehaviorOfTestWorker::GateFirstTrial,
        ));
        workers_for_factory
            .lock()
            .unwrap()
            .push(Arc::clone(&worker));
        let worker: Arc<dyn WorkerOfLudiiTrialExecution> = worker;
        Ok(worker)
    });
    let coordinator =
        CoordinatorOfSimulations::with_worker_pool_capacity(database.clone(), factory, 2);

    coordinator.start_scheduler();
    tokio::time::timeout(Duration::from_secs(5), async {
        loop {
            if workers.lock().unwrap().len() == 2 {
                break;
            }
            tokio::task::yield_now().await;
        }
    })
    .await
    .expect("two workers were not started");
    let (first_worker, second_worker) = {
        let workers = workers.lock().unwrap();
        (Arc::clone(&workers[0]), Arc::clone(&workers[1]))
    };
    first_worker.wait_for_call(1).await;
    second_worker.wait_for_call(1).await;

    coordinator.pause(id_of_simulation).await.unwrap();
    wait_for_status(&database, id_of_simulation, StatusOfSimulation::Pausing).await;
    assert_eq!(
        operations::get_simulation_queue_status(&database)
            .await
            .unwrap()
            .id_of_active_simulation,
        Some(id_of_simulation),
        "the execution lease must remain held while in-flight trials drain",
    );

    second_worker.release();
    tokio::time::timeout(Duration::from_secs(5), async {
        loop {
            let trials = operations::list_trials_of_simulation(&database, id_of_simulation)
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
        operations::get_simulation(&database, id_of_simulation)
            .await
            .unwrap()
            .status(),
        StatusOfSimulation::Pausing,
    );

    first_worker.release();
    wait_for_status(&database, id_of_simulation, StatusOfSimulation::Paused).await;
    let trials = operations::list_trials_of_simulation(&database, id_of_simulation)
        .await
        .unwrap();
    assert_eq!(trials[0].status(), StatusOfTrial::Completed);
    assert_eq!(trials[1].status(), StatusOfTrial::Completed);
    assert_eq!(trials[2].status(), StatusOfTrial::Pending);
    assert_eq!(
        operations::get_simulation_queue_status(&database)
            .await
            .unwrap()
            .id_of_active_simulation,
        None,
    );
}

#[tokio::test]
async fn cancel_terminates_all_workers_with_in_flight_trials() {
    let (_directory, database, id_of_variant) = database_with_variant().await;
    let id_of_simulation = create_queued_simulation(&database, id_of_variant).await;
    let workers = Arc::new(Mutex::new(Vec::<Arc<WorkerForCoordinatorTest>>::new()));
    let workers_for_factory = Arc::clone(&workers);
    let factory: Arc<FactoryOfLudiiTrialWorker> = Arc::new(move || {
        let worker = Arc::new(WorkerForCoordinatorTest::new(
            BehaviorOfTestWorker::GateFirstTrial,
        ));
        workers_for_factory
            .lock()
            .unwrap()
            .push(Arc::clone(&worker));
        let worker: Arc<dyn WorkerOfLudiiTrialExecution> = worker;
        Ok(worker)
    });
    let coordinator =
        CoordinatorOfSimulations::with_worker_pool_capacity(database.clone(), factory, 2);

    coordinator.start_scheduler();
    tokio::time::timeout(Duration::from_secs(5), async {
        loop {
            if workers.lock().unwrap().len() == 2 {
                break;
            }
            tokio::task::yield_now().await;
        }
    })
    .await
    .expect("two workers were not started");
    let (first_worker, second_worker) = {
        let workers = workers.lock().unwrap();
        (Arc::clone(&workers[0]), Arc::clone(&workers[1]))
    };
    first_worker.wait_for_call(1).await;
    second_worker.wait_for_call(1).await;

    coordinator.cancel(id_of_simulation).await.unwrap();
    wait_for_status(&database, id_of_simulation, StatusOfSimulation::Cancelled).await;

    let trials = operations::list_trials_of_simulation(&database, id_of_simulation)
        .await
        .unwrap();
    assert_eq!(trials[0].status(), StatusOfTrial::Cancelled);
    assert_eq!(trials[1].status(), StatusOfTrial::Cancelled);
    assert_eq!(trials[2].status(), StatusOfTrial::Skipped);
    assert!(!first_worker.is_alive());
    assert!(!second_worker.is_alive());
}

#[tokio::test]
async fn stop_drains_every_in_flight_trial_before_skipping_pending_trials() {
    let (_directory, database, id_of_variant) = database_with_variant().await;
    let id_of_simulation = create_queued_simulation(&database, id_of_variant).await;
    let workers = Arc::new(Mutex::new(Vec::<Arc<WorkerForCoordinatorTest>>::new()));
    let workers_for_factory = Arc::clone(&workers);
    let factory: Arc<FactoryOfLudiiTrialWorker> = Arc::new(move || {
        let worker = Arc::new(WorkerForCoordinatorTest::new(
            BehaviorOfTestWorker::GateFirstTrial,
        ));
        workers_for_factory
            .lock()
            .unwrap()
            .push(Arc::clone(&worker));
        let worker: Arc<dyn WorkerOfLudiiTrialExecution> = worker;
        Ok(worker)
    });
    let coordinator =
        CoordinatorOfSimulations::with_worker_pool_capacity(database.clone(), factory, 2);

    coordinator.start_scheduler();
    tokio::time::timeout(Duration::from_secs(5), async {
        loop {
            if workers.lock().unwrap().len() == 2 {
                break;
            }
            tokio::task::yield_now().await;
        }
    })
    .await
    .expect("two workers were not started");
    let (first_worker, second_worker) = {
        let workers = workers.lock().unwrap();
        (Arc::clone(&workers[0]), Arc::clone(&workers[1]))
    };
    first_worker.wait_for_call(1).await;
    second_worker.wait_for_call(1).await;

    coordinator.stop(id_of_simulation).await.unwrap();
    wait_for_status(&database, id_of_simulation, StatusOfSimulation::Stopping).await;
    assert_eq!(
        operations::get_simulation_queue_status(&database)
            .await
            .unwrap()
            .id_of_active_simulation,
        Some(id_of_simulation),
        "the execution lease must remain held while active trials drain",
    );

    second_worker.release();
    tokio::time::timeout(Duration::from_secs(5), async {
        loop {
            let trials = operations::list_trials_of_simulation(&database, id_of_simulation)
                .await
                .unwrap();
            if trials[1].status() == StatusOfTrial::Completed {
                assert_eq!(trials[0].status(), StatusOfTrial::Running);
                assert_eq!(trials[2].status(), StatusOfTrial::Pending);
                break;
            }
            tokio::task::yield_now().await;
        }
    })
    .await
    .expect("the second trial did not finish while the first remained active");
    assert_eq!(
        operations::get_simulation(&database, id_of_simulation)
            .await
            .unwrap()
            .status(),
        StatusOfSimulation::Stopping,
    );

    first_worker.release();
    wait_for_status(&database, id_of_simulation, StatusOfSimulation::Stopped).await;
    let trials = operations::list_trials_of_simulation(&database, id_of_simulation)
        .await
        .unwrap();
    assert_eq!(trials[0].status(), StatusOfTrial::Completed);
    assert_eq!(trials[1].status(), StatusOfTrial::Completed);
    assert_eq!(trials[2].status(), StatusOfTrial::Skipped);
    assert_eq!(
        operations::get_simulation_queue_status(&database)
            .await
            .unwrap()
            .id_of_active_simulation,
        None,
    );
}

#[tokio::test]
async fn a_failed_trial_stops_dispatch_but_drains_and_preserves_other_active_results() {
    let (_directory, database, id_of_variant) = database_with_variant().await;
    let id_of_simulation = create_queued_simulation(&database, id_of_variant).await;
    let workers = Arc::new(Mutex::new(Vec::<Arc<WorkerForCoordinatorTest>>::new()));
    let workers_for_factory = Arc::clone(&workers);
    let count_of_created_workers = Arc::new(AtomicUsize::new(0));
    let count_for_factory = Arc::clone(&count_of_created_workers);
    let factory: Arc<FactoryOfLudiiTrialWorker> = Arc::new(move || {
        let worker_number = count_for_factory.fetch_add(1, Ordering::SeqCst);
        let behavior = if worker_number == 0 {
            BehaviorOfTestWorker::FailFirstTrial
        } else {
            BehaviorOfTestWorker::GateFirstTrial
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
        CoordinatorOfSimulations::with_worker_pool_capacity(database.clone(), factory, 2);

    coordinator.start_scheduler();
    tokio::time::timeout(Duration::from_secs(5), async {
        loop {
            if workers.lock().unwrap().len() == 2 {
                break;
            }
            tokio::task::yield_now().await;
        }
    })
    .await
    .expect("two workers were not started");
    let (failing_worker, draining_worker) = {
        let workers = workers.lock().unwrap();
        (Arc::clone(&workers[0]), Arc::clone(&workers[1]))
    };
    failing_worker.wait_for_call(1).await;
    draining_worker.wait_for_call(1).await;

    tokio::time::timeout(Duration::from_secs(5), async {
        loop {
            let trials = operations::list_trials_of_simulation(&database, id_of_simulation)
                .await
                .unwrap();
            if trials[0].status() == StatusOfTrial::Failed {
                assert_eq!(trials[1].status(), StatusOfTrial::Running);
                assert_eq!(trials[2].status(), StatusOfTrial::Pending);
                assert_eq!(
                    operations::get_simulation(&database, id_of_simulation)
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

    draining_worker.release();
    wait_for_status(&database, id_of_simulation, StatusOfSimulation::Failed).await;
    let trials = operations::list_trials_of_simulation(&database, id_of_simulation)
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
async fn cancelling_a_simulation_does_not_terminate_idle_pool_workers() {
    let (_directory, database, id_of_variant) = database_with_variant().await;
    let id_of_simulation =
        create_queued_simulation_with_trial_count(&database, id_of_variant, 1).await;
    let workers = Arc::new(Mutex::new(Vec::<Arc<WorkerForCoordinatorTest>>::new()));
    let workers_for_factory = Arc::clone(&workers);
    let factory: Arc<FactoryOfLudiiTrialWorker> = Arc::new(move || {
        let worker = Arc::new(WorkerForCoordinatorTest::new(
            BehaviorOfTestWorker::GateFirstTrial,
        ));
        workers_for_factory
            .lock()
            .unwrap()
            .push(Arc::clone(&worker));
        let worker: Arc<dyn WorkerOfLudiiTrialExecution> = worker;
        Ok(worker)
    });
    let coordinator =
        CoordinatorOfSimulations::with_worker_pool_capacity(database.clone(), factory, 3);

    // Prewarm all workers and return them idle. This simulation needs only one,
    // so cancellation must leave the two unused processes alive.
    let mut leases = Vec::new();
    for _ in 0..3 {
        leases.push(coordinator.worker_pool.acquire().await.unwrap());
    }
    assert_eq!(workers.lock().unwrap().len(), 3);
    drop(leases);

    coordinator.start_scheduler();
    tokio::time::timeout(Duration::from_secs(5), async {
        loop {
            if workers
                .lock()
                .unwrap()
                .iter()
                .any(|worker| worker.count_of_calls.load(Ordering::SeqCst) == 1)
            {
                break;
            }
            tokio::task::yield_now().await;
        }
    })
    .await
    .expect("the simulation did not acquire a worker");
    let active_index = workers
        .lock()
        .unwrap()
        .iter()
        .position(|worker| worker.count_of_calls.load(Ordering::SeqCst) == 1)
        .unwrap();

    coordinator.cancel(id_of_simulation).await.unwrap();
    wait_for_status(&database, id_of_simulation, StatusOfSimulation::Cancelled).await;

    let workers = workers.lock().unwrap();
    assert!(!workers[active_index].is_alive());
    assert!(
        workers
            .iter()
            .enumerate()
            .filter(|(index, _)| *index != active_index)
            .all(|(_, worker)| worker.is_alive())
    );
}

#[tokio::test]
async fn a_stop_request_wins_over_a_failure_returned_by_an_active_trial() {
    let (_directory, database, id_of_variant) = database_with_variant().await;
    let id_of_simulation = create_queued_simulation(&database, id_of_variant).await;
    let worker = Arc::new(WorkerForCoordinatorTest::new(
        BehaviorOfTestWorker::ReturnFailureAfterRelease,
    ));
    let coordinator = coordinator_with_worker(database.clone(), Arc::clone(&worker));

    coordinator.start_scheduler();
    worker.wait_for_call(1).await;
    coordinator.stop(id_of_simulation).await.unwrap();
    wait_for_status(&database, id_of_simulation, StatusOfSimulation::Stopping).await;
    worker.release();
    wait_for_status(&database, id_of_simulation, StatusOfSimulation::Stopped).await;

    let trials = operations::list_trials_of_simulation(&database, id_of_simulation)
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
async fn cancellation_can_escalate_a_stop_while_trials_are_draining() {
    let (_directory, database, id_of_variant) = database_with_variant().await;
    let id_of_simulation = create_queued_simulation(&database, id_of_variant).await;
    let worker = Arc::new(WorkerForCoordinatorTest::new(
        BehaviorOfTestWorker::ReturnCompletedOnShutdown,
    ));
    let coordinator = coordinator_with_worker(database.clone(), Arc::clone(&worker));

    coordinator.start_scheduler();
    worker.wait_for_call(1).await;
    coordinator.stop(id_of_simulation).await.unwrap();
    wait_for_status(&database, id_of_simulation, StatusOfSimulation::Stopping).await;
    coordinator.cancel(id_of_simulation).await.unwrap();
    wait_for_status(&database, id_of_simulation, StatusOfSimulation::Cancelled).await;

    let trials = operations::list_trials_of_simulation(&database, id_of_simulation)
        .await
        .unwrap();
    assert_eq!(trials[0].status(), StatusOfTrial::Cancelled);
    assert!(trials[0].result().is_none());
    assert_eq!(trials[1].status(), StatusOfTrial::Skipped);
    assert_eq!(trials[2].status(), StatusOfTrial::Skipped);
    assert!(!worker.is_alive());
}

#[tokio::test]
async fn cancellation_wins_over_an_agent_failure_returned_during_worker_shutdown() {
    let (_directory, database, id_of_variant) = database_with_variant().await;
    let id_of_simulation = create_queued_simulation(&database, id_of_variant).await;
    let worker = Arc::new(WorkerForCoordinatorTest::new(
        BehaviorOfTestWorker::ReturnFailureOnShutdown,
    ));
    let coordinator = coordinator_with_worker(database.clone(), Arc::clone(&worker));

    coordinator.start_scheduler();
    worker.wait_for_call(1).await;
    coordinator.cancel(id_of_simulation).await.unwrap();
    wait_for_status(&database, id_of_simulation, StatusOfSimulation::Cancelled).await;

    let trials = operations::list_trials_of_simulation(&database, id_of_simulation)
        .await
        .unwrap();
    assert_eq!(trials[0].status(), StatusOfTrial::Cancelled);
    assert!(trials[0].result().is_none());
    assert!(
        trials[1..]
            .iter()
            .all(|trial| trial.status() == StatusOfTrial::Skipped)
    );
}

#[tokio::test]
async fn cancellation_wins_over_a_completed_result_returned_during_worker_shutdown() {
    let (_directory, database, id_of_variant) = database_with_variant().await;
    let id_of_simulation = create_queued_simulation(&database, id_of_variant).await;
    let worker = Arc::new(WorkerForCoordinatorTest::new(
        BehaviorOfTestWorker::ReturnCompletedOnShutdown,
    ));
    let coordinator = coordinator_with_worker(database.clone(), Arc::clone(&worker));

    coordinator.start_scheduler();
    worker.wait_for_call(1).await;
    coordinator.cancel(id_of_simulation).await.unwrap();
    wait_for_status(&database, id_of_simulation, StatusOfSimulation::Cancelled).await;

    let trials = operations::list_trials_of_simulation(&database, id_of_simulation)
        .await
        .unwrap();
    assert_eq!(trials[0].status(), StatusOfTrial::Cancelled);
    assert!(trials[0].result().is_none());
    assert!(
        !worker.is_alive(),
        "a worker terminated by cancellation must be retired"
    );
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
    let factory: Arc<FactoryOfLudiiTrialWorker> = Arc::new(move || {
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
    let coordinator = CoordinatorOfSimulations::with_worker_factory(database.clone(), factory);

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
        &database,
        id_of_first_simulation,
        StatusOfSimulation::Paused,
    )
    .await;

    first_worker.wait_for_call(4).await;
    wait_for_status(
        &database,
        id_of_second_simulation,
        StatusOfSimulation::Completed,
    )
    .await;
    assert_eq!(
        operations::get_simulation(&database, id_of_first_simulation)
            .await
            .unwrap()
            .status(),
        StatusOfSimulation::Paused,
    );

    coordinator.resume(id_of_first_simulation).await.unwrap();
    wait_for_status(
        &database,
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
async fn only_one_simulation_runs_at_a_time_and_the_scheduler_activates_fifo_successors() {
    let (_directory, database, id_of_variant) = database_with_variant().await;
    let id_of_first_simulation = create_queued_simulation(&database, id_of_variant).await;
    let id_of_second_simulation = create_queued_simulation(&database, id_of_variant).await;
    let workers = Arc::new(Mutex::new(Vec::<Arc<WorkerForCoordinatorTest>>::new()));
    let workers_for_factory = Arc::clone(&workers);
    let factory: Arc<FactoryOfLudiiTrialWorker> = Arc::new(move || {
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
    let coordinator = CoordinatorOfSimulations::with_worker_factory(database.clone(), factory);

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

    let first = operations::get_simulation(&database, id_of_first_simulation)
        .await
        .unwrap();
    let second = operations::get_simulation(&database, id_of_second_simulation)
        .await
        .unwrap();
    assert_eq!(first.status(), StatusOfSimulation::Running);
    assert_eq!(second.status(), StatusOfSimulation::Queued);

    first_worker.release();
    wait_for_status(
        &database,
        id_of_first_simulation,
        StatusOfSimulation::Completed,
    )
    .await;
    wait_for_status(
        &database,
        id_of_second_simulation,
        StatusOfSimulation::Completed,
    )
    .await;

    {
        let workers = workers.lock().unwrap();
        assert_eq!(workers.len(), 1);
        assert_eq!(workers[0].count_of_calls.load(Ordering::SeqCst), 6);
    }
    let queue_status = operations::get_simulation_queue_status(&database)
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
    let factory: Arc<FactoryOfLudiiTrialWorker> = Arc::new(move || {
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
    let coordinator = CoordinatorOfSimulations::with_worker_factory(database.clone(), factory);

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
    wait_for_status(&database, id_of_simulation, StatusOfSimulation::Paused).await;

    let paused_trials = operations::list_trials_of_simulation(&database, id_of_simulation)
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
    wait_for_status(&database, id_of_simulation, StatusOfSimulation::Completed).await;
    let workers = workers.lock().unwrap();
    assert_eq!(workers.len(), 1);
    assert_eq!(workers[0].count_of_calls.load(Ordering::SeqCst), 3);
}

#[tokio::test]
async fn stop_waits_for_the_active_trial_then_skips_the_remaining_trials() {
    let (_directory, database, id_of_variant) = database_with_variant().await;
    let id_of_simulation = create_queued_simulation(&database, id_of_variant).await;
    let worker = Arc::new(WorkerForCoordinatorTest::new(
        BehaviorOfTestWorker::GateFirstTrial,
    ));
    let coordinator = coordinator_with_worker(database.clone(), Arc::clone(&worker));

    coordinator.start_scheduler();
    worker.wait_for_call(1).await;
    coordinator.stop(id_of_simulation).await.unwrap();
    wait_for_status(&database, id_of_simulation, StatusOfSimulation::Stopping).await;
    worker.release();
    wait_for_status(&database, id_of_simulation, StatusOfSimulation::Stopped).await;

    let trials = operations::list_trials_of_simulation(&database, id_of_simulation)
        .await
        .unwrap();
    assert_eq!(worker.count_of_calls.load(Ordering::SeqCst), 1);
    assert_eq!(trials[0].status(), StatusOfTrial::Completed);
    assert!(
        trials[1..]
            .iter()
            .all(|trial| trial.status() == StatusOfTrial::Skipped)
    );
}

#[tokio::test]
async fn cancel_terminates_the_active_worker_and_marks_only_the_active_trial_cancelled() {
    let (_directory, database, id_of_variant) = database_with_variant().await;
    let id_of_simulation = create_queued_simulation(&database, id_of_variant).await;
    let worker = Arc::new(WorkerForCoordinatorTest::new(
        BehaviorOfTestWorker::GateFirstTrial,
    ));
    let coordinator = coordinator_with_worker(database.clone(), Arc::clone(&worker));

    coordinator.start_scheduler();
    worker.wait_for_call(1).await;
    coordinator.cancel(id_of_simulation).await.unwrap();
    wait_for_status(&database, id_of_simulation, StatusOfSimulation::Cancelled).await;

    let trials = operations::list_trials_of_simulation(&database, id_of_simulation)
        .await
        .unwrap();
    assert_eq!(trials[0].status(), StatusOfTrial::Cancelled);
    assert!(trials[0].result().is_none());
    assert!(
        trials[1..]
            .iter()
            .all(|trial| trial.status() == StatusOfTrial::Skipped)
    );
}

#[tokio::test]
async fn application_shutdown_joins_scheduler_after_cancelling_active_trials() {
    let (_directory, database, id_of_variant) = database_with_variant().await;
    let id_of_simulation = create_queued_simulation(&database, id_of_variant).await;
    let id_of_queued_simulation = create_queued_simulation(&database, id_of_variant).await;
    let workers = Arc::new(Mutex::new(Vec::<Arc<WorkerForCoordinatorTest>>::new()));
    let workers_for_factory = Arc::clone(&workers);
    let factory: Arc<FactoryOfLudiiTrialWorker> = Arc::new(move || {
        let worker = Arc::new(WorkerForCoordinatorTest::new(
            BehaviorOfTestWorker::GateFirstTrial,
        ));
        workers_for_factory
            .lock()
            .unwrap()
            .push(Arc::clone(&worker));
        let worker: Arc<dyn WorkerOfLudiiTrialExecution> = worker;
        Ok(worker)
    });
    let coordinator =
        CoordinatorOfSimulations::with_worker_pool_capacity(database.clone(), factory, 2);

    coordinator.start_scheduler();
    tokio::time::timeout(Duration::from_secs(5), async {
        loop {
            if workers.lock().unwrap().len() == 2 {
                break;
            }
            tokio::task::yield_now().await;
        }
    })
    .await
    .expect("two workers were not started");
    let active_workers = workers.lock().unwrap().clone();
    for worker in &active_workers {
        worker.wait_for_call(1).await;
    }

    coordinator.shutdown_all().await;

    // shutdown_all must join the scheduler after all worker requests have
    // returned and all trial/simulation states have been persisted.
    let simulation = operations::get_simulation(&database, id_of_simulation)
        .await
        .unwrap();
    assert_eq!(simulation.status(), StatusOfSimulation::Cancelled);
    let trials = operations::list_trials_of_simulation(&database, id_of_simulation)
        .await
        .unwrap();
    assert_eq!(trials[0].status(), StatusOfTrial::Cancelled);
    assert_eq!(trials[1].status(), StatusOfTrial::Cancelled);
    assert_eq!(trials[2].status(), StatusOfTrial::Skipped);
    assert!(active_workers.iter().all(|worker| !worker.is_alive()));
    assert_eq!(
        operations::get_simulation(&database, id_of_queued_simulation)
            .await
            .unwrap()
            .status(),
        StatusOfSimulation::Queued,
        "application shutdown must preserve simulations that never acquired the execution lease",
    );
    let queue_status = operations::get_simulation_queue_status(&database)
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
    let coordinator = coordinator_with_worker(database.clone(), Arc::clone(&worker));

    coordinator.start_scheduler();
    wait_for_status(&database, id_of_simulation, StatusOfSimulation::Failed).await;

    let trials = operations::list_trials_of_simulation(&database, id_of_simulation)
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
    let coordinator = coordinator_with_worker(database.clone(), Arc::clone(&worker));

    coordinator.start_scheduler();
    wait_for_status(&database, id_of_simulation, StatusOfSimulation::Failed).await;

    let trials = operations::list_trials_of_simulation(&database, id_of_simulation)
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
async fn a_transport_failed_worker_is_retired_and_replaced_for_the_next_queued_simulation() {
    let (_directory, database, id_of_variant) = database_with_variant().await;
    let id_of_first_simulation = create_queued_simulation(&database, id_of_variant).await;
    let id_of_second_simulation = create_queued_simulation(&database, id_of_variant).await;
    let workers = Arc::new(Mutex::new(Vec::<Arc<WorkerForCoordinatorTest>>::new()));
    let workers_for_factory = Arc::clone(&workers);
    let count_of_created_workers = Arc::new(AtomicUsize::new(0));
    let count_for_factory = Arc::clone(&count_of_created_workers);
    let factory: Arc<FactoryOfLudiiTrialWorker> = Arc::new(move || {
        let index = count_for_factory.fetch_add(1, Ordering::SeqCst);
        let behavior = if index == 0 {
            BehaviorOfTestWorker::TransportFailure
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
    let coordinator = CoordinatorOfSimulations::with_worker_factory(database.clone(), factory);

    coordinator.start_scheduler();
    wait_for_status(
        &database,
        id_of_first_simulation,
        StatusOfSimulation::Failed,
    )
    .await;
    wait_for_status(
        &database,
        id_of_second_simulation,
        StatusOfSimulation::Completed,
    )
    .await;

    assert_eq!(count_of_created_workers.load(Ordering::SeqCst), 2);
    let workers = workers.lock().unwrap();
    assert_eq!(workers.len(), 2);
    assert_eq!(workers[0].count_of_calls.load(Ordering::SeqCst), 1);
    assert_eq!(workers[1].count_of_calls.load(Ordering::SeqCst), 3);
    assert!(
        !workers[0].is_alive(),
        "the failed worker must remain retired"
    );
    assert!(
        workers[1].is_alive(),
        "the replacement worker remains alive"
    );
}

#[tokio::test]
async fn worker_startup_failure_fails_the_simulation_without_running_a_trial() {
    let (_directory, database, id_of_variant) = database_with_variant().await;
    let id_of_simulation = create_queued_simulation(&database, id_of_variant).await;
    let factory: Arc<FactoryOfLudiiTrialWorker> =
        Arc::new(|| Err("Java runtime unavailable".to_owned()));
    let coordinator = CoordinatorOfSimulations::with_worker_factory(database.clone(), factory);

    coordinator.start_scheduler();
    wait_for_status(&database, id_of_simulation, StatusOfSimulation::Failed).await;

    let trials = operations::list_trials_of_simulation(&database, id_of_simulation)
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
    let factory: Arc<FactoryOfLudiiTrialWorker> = Arc::new(move || {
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
    let coordinator = CoordinatorOfSimulations::with_worker_factory(database.clone(), factory);

    coordinator.start_scheduler();
    wait_for_status(
        &database,
        id_of_first_simulation,
        StatusOfSimulation::Failed,
    )
    .await;
    wait_for_status(
        &database,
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
    let queue_status = operations::get_simulation_queue_status(&database)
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
        &database,
        id_of_interrupted_simulation,
        EventOfSimulationLifecycle::Start,
        None,
    )
    .await
    .unwrap();
    operations::start_trial(&database, id_of_interrupted_simulation, 1, None)
        .await
        .unwrap();

    let worker = Arc::new(WorkerForCoordinatorTest::new(
        BehaviorOfTestWorker::Complete,
    ));
    let coordinator = coordinator_with_worker(database.clone(), worker);
    coordinator.recover_interrupted().await.unwrap();
    coordinator.start_scheduler();

    wait_for_status(
        &database,
        id_of_interrupted_simulation,
        StatusOfSimulation::Failed,
    )
    .await;
    wait_for_status(
        &database,
        id_of_queued_simulation,
        StatusOfSimulation::Completed,
    )
    .await;

    let queue_status = operations::get_simulation_queue_status(&database)
        .await
        .unwrap();
    assert_eq!(queue_status.id_of_active_simulation, None);
    assert_eq!(queue_status.count_of_queued_simulations, 0);
}

#[tokio::test]
async fn startup_recovery_honors_an_interrupted_stop_request() {
    let (_directory, database, id_of_variant) = database_with_variant().await;
    let id_of_simulation = create_queued_simulation(&database, id_of_variant).await;
    operations::transition_simulation(
        &database,
        id_of_simulation,
        EventOfSimulationLifecycle::Start,
        None,
    )
    .await
    .unwrap();
    operations::start_trial(&database, id_of_simulation, 1, Some("interrupted-worker-1"))
        .await
        .unwrap();
    operations::start_trial(&database, id_of_simulation, 2, Some("interrupted-worker-2"))
        .await
        .unwrap();
    operations::transition_simulation(
        &database,
        id_of_simulation,
        EventOfSimulationLifecycle::RequestStop,
        None,
    )
    .await
    .unwrap();
    let factory: Arc<FactoryOfLudiiTrialWorker> =
        Arc::new(|| Err("unused test worker factory".to_owned()));
    let coordinator = CoordinatorOfSimulations::with_worker_factory(database.clone(), factory);

    coordinator.recover_interrupted().await.unwrap();

    let simulation = operations::get_simulation(&database, id_of_simulation)
        .await
        .unwrap();
    let trials = operations::list_trials_of_simulation(&database, id_of_simulation)
        .await
        .unwrap();
    assert_eq!(simulation.status(), StatusOfSimulation::Stopped);
    assert_eq!(trials[0].status(), StatusOfTrial::Failed);
    assert_eq!(trials[0].worker_id(), Some("interrupted-worker-1"));
    assert_eq!(trials[1].status(), StatusOfTrial::Failed);
    assert_eq!(trials[1].worker_id(), Some("interrupted-worker-2"));
    assert_eq!(trials[2].status(), StatusOfTrial::Skipped);
    assert_eq!(
        operations::get_simulation_queue_status(&database)
            .await
            .unwrap()
            .id_of_active_simulation,
        None,
    );
}

#[tokio::test]
async fn startup_recovery_marks_interrupted_execution_failed_and_skips_pending_trials() {
    let (_directory, database, id_of_variant) = database_with_variant().await;
    let id_of_simulation = create_queued_simulation(&database, id_of_variant).await;
    operations::transition_simulation(
        &database,
        id_of_simulation,
        EventOfSimulationLifecycle::Start,
        None,
    )
    .await
    .unwrap();
    operations::start_trial(&database, id_of_simulation, 1, Some("interrupted-worker-1"))
        .await
        .unwrap();
    operations::start_trial(&database, id_of_simulation, 2, Some("interrupted-worker-2"))
        .await
        .unwrap();
    let factory: Arc<FactoryOfLudiiTrialWorker> =
        Arc::new(|| Err("unused test worker factory".to_owned()));
    let coordinator = CoordinatorOfSimulations::with_worker_factory(database.clone(), factory);

    coordinator.recover_interrupted().await.unwrap();

    let simulation = operations::get_simulation(&database, id_of_simulation)
        .await
        .unwrap();
    let trials = operations::list_trials_of_simulation(&database, id_of_simulation)
        .await
        .unwrap();
    assert_eq!(simulation.status(), StatusOfSimulation::Failed);
    assert_eq!(trials[0].status(), StatusOfTrial::Failed);
    assert_eq!(trials[0].worker_id(), Some("interrupted-worker-1"));
    assert_eq!(trials[1].status(), StatusOfTrial::Failed);
    assert_eq!(trials[1].worker_id(), Some("interrupted-worker-2"));
    assert_eq!(trials[2].status(), StatusOfTrial::Skipped);
}

#[tokio::test]
async fn startup_recovery_fails_an_interrupted_pause_without_retrying_active_trials() {
    let (_directory, database, id_of_variant) = database_with_variant().await;
    let id_of_simulation = create_queued_simulation(&database, id_of_variant).await;
    operations::transition_simulation(
        &database,
        id_of_simulation,
        EventOfSimulationLifecycle::Start,
        None,
    )
    .await
    .unwrap();
    operations::start_trial(&database, id_of_simulation, 1, Some("interrupted-worker-1"))
        .await
        .unwrap();
    operations::start_trial(&database, id_of_simulation, 2, Some("interrupted-worker-2"))
        .await
        .unwrap();
    operations::transition_simulation(
        &database,
        id_of_simulation,
        EventOfSimulationLifecycle::RequestPause,
        None,
    )
    .await
    .unwrap();
    let factory: Arc<FactoryOfLudiiTrialWorker> =
        Arc::new(|| Err("unused test worker factory".to_owned()));
    let coordinator = CoordinatorOfSimulations::with_worker_factory(database.clone(), factory);

    coordinator.recover_interrupted().await.unwrap();

    let simulation = operations::get_simulation(&database, id_of_simulation)
        .await
        .unwrap();
    let trials = operations::list_trials_of_simulation(&database, id_of_simulation)
        .await
        .unwrap();
    assert_eq!(simulation.status(), StatusOfSimulation::Failed);
    assert_eq!(trials[0].status(), StatusOfTrial::Failed);
    assert_eq!(trials[1].status(), StatusOfTrial::Failed);
    assert_eq!(trials[2].status(), StatusOfTrial::Skipped);
}

#[tokio::test]
async fn startup_recovery_finishes_a_persisted_cancellation() {
    let (_directory, database, id_of_variant) = database_with_variant().await;
    let id_of_simulation = create_queued_simulation(&database, id_of_variant).await;
    operations::transition_simulation(
        &database,
        id_of_simulation,
        EventOfSimulationLifecycle::Start,
        None,
    )
    .await
    .unwrap();
    operations::start_trial(&database, id_of_simulation, 1, Some("interrupted-worker-1"))
        .await
        .unwrap();
    operations::start_trial(&database, id_of_simulation, 2, Some("interrupted-worker-2"))
        .await
        .unwrap();
    operations::transition_simulation(
        &database,
        id_of_simulation,
        EventOfSimulationLifecycle::RequestCancel,
        None,
    )
    .await
    .unwrap();
    let factory: Arc<FactoryOfLudiiTrialWorker> =
        Arc::new(|| Err("unused test worker factory".to_owned()));
    let coordinator = CoordinatorOfSimulations::with_worker_factory(database.clone(), factory);

    coordinator.recover_interrupted().await.unwrap();

    let simulation = operations::get_simulation(&database, id_of_simulation)
        .await
        .unwrap();
    let trials = operations::list_trials_of_simulation(&database, id_of_simulation)
        .await
        .unwrap();
    assert_eq!(simulation.status(), StatusOfSimulation::Cancelled);
    assert_eq!(trials[0].status(), StatusOfTrial::Cancelled);
    assert_eq!(trials[0].worker_id(), Some("interrupted-worker-1"));
    assert_eq!(trials[1].status(), StatusOfTrial::Cancelled);
    assert_eq!(trials[1].worker_id(), Some("interrupted-worker-2"));
    assert_eq!(trials[2].status(), StatusOfTrial::Skipped);
}
