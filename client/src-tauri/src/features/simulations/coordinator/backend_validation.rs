//! Ignored end-to-end driver invoked by scripts/run_backend_validation.py.
//!
//! Unlike the focused fake-worker coordinator tests, this driver launches the real Kotlin
//! simulation-worker JVM and sends Requests through the production Rust coordinator and RPC
//! client. It intentionally remains ignored during ordinary `cargo test` runs.

use std::{
    collections::BTreeMap,
    fs::{self, File},
    io::{self, Read, Write},
    path::{Path, PathBuf},
    process::{Child, ChildStdin, Command, Stdio},
    sync::{
        Arc, Mutex,
        atomic::{AtomicBool, AtomicUsize, Ordering},
    },
    thread,
    time::{Duration, Instant, SystemTime, UNIX_EPOCH},
};

use rpc_io::{Config, Endpoint, Framed, Framing, Next, Peer, Router};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use sha2::{Digest, Sha256};
use sqlx::Row;

use crate::{
    features::simulations::{
        model::{
            AssessmentOfRandomSource, ConfigurationOfAgent, DefaultsOfAgent,
            SeedabilityOfRandomSource, StatusOfSimulation, derive_seed_of_trial,
        },
        operations::{
            self, AssessmentOfExecutionEnvironment, AssignmentRequestedByUser,
            RequestToCreateSimulation,
        },
        test_support::database_with_variant_using_source,
    },
    infrastructure::{
        backend_validation_trace::{CoordinatorTraceEvent, record_coordinator_event},
        database_changes::PublisherOfDatabaseChanges,
    },
    integrations::ludii_simulation::{
        METHOD_OF_EXECUTE_LUDII_TRIAL, RequestToExecuteLudiiTrial, ResponseOfLudiiTrialExecution,
        ServiceForLudiiTrialExecution, WorkerOfLudiiTrialExecution,
    },
    shared::domain::ids::{IdOfSimulation, IdOfTrial},
};

use super::{CoordinatorOfSimulations, FactoryOfLudiiTrialWorker};

#[derive(Clone, Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct ConfigurationOfBackendValidationRun {
    campaign_id: String,
    run_id: String,
    run_directory: PathBuf,
    workload: WorkloadOfBackendValidation,
    count_of_trials: u32,
    warmup_trial_count: u32,
    master_seed: i64,
    mode: String,
    repetition: u32,
    process_capacity: usize,
    slots_per_process: usize,
    global_execution_slots: usize,
    java_executable: PathBuf,
    worker_library_directory: PathBuf,
    jvm_arguments: Vec<String>,
    profiling_mode: String,
    expected_java_version: String,
    expected_ludii_version: String,
    abort_file: PathBuf,
}

#[derive(Clone, Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct WorkloadOfBackendValidation {
    id: String,
    source_path: PathBuf,
    source_sha256: String,
    max_turns_per_player: Option<i32>,
    game_randomness_seedability: SeedabilityOfRandomSource,
    game_randomness_details: Vec<String>,
    option_selections: Vec<OptionSelectionOfBackendValidation>,
    assignments: Vec<AssignmentOfBackendValidation>,
}

#[derive(Clone, Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct OptionSelectionOfBackendValidation {
    option_name: String,
    item_name: String,
}

#[derive(Clone, Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct AssignmentOfBackendValidation {
    number_of_player: u32,
    registered_agent_name: String,
    configuration: ConfigurationOfAgent,
    defaults: DefaultsOfAgent,
    seedability: SeedabilityOfRandomSource,
    randomness_details: Vec<String>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct ResultOfBackendValidationRun {
    campaign_id: String,
    run_id: String,
    workload_id: String,
    simulation_id: Option<String>,
    warmup_simulation_id: Option<String>,
    simulation_status: String,
    requested_trials: u32,
    completed_trials: u32,
    requested_warmup_trials: u32,
    completed_warmup_trials: u32,
    master_seed: i64,
    source_sha256: String,
    option_configuration_sha256: String,
    agent_configuration_sha256: String,
    configuration_sha256: String,
    ludii_jar_sha256: String,
    profiling_mode: String,
    expected_java_version: String,
    process_capacity: usize,
    slots_per_process: usize,
    global_execution_slots: usize,
    started_at_unix_milliseconds: u128,
    measurement_started_at_unix_milliseconds: Option<u128>,
    measurement_finished_at_unix_milliseconds: u128,
    finished_at_unix_milliseconds: u128,
    measurement_elapsed_nanoseconds: Option<u128>,
    elapsed_nanoseconds: u128,
    abort_requested: bool,
}

struct WorkerOfBackendValidationProcess {
    peer: Peer,
    child: Arc<Mutex<Child>>,
    stdin: Arc<Mutex<Option<ChildStdin>>>,
    process_id: u32,
    jcmd_executable: PathBuf,
    native_memory_report_path: PathBuf,
    native_memory_tracking_enabled: bool,
    is_alive: Arc<AtomicBool>,
}

struct WriterOfBackendValidationProcess {
    stdin: Arc<Mutex<Option<ChildStdin>>>,
}

impl Write for WriterOfBackendValidationProcess {
    fn write(&mut self, bytes: &[u8]) -> io::Result<usize> {
        let mut stdin = self
            .stdin
            .lock()
            .map_err(|_| io::Error::other("The validation worker stdin lock was poisoned"))?;
        let stdin = stdin.as_mut().ok_or_else(|| {
            io::Error::new(
                io::ErrorKind::BrokenPipe,
                "The validation worker stdin is closed",
            )
        })?;
        stdin.write_all(bytes)?;
        Ok(bytes.len())
    }

    fn flush(&mut self) -> io::Result<()> {
        let mut stdin = self
            .stdin
            .lock()
            .map_err(|_| io::Error::other("The validation worker stdin lock was poisoned"))?;
        stdin
            .as_mut()
            .ok_or_else(|| {
                io::Error::new(
                    io::ErrorKind::BrokenPipe,
                    "The validation worker stdin is closed",
                )
            })?
            .flush()
    }
}

impl WorkerOfBackendValidationProcess {
    fn start(
        configuration: &ConfigurationOfBackendValidationRun,
        shard_number: usize,
    ) -> Result<Arc<Self>, String> {
        let log_directory = configuration.run_directory.join("logs");
        fs::create_dir_all(&log_directory)
            .map_err(|error| format!("Could not create worker log directory: {error}"))?;
        let stderr_path = log_directory.join(format!("shard-{shard_number}.stderr.log"));
        let stderr = File::create(&stderr_path)
            .map_err(|error| format!("Could not create worker stderr log: {error}"))?;
        let class_path = configuration.worker_library_directory.join("*");
        let trace_directory = configuration.run_directory.join("events");
        if matches!(configuration.profiling_mode.as_str(), "jfr" | "jfr+nmt") {
            fs::create_dir_all(configuration.run_directory.join("profiles"))
                .map_err(|error| format!("Could not create worker profile directory: {error}"))?;
        }
        let mut command = Command::new(&configuration.java_executable);
        let garbage_collection_log =
            format!("-Xlog:gc*:file=logs/gc-shard-{shard_number}-%p.log:time,uptime,level,tags");
        command
            .args(&configuration.jvm_arguments)
            .arg(garbage_collection_log);

        if matches!(configuration.profiling_mode.as_str(), "jfr" | "jfr+nmt") {
            command.arg(format!(
                "-XX:StartFlightRecording=filename=profiles/shard-{shard_number}.jfr,settings=profile,dumponexit=true"
            ));
        }
        let native_memory_tracking_enabled =
            matches!(configuration.profiling_mode.as_str(), "nmt" | "jfr+nmt");
        if native_memory_tracking_enabled {
            command.arg("-XX:NativeMemoryTracking=summary");
        }
        command
            .arg("-cp")
            .arg(class_path)
            .arg("com.gabdumal.volvelle.simulation.worker.MainKt")
            .current_dir(&configuration.run_directory)
            .env(
                "VOLVELLE_EXPERIMENTAL_TRIAL_SLOTS",
                configuration.slots_per_process.to_string(),
            )
            .env("VOLVELLE_BACKEND_TRACE_DIRECTORY", trace_directory)
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::from(stderr));
        assert!(
            matches!(
                configuration.profiling_mode.as_str(),
                "unprofiled" | "jfr" | "nmt" | "jfr+nmt"
            ),
            "profiling mode must be validated by the Phase 6 runner",
        );

        let mut child = command
            .spawn()
            .map_err(|error| format!("Could not start the Kotlin simulation worker: {error}"))?;
        let stdin = child
            .stdin
            .take()
            .ok_or_else(|| "The validation worker did not expose stdin".to_owned())?;
        let stdout = child
            .stdout
            .take()
            .ok_or_else(|| "The validation worker did not expose stdout".to_owned())?;
        let shared_stdin = Arc::new(Mutex::new(Some(stdin)));
        let writer = Framed::new(
            WriterOfBackendValidationProcess {
                stdin: Arc::clone(&shared_stdin),
            },
            Framing::ContentLength,
        );
        let endpoint = Endpoint::new(writer, Router::<()>::new(), ())
            .with_config(Config::new().with_request_timeout(Some(Duration::from_secs(86_400))));
        let peer = endpoint.peer();
        let is_alive = Arc::new(AtomicBool::new(true));
        let is_alive_for_reader = Arc::clone(&is_alive);
        thread::Builder::new()
            .name(format!("volvelle-validation-rpc-{shard_number}"))
            .spawn(move || {
                let mut endpoint = endpoint;
                let mut stdout = stdout;
                let mut buffer = [0_u8; 8_192];
                loop {
                    match stdout.read(&mut buffer) {
                        Ok(0) => break,
                        Ok(count) => {
                            if feed_stdout_bytes_into_endpoint(&mut endpoint, &buffer[..count])
                                .is_err()
                            {
                                break;
                            }
                        }
                        Err(error) if error.kind() == io::ErrorKind::Interrupted => continue,
                        Err(_) => break,
                    }
                }
                let _ = endpoint.finish();
                is_alive_for_reader.store(false, Ordering::Release);
            })
            .map_err(|error| format!("Could not start the worker RPC reader: {error}"))?;

        let process_id = child.id();
        let jcmd_executable = sibling_executable(&configuration.java_executable, "jcmd");
        let native_memory_report_path =
            log_directory.join(format!("shard-{shard_number}.native-memory.txt"));
        Ok(Arc::new(Self {
            peer,
            child: Arc::new(Mutex::new(child)),
            stdin: shared_stdin,
            process_id,
            jcmd_executable,
            native_memory_report_path,
            native_memory_tracking_enabled,
            is_alive,
        }))
    }
}

impl ServiceForLudiiTrialExecution for WorkerOfBackendValidationProcess {
    fn execute_trial(
        &self,
        request: &RequestToExecuteLudiiTrial,
    ) -> Result<ResponseOfLudiiTrialExecution, String> {
        let call = self
            .peer
            .request_typed(METHOD_OF_EXECUTE_LUDII_TRIAL, request)
            .map_err(|error| format!("Could not dispatch Trial through JSON-RPC: {error}"))?;
        let response = call
            .wait()
            .map_err(|error| format!("The JSON-RPC Trial request failed: {error:?}"))?;
        serde_json::from_str(response.as_str())
            .map_err(|error| format!("Could not decode the Kotlin Trial response: {error}"))
    }
}

impl WorkerOfLudiiTrialExecution for WorkerOfBackendValidationProcess {
    fn is_alive(&self) -> bool {
        self.is_alive.load(Ordering::Acquire)
    }

    fn shutdown(&self) {
        self.is_alive.store(false, Ordering::Release);
        if self.native_memory_tracking_enabled {
            let report = Command::new(&self.jcmd_executable)
                .arg(self.process_id.to_string())
                .args(["VM.native_memory", "summary"])
                .output();
            let contents = match report {
                Ok(output) => format!(
                    "exit code: {:?}\nstdout:\n{}\nstderr:\n{}",
                    output.status.code(),
                    String::from_utf8_lossy(&output.stdout),
                    String::from_utf8_lossy(&output.stderr),
                ),
                Err(error) => format!("Could not execute jcmd: {error}"),
            };
            if let Err(error) = fs::write(&self.native_memory_report_path, contents) {
                eprintln!("Could not save the NMT report: {error}");
            }
        }
        // EOF lets the worker drain and close its tracer/JFR recording instead of killing
        // the JVM before dumponexit and final telemetry can be flushed.
        if let Ok(mut stdin) = self.stdin.lock() {
            stdin.take();
        }
        if let Ok(mut child) = self.child.lock() {
            let deadline = Instant::now() + Duration::from_secs(15);
            loop {
                match child.try_wait() {
                    Ok(Some(_)) => break,
                    Ok(None) if Instant::now() < deadline => {
                        thread::sleep(Duration::from_millis(50))
                    }
                    _ => {
                        let _ = child.kill();
                        break;
                    }
                }
            }
            let _ = child.wait();
        }
    }
}

#[tokio::test]
#[ignore = "invoked by the Phase 6 backend validation runner"]
async fn phase6_backend_validation_driver() {
    let config_path = std::env::var_os("VOLVELLE_BACKEND_DRIVER_CONFIG")
        .map(PathBuf::from)
        .expect("VOLVELLE_BACKEND_DRIVER_CONFIG must point to the per-run JSON configuration");
    let config_bytes =
        fs::read(&config_path).expect("the Phase 6 run configuration must be readable");
    let configuration: ConfigurationOfBackendValidationRun =
        serde_json::from_slice(&config_bytes).expect("the Phase 6 run configuration must be valid");
    run_backend_validation_driver(configuration).await;
}

async fn run_backend_validation_driver(configuration: ConfigurationOfBackendValidationRun) {
    let repository_root = Path::new(env!("CARGO_MANIFEST_DIR"))
        .ancestors()
        .nth(2)
        .expect("the Tauri manifest must be nested two directories below the repository root");
    assert_architecture_is_frozen(repository_root);
    assert!(
        configuration.count_of_trials > 0,
        "a validation run must include measured Trials"
    );
    assert!(
        configuration.process_capacity > 0,
        "a validation run must have process capacity"
    );
    assert!(
        configuration.slots_per_process > 0,
        "a validation run must have local slots"
    );
    assert!(
        configuration.global_execution_slots > 0,
        "a validation run must have global slots"
    );
    assert!(
        configuration.global_execution_slots
            <= configuration.process_capacity * configuration.slots_per_process,
        "global Trial capacity cannot exceed the process/slot topology",
    );
    assert!(!configuration.workload.assignments.is_empty());
    assert!(
        configuration.workload.option_selections.is_empty(),
        "the current validation adapter only supports default Option selections"
    );
    assert!(matches!(
        configuration.profiling_mode.as_str(),
        "unprofiled" | "jfr" | "nmt" | "jfr+nmt"
    ));

    let source = fs::read_to_string(&configuration.workload.source_path)
        .expect("the configured workload source must be readable");
    let source_hash =
        hexadecimal_sha256(source.replace("\r\n", "\n").replace('\r', "\n").as_bytes());
    assert_eq!(
        source_hash, configuration.workload.source_sha256,
        "the source hash must match the reviewed workload registry entry",
    );
    fs::create_dir_all(&configuration.run_directory)
        .expect("the per-run artifact directory must be creatable");
    fs::create_dir_all(configuration.run_directory.join("events"))
        .expect("the event directory must be creatable");

    let started_at_unix_milliseconds = unix_time_milliseconds();
    let started_at = Instant::now();
    let (_database_directory, database, id_of_variant) =
        database_with_variant_using_source(&source).await;
    let configuration_for_factory = Arc::new(configuration.clone());
    let next_shard_number = Arc::new(AtomicUsize::new(1));
    let factory: Arc<FactoryOfLudiiTrialWorker> = Arc::new(move || {
        let shard_number = next_shard_number.fetch_add(1, Ordering::Relaxed);
        let worker =
            WorkerOfBackendValidationProcess::start(&configuration_for_factory, shard_number)?;
        Ok(worker as Arc<dyn WorkerOfLudiiTrialExecution>)
    });
    let coordinator = CoordinatorOfSimulations::with_worker_pool_topology(
        database.clone(),
        factory,
        configuration.process_capacity,
        configuration.slots_per_process,
        configuration.global_execution_slots,
        PublisherOfDatabaseChanges::without_application(),
        None,
    );
    let mut warmup_simulation_id = None;
    let mut completed_warmup_trials = 0;
    let mut measured_simulation_id = None;
    let mut simulation_status = "NotStarted".to_owned();
    let mut measurement_started_at_unix_milliseconds = None;
    let mut measurement_finished_at_unix_milliseconds = None;
    let mut measurement_elapsed_nanoseconds = None;
    let mut completed_trials = 0;
    let mut abort_requested = false;

    if configuration.warmup_trial_count > 0 {
        let mut warmup_configuration = configuration.clone();
        warmup_configuration.run_id = format!("{}-warmup", configuration.run_id);
        warmup_configuration.run_directory = configuration.run_directory.join("warmup");
        warmup_configuration.count_of_trials = configuration.warmup_trial_count;
        warmup_configuration.warmup_trial_count = 0;
        warmup_configuration.master_seed = configuration.master_seed.wrapping_add(1);
        fs::create_dir_all(&warmup_configuration.run_directory)
            .expect("the warm-up artifact directory must be creatable");
        let id_of_warmup_simulation =
            create_validation_simulation(&database, id_of_variant, &warmup_configuration).await;
        set_stable_trial_identity(
            &database,
            id_of_warmup_simulation,
            &warmup_configuration,
            "warmup",
        )
        .await;
        warmup_simulation_id = Some(id_of_warmup_simulation.to_string());
        coordinator.start_scheduler();
        coordinator.notify_queue_changed();
        let warmup_simulation = wait_for_simulation(
            &database,
            &coordinator,
            id_of_warmup_simulation,
            &configuration.abort_file,
        )
        .await;
        abort_requested = warmup_simulation.status() == StatusOfSimulation::Paused
            || configuration.abort_file.exists();
        simulation_status = format!("{:?}", warmup_simulation.status());
        let counts =
            write_trial_artifacts(&database, id_of_warmup_simulation, &warmup_configuration).await;
        completed_warmup_trials = counts.completed_trials;
        if !abort_requested {
            assert_eq!(
                warmup_simulation.status(),
                StatusOfSimulation::Completed,
                "warm-up Simulation must complete before measurement: {:?}",
                warmup_simulation.message_of_failure(),
            );
            assert_eq!(completed_warmup_trials, configuration.warmup_trial_count);
        }
    }

    if !abort_requested {
        let id_of_simulation =
            create_validation_simulation(&database, id_of_variant, &configuration).await;
        set_stable_trial_identity(&database, id_of_simulation, &configuration, "measured").await;
        measured_simulation_id = Some(id_of_simulation.to_string());
        measurement_started_at_unix_milliseconds = Some(unix_time_milliseconds());
        if configuration.warmup_trial_count == 0 {
            coordinator.start_scheduler();
        }
        record_coordinator_event(CoordinatorTraceEvent {
            event_type: "measurement_started",
            simulation_id: Some(&id_of_simulation.to_string()),
            trial_id: None,
            trial_index: None,
            attempt_id: None,
            worker_instance_id: None,
            slot_id: None,
            outcome: None,
        });
        let measurement_started = Instant::now();
        coordinator.notify_queue_changed();
        let measured_simulation = wait_for_simulation(
            &database,
            &coordinator,
            id_of_simulation,
            &configuration.abort_file,
        )
        .await;
        abort_requested = measured_simulation.status() == StatusOfSimulation::Paused
            || configuration.abort_file.exists();
        simulation_status = format!("{:?}", measured_simulation.status());
        if !abort_requested {
            assert_eq!(
                measured_simulation.status(),
                StatusOfSimulation::Completed,
                "the production coordinator path must complete the configured Simulation: {:?}",
                measured_simulation.message_of_failure(),
            );
        }
        let counts = write_trial_artifacts(&database, id_of_simulation, &configuration).await;
        completed_trials = counts.completed_trials;
        if !abort_requested {
            assert_eq!(completed_trials, configuration.count_of_trials);
        }
        measurement_finished_at_unix_milliseconds = Some(unix_time_milliseconds());
        measurement_elapsed_nanoseconds = Some(measurement_started.elapsed().as_nanos());
        record_coordinator_event(CoordinatorTraceEvent {
            event_type: "measurement_completed",
            simulation_id: Some(&id_of_simulation.to_string()),
            trial_id: None,
            trial_index: None,
            attempt_id: None,
            worker_instance_id: None,
            slot_id: None,
            outcome: Some(if abort_requested {
                "aborted"
            } else {
                "completed"
            }),
        });
    }

    if !abort_requested {
        coordinator.shutdown_all().await;
    }

    let ludii_jar = configuration
        .worker_library_directory
        .join("Ludii-1.3.14.jar");
    let ludii_jar_sha256 = hexadecimal_sha256(
        &fs::read(&ludii_jar).expect("the configured Ludii runtime JAR must be readable"),
    );
    let option_configuration_sha256 = hexadecimal_sha256(
        &serde_json::to_vec(&configuration.workload.option_selections)
            .expect("the Option configuration must serialize"),
    );
    let agent_configuration_sha256 = hexadecimal_sha256(
        &serde_json::to_vec(&configuration.workload.assignments)
            .expect("the agent configuration must serialize"),
    );
    let configuration_sha256 = hexadecimal_sha256(&config_bytes_for_hash(&configuration));
    let finished_at_unix_milliseconds = unix_time_milliseconds();
    let driver_result = ResultOfBackendValidationRun {
        campaign_id: configuration.campaign_id,
        run_id: configuration.run_id,
        workload_id: configuration.workload.id,
        simulation_id: measured_simulation_id,
        warmup_simulation_id,
        simulation_status,
        requested_trials: configuration.count_of_trials,
        completed_trials,
        requested_warmup_trials: configuration.warmup_trial_count,
        completed_warmup_trials,
        master_seed: configuration.master_seed,
        source_sha256: source_hash,
        option_configuration_sha256,
        agent_configuration_sha256,
        configuration_sha256,
        ludii_jar_sha256,
        profiling_mode: configuration.profiling_mode,
        expected_java_version: configuration.expected_java_version,
        process_capacity: configuration.process_capacity,
        slots_per_process: configuration.slots_per_process,
        global_execution_slots: configuration.global_execution_slots,
        started_at_unix_milliseconds,
        measurement_started_at_unix_milliseconds,
        measurement_finished_at_unix_milliseconds: measurement_finished_at_unix_milliseconds
            .unwrap_or_else(unix_time_milliseconds),
        finished_at_unix_milliseconds,
        measurement_elapsed_nanoseconds,
        elapsed_nanoseconds: started_at.elapsed().as_nanos(),
        abort_requested,
    };
    let result_path = configuration.run_directory.join("driver-result.json");
    fs::write(
        &result_path,
        serde_json::to_vec_pretty(&driver_result).expect("the driver result must serialize"),
    )
    .expect("the driver result must be persisted");
}

fn assert_architecture_is_frozen(repository_root: &Path) {
    let marker_path = repository_root.join("scripts/backend-validation/architecture-freeze.json");
    let marker_bytes = fs::read(&marker_path)
        .expect("Phase 6 execution requires a committed Phase 5 architecture-freeze marker");
    let marker: Value = serde_json::from_slice(&marker_bytes)
        .expect("the architecture-freeze marker must contain valid JSON");
    assert_eq!(
        marker.get("status").and_then(Value::as_str),
        Some("frozen"),
        "Phase 6 execution is blocked until Phase 5 is frozen",
    );
    let architecture_commit = marker
        .get("architectureCommit")
        .and_then(Value::as_str)
        .filter(|value| {
            value.len() == 40
                && value
                    .bytes()
                    .all(|byte| byte.is_ascii_digit() || (b'a'..=b'f').contains(&byte))
        })
        .expect("the freeze marker must contain a full architectureCommit hash");
    let validation = marker
        .get("validation")
        .and_then(Value::as_object)
        .expect("the freeze marker must contain validation statuses");
    for gate in ["phase0_5", "phase3", "phase3_5", "phase4", "phase5"] {
        assert_eq!(
            validation.get(gate).and_then(Value::as_str),
            Some("passed"),
            "Phase 6 execution requires {gate} focused validation to pass",
        );
    }
    let ancestor = Command::new("git")
        .args(["merge-base", "--is-ancestor", architecture_commit, "HEAD"])
        .current_dir(repository_root)
        .status()
        .expect("git must be available to verify the architecture-freeze commit");
    assert!(
        ancestor.success(),
        "the architecture-freeze commit must be an ancestor of HEAD"
    );
    let status = Command::new("git")
        .args(["status", "--porcelain", "--untracked-files=all"])
        .current_dir(repository_root)
        .output()
        .expect("git must be available to verify the repository working tree");
    assert!(
        status.status.success(),
        "git status must complete successfully"
    );
    assert!(
        status.stdout.is_empty(),
        "Phase 6 execution requires a clean committed working tree",
    );
}

async fn wait_for_simulation(
    database: &sqlx::SqlitePool,
    coordinator: &CoordinatorOfSimulations,
    id_of_simulation: IdOfSimulation,
    abort_file: &std::path::Path,
) -> crate::features::simulations::model::Simulation {
    tokio::time::timeout(Duration::from_secs(86_400), async {
        loop {
            if abort_file.exists() {
                coordinator.shutdown_all().await;
                break operations::get_simulation(database, id_of_simulation)
                    .await
                    .expect("the aborting Simulation must remain readable");
            }
            let simulation = operations::get_simulation(database, id_of_simulation)
                .await
                .expect("the running Simulation must remain readable");
            if simulation.status().is_terminal() {
                break simulation;
            }
            tokio::time::sleep(Duration::from_millis(10)).await;
        }
    })
    .await
    .expect("the end-to-end Simulation did not reach a terminal state")
}

async fn create_validation_simulation(
    database: &sqlx::SqlitePool,
    id_of_variant: crate::shared::domain::ids::IdOfVariant,
    configuration: &ConfigurationOfBackendValidationRun,
) -> IdOfSimulation {
    let mut assessments_of_agents = BTreeMap::new();
    let mut defaults_of_agents = BTreeMap::new();
    for assignment in &configuration.workload.assignments {
        assessments_of_agents.insert(
            assignment.registered_agent_name.clone(),
            AssessmentOfRandomSource {
                seedability: assignment.seedability,
                details: assignment.randomness_details.clone(),
            },
        );
        defaults_of_agents.insert(
            assignment.registered_agent_name.clone(),
            assignment.defaults.clone(),
        );
    }
    let assessment = AssessmentOfExecutionEnvironment {
        version_of_ludii: configuration.expected_ludii_version.clone(),
        version_of_java: configuration.expected_java_version.clone(),
        assessment_of_game_randomness: AssessmentOfRandomSource {
            seedability: configuration.workload.game_randomness_seedability,
            details: configuration.workload.game_randomness_details.clone(),
        },
        assessments_of_agents,
        defaults_of_agents,
    };
    let assignments = configuration
        .workload
        .assignments
        .iter()
        .map(|assignment| AssignmentRequestedByUser {
            number_of_player: assignment.number_of_player,
            registered_agent_name: assignment.registered_agent_name.clone(),
            configuration: assignment.configuration.clone(),
        })
        .collect();
    let simulation = operations::create_simulation(
        database,
        RequestToCreateSimulation {
            id_of_variant,
            name: format!(
                "Phase 6 {} {}",
                configuration.workload.id, configuration.run_id
            ),
            notes: "Generated by the Phase 6 backend validation driver.".to_owned(),
            count_of_trials_requested: configuration.count_of_trials,
            max_turns_per_player: configuration.workload.max_turns_per_player,
            assignments,
        },
        assessment,
    )
    .await
    .expect("the configured validation Simulation must be constructible");
    *simulation.id()
}

async fn set_stable_trial_identity(
    database: &sqlx::SqlitePool,
    id_of_simulation: IdOfSimulation,
    configuration: &ConfigurationOfBackendValidationRun,
    identity_role: &str,
) {
    sqlx::query("UPDATE simulations SET master_seed = ? WHERE id = ?")
        .bind(configuration.master_seed)
        .bind(id_of_simulation.to_string())
        .execute(database)
        .await
        .expect("the validation master seed must be persisted before dispatch");

    for number_of_trial in 1..=configuration.count_of_trials {
        let id_of_trial = deterministic_trial_id(
            &configuration.campaign_id,
            &format!(
                "{}:{}:rep-{}:{identity_role}",
                configuration.workload.id, configuration.mode, configuration.repetition,
            ),
            number_of_trial,
        );
        sqlx::query(
            "UPDATE trials_of_simulation SET id = ? WHERE id_of_simulation = ? AND number_of_trial = ?",
        )
        .bind(id_of_trial.to_string())
        .bind(id_of_simulation.to_string())
        .bind(i64::from(number_of_trial))
        .execute(database)
        .await
        .expect("the deterministic Trial identity must be stored before dispatch");
    }
}

fn deterministic_trial_id(campaign_id: &str, workload_id: &str, number_of_trial: u32) -> IdOfTrial {
    let digest =
        Sha256::digest(format!("{campaign_id}:{workload_id}:{number_of_trial}").as_bytes());
    let mut bytes = [0_u8; 16];
    bytes.copy_from_slice(&digest[..16]);
    bytes[6] = (bytes[6] & 0x0f) | 0x40;
    bytes[8] = (bytes[8] & 0x3f) | 0x80;
    let id = format!(
        "{:02x}{:02x}{:02x}{:02x}-{:02x}{:02x}-{:02x}{:02x}-{:02x}{:02x}-{:02x}{:02x}{:02x}{:02x}{:02x}{:02x}",
        bytes[0],
        bytes[1],
        bytes[2],
        bytes[3],
        bytes[4],
        bytes[5],
        bytes[6],
        bytes[7],
        bytes[8],
        bytes[9],
        bytes[10],
        bytes[11],
        bytes[12],
        bytes[13],
        bytes[14],
        bytes[15],
    );
    id.parse()
        .expect("the deterministic UUID must be a valid Trial ID")
}

async fn write_trial_artifacts(
    database: &sqlx::SqlitePool,
    id_of_simulation: IdOfSimulation,
    configuration: &ConfigurationOfBackendValidationRun,
) -> ResultOfBackendValidationRunCounts {
    let rows = sqlx::query(
        "SELECT trial.id, trial.number_of_trial, trial.status, trial.json_of_result, \
         attempt.id AS id_of_attempt, attempt.worker_instance_id, attempt.slot_index \
         FROM trials_of_simulation AS trial \
         LEFT JOIN trial_attempts AS attempt ON attempt.id_of_trial = trial.id \
         WHERE trial.id_of_simulation = ? ORDER BY trial.number_of_trial",
    )
    .bind(id_of_simulation.to_string())
    .fetch_all(database)
    .await
    .expect("the validation Trial records must be queryable");
    let mut csv = String::from(
        "trialId,trialIndex,gameSeed,status,attemptId,workerInstanceId,slotIndex,durationMilliseconds,sourceSha256,optionConfigurationSha256,agentConfigurationSha256,ludiiJarSha256\n",
    );
    let option_configuration_sha256 = hexadecimal_sha256(
        &serde_json::to_vec(&configuration.workload.option_selections)
            .expect("the Option configuration must serialize"),
    );
    let agent_configuration_sha256 = hexadecimal_sha256(
        &serde_json::to_vec(&configuration.workload.assignments)
            .expect("the agent configuration must serialize"),
    );
    let ludii_jar_sha256 = hexadecimal_sha256(
        &fs::read(
            configuration
                .worker_library_directory
                .join("Ludii-1.3.14.jar"),
        )
        .expect("the Ludii JAR must be readable"),
    );
    let mut completed_trials = 0_u32;
    for row in rows {
        let id_of_trial: String = row.get("id");
        let number_of_trial: i64 = row.get("number_of_trial");
        let status: String = row.get("status");
        let result: Option<String> = row.get("json_of_result");
        let id_of_attempt: Option<String> = row.get("id_of_attempt");
        let worker_instance_id: Option<String> = row.get("worker_instance_id");
        let slot_index: Option<i64> = row.get("slot_index");
        if status == "completed" || status == "truncated" {
            completed_trials += 1;
        }
        let seed = derive_seed_of_trial(configuration.master_seed, number_of_trial as u32);
        let duration = result
            .as_deref()
            .and_then(|value| serde_json::from_str::<Value>(value).ok())
            .and_then(|value| value.get("durationInMilliseconds").and_then(Value::as_u64));
        csv.push_str(&format!(
            "{},{},{},{},{},{},{},{},{},{},{},{}\n",
            csv_field(&id_of_trial),
            number_of_trial,
            seed,
            csv_field(&status),
            csv_field(id_of_attempt.as_deref().unwrap_or("")),
            csv_field(worker_instance_id.as_deref().unwrap_or("")),
            slot_index.map_or_else(String::new, |value| value.to_string()),
            duration.map_or_else(String::new, |value| value.to_string()),
            configuration.workload.source_sha256,
            option_configuration_sha256,
            agent_configuration_sha256,
            ludii_jar_sha256,
        ));
    }
    let path = configuration.run_directory.join("trials.csv");
    fs::write(path, csv).expect("the Trial artifact must be persisted");
    ResultOfBackendValidationRunCounts { completed_trials }
}

struct ResultOfBackendValidationRunCounts {
    completed_trials: u32,
}

fn sibling_executable(java_executable: &Path, executable: &str) -> PathBuf {
    let executable_name = if cfg!(windows) {
        format!("{executable}.exe")
    } else {
        executable.to_owned()
    };
    match java_executable
        .parent()
        .filter(|parent| !parent.as_os_str().is_empty())
    {
        Some(parent) => parent.join(executable_name),
        None => PathBuf::from(executable_name),
    }
}

fn csv_field(value: &str) -> String {
    if value.contains([',', '"', '\n', '\r']) {
        format!("\"{}\"", value.replace('"', "\"\""))
    } else {
        value.to_owned()
    }
}

fn config_bytes_for_hash(configuration: &ConfigurationOfBackendValidationRun) -> Vec<u8> {
    serde_json::to_vec(configuration).expect("the canonical run configuration must serialize")
}

fn hexadecimal_sha256(bytes: &[u8]) -> String {
    Sha256::digest(bytes)
        .iter()
        .map(|byte| format!("{byte:02x}"))
        .collect()
}

fn unix_time_milliseconds() -> u128 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_or(0, |duration| duration.as_millis())
}

fn feed_stdout_bytes_into_endpoint(
    endpoint: &mut Endpoint<(), Framed<WriterOfBackendValidationProcess>>,
    bytes: &[u8],
) -> Result<(), String> {
    let mut bytes_consumed = 0;
    while bytes_consumed < bytes.len() {
        let count_to_commit = match endpoint
            .next_read(Framing::ContentLength)
            .map_err(|error| error.to_string())?
        {
            Next::Read(read_buffer) => {
                let count = (bytes.len() - bytes_consumed).min(read_buffer.len());
                if count == 0 {
                    return Err("The RPC decoder returned an empty read buffer".to_owned());
                }
                read_buffer[..count]
                    .copy_from_slice(&bytes[bytes_consumed..bytes_consumed + count]);
                count
            }
            Next::Stopped => return Ok(()),
        };
        endpoint.commit(count_to_commit);
        bytes_consumed += count_to_commit;
    }
    if matches!(
        endpoint.next_read(Framing::ContentLength),
        Ok(Next::Read(_))
    ) {
        endpoint.commit(0);
    }
    Ok(())
}
