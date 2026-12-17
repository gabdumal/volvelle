//! Ignored end-to-end driver invoked by scripts/run_backend_validation.py.
//!
//! Unlike the focused fake-runtime coordinator tests, this driver launches the unified Kotlin
//! runtime JVM and sends Requests through the production Rust coordinator and RPC client. It
//! intentionally remains ignored during ordinary `cargo test` runs.

use std::{
    collections::BTreeMap,
    fs::{self, File},
    io::{self, Read, Write},
    path::{Path, PathBuf},
    process::{Child, ChildStdin, Command, Stdio},
    sync::{
        Arc, Mutex,
        atomic::{AtomicBool, Ordering},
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
            AssessmentOfRandomSource, AssignmentOfAgentToPlayer, AttributesOfSimulation,
            ConfigurationOfAgent, DefaultsOfAgent, SeedabilityOfRandomSource, Simulation,
            SnapshotOfVariant, StatusOfSimulation,
        },
        operations, persistence,
        test_support::database_with_variant_using_source_and_selections,
    },
    infrastructure::{
        backend_validation_trace::{CoordinatorTraceEvent, record_coordinator_event},
        database_changes::PublisherOfDatabaseChanges,
    },
    integrations::ludii_simulation::{
        GenerationOfLudiiTrialExecution, METHOD_OF_EXECUTE_LUDII_TRIAL, RequestToExecuteLudiiTrial,
        ResponseOfLudiiTrialExecution, ServiceForLudiiTrialExecution, WorkerOfLudiiTrialExecution,
    },
    shared::domain::ids::{IdOfRuntimeInstance, IdOfSimulation, IdOfTrial},
};

use super::{CoordinatorOfSimulations, FactoryOfLudiiRuntime};

const NAME_OF_WARMUP_VALIDATION_SIMULATION: &str = "benchmark warm-up";
const NAME_OF_MEASURED_VALIDATION_SIMULATION: &str = "benchmark measured";

#[derive(Clone, Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct ConfigurationOfBackendValidationRun {
    campaign_id: String,
    run_id: String,
    run_directory: PathBuf,
    workload: WorkloadOfBackendValidation,
    count_of_trials: u32,
    warmup_trial_count: u32,
    trial_seeds: Vec<i64>,
    warmup_trial_seeds: Vec<i64>,
    mode: String,
    saturation_minimum_duration_fraction: f64,
    repetition: u32,
    runtime_process_count: usize,
    trial_slot_count: usize,
    java_executable: PathBuf,
    runtime_library_directory: PathBuf,
    jvm_arguments: Vec<String>,
    profiling_mode: String,
    expected_java_version: String,
    expected_ludii_version: String,
    abort_file: PathBuf,
    measurement_stop_file: PathBuf,
    saturation_duration_seconds: Option<u64>,
}

#[derive(Clone, Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct WorkloadOfBackendValidation {
    id: String,
    maximum_concurrent_trials: usize,
    source_path: PathBuf,
    source_sha256: String,
    max_turns_per_player: Option<i32>,
    max_possible_moves: u64,
    game_randomness_seedability: SeedabilityOfRandomSource,
    game_randomness_details: Vec<String>,
    option_selections: Vec<OptionSelectionOfBackendValidation>,
    assignments: Vec<AssignmentOfBackendValidation>,
}

#[derive(Clone, Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct OptionSelectionOfBackendValidation {
    name_of_option: String,
    name_of_item: String,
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
    source_sha256: String,
    option_configuration_sha256: String,
    agent_configuration_sha256: String,
    configuration_sha256: String,
    ludii_jar_sha256: String,
    profiling_mode: String,
    expected_java_version: String,
    runtime_process_count: usize,
    trial_slot_count: usize,
    runtime_instance_id: Option<String>,
    started_at_unix_milliseconds: u128,
    measurement_started_at_unix_milliseconds: Option<u128>,
    measurement_finished_at_unix_milliseconds: u128,
    finished_at_unix_milliseconds: u128,
    measurement_elapsed_nanoseconds: Option<u128>,
    elapsed_nanoseconds: u128,
    abort_requested: bool,
    saturation_duration_reached: bool,
}

struct RuntimeProcessOfBackendValidation {
    peer: Peer,
    child: Arc<Mutex<Child>>,
    stdin: Arc<Mutex<Option<ChildStdin>>>,
    process_id: u32,
    runtime_instance_id: String,
    jcmd_executable: PathBuf,
    native_memory_report_path: PathBuf,
    native_memory_tracking_enabled: bool,
    is_alive: Arc<AtomicBool>,
}

struct WriterOfBackendValidationRuntime {
    stdin: Arc<Mutex<Option<ChildStdin>>>,
}

impl Write for WriterOfBackendValidationRuntime {
    fn write(&mut self, bytes: &[u8]) -> io::Result<usize> {
        let mut stdin = self
            .stdin
            .lock()
            .map_err(|_| io::Error::other("The validation runtime stdin lock was poisoned"))?;
        let stdin = stdin.as_mut().ok_or_else(|| {
            io::Error::new(
                io::ErrorKind::BrokenPipe,
                "The validation runtime stdin is closed",
            )
        })?;
        stdin.write_all(bytes)?;
        Ok(bytes.len())
    }

    fn flush(&mut self) -> io::Result<()> {
        let mut stdin = self
            .stdin
            .lock()
            .map_err(|_| io::Error::other("The validation runtime stdin lock was poisoned"))?;
        stdin
            .as_mut()
            .ok_or_else(|| {
                io::Error::new(
                    io::ErrorKind::BrokenPipe,
                    "The validation runtime stdin is closed",
                )
            })?
            .flush()
    }
}

impl RuntimeProcessOfBackendValidation {
    fn start(
        configuration: &ConfigurationOfBackendValidationRun,
        runtime_trace_directory: &Path,
    ) -> Result<Arc<Self>, String> {
        let log_directory = configuration.run_directory.join("logs");
        fs::create_dir_all(&log_directory)
            .map_err(|error| format!("Could not create runtime log directory: {error}"))?;
        let stderr_path = log_directory.join("runtime.stderr.log");
        let stderr = File::create(&stderr_path)
            .map_err(|error| format!("Could not create runtime stderr log: {error}"))?;
        let class_path = configuration.runtime_library_directory.join("*");
        if matches!(configuration.profiling_mode.as_str(), "jfr" | "jfr+nmt") {
            fs::create_dir_all(configuration.run_directory.join("profiles"))
                .map_err(|error| format!("Could not create runtime profile directory: {error}"))?;
        }
        let runtime_instance_id = IdOfRuntimeInstance::new_v4().to_string();
        let mut command = Command::new(&configuration.java_executable);
        let garbage_collection_log = "-Xlog:gc*:file=logs/gc-runtime-%p.log:time,uptime,level,tags";
        command
            .args(&configuration.jvm_arguments)
            .arg(garbage_collection_log);

        if matches!(configuration.profiling_mode.as_str(), "jfr" | "jfr+nmt") {
            command.arg(
                "-XX:StartFlightRecording=filename=profiles/runtime.jfr,settings=profile,dumponexit=true",
            );
        }
        let native_memory_tracking_enabled =
            matches!(configuration.profiling_mode.as_str(), "nmt" | "jfr+nmt");
        if native_memory_tracking_enabled {
            command.arg("-XX:NativeMemoryTracking=summary");
        }
        command
            .arg("-cp")
            .arg(class_path)
            .arg("com.gabdumal.volvelle.runtime.MainKt")
            .current_dir(&configuration.run_directory)
            .env(
                "VOLVELLE_BACKEND_TRACE_DIRECTORY",
                runtime_trace_directory.as_os_str(),
            )
            .env("VOLVELLE_RUNTIME_INSTANCE_ID", &runtime_instance_id)
            .env(
                "VOLVELLE_RUNTIME_TRIAL_SLOT_CAPACITY",
                configuration.trial_slot_count.to_string(),
            )
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::from(stderr));
        assert!(
            matches!(
                configuration.profiling_mode.as_str(),
                "unprofiled" | "jfr" | "nmt" | "jfr+nmt"
            ),
            "profiling mode must be validated by the benchmark runner",
        );

        let mut child = command
            .spawn()
            .map_err(|error| format!("Could not start the unified Kotlin runtime: {error}"))?;
        let stdin = child
            .stdin
            .take()
            .ok_or_else(|| "The validation runtime did not expose stdin".to_owned())?;
        let stdout = child
            .stdout
            .take()
            .ok_or_else(|| "The validation runtime did not expose stdout".to_owned())?;
        let shared_stdin = Arc::new(Mutex::new(Some(stdin)));
        let writer = Framed::new(
            WriterOfBackendValidationRuntime {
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
            .name("volvelle-validation-rpc-runtime".to_owned())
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
            .map_err(|error| format!("Could not start the runtime RPC reader: {error}"))?;

        let process_id = child.id();
        let jcmd_executable = sibling_executable(&configuration.java_executable, "jcmd");
        let native_memory_report_path = log_directory.join("runtime.native-memory.txt");
        Ok(Arc::new(Self {
            peer,
            child: Arc::new(Mutex::new(child)),
            stdin: shared_stdin,
            process_id,
            runtime_instance_id,
            jcmd_executable,
            native_memory_report_path,
            native_memory_tracking_enabled,
            is_alive,
        }))
    }
}

impl ServiceForLudiiTrialExecution for RuntimeProcessOfBackendValidation {
    fn execute_trial(
        &self,
        request: &RequestToExecuteLudiiTrial,
    ) -> Result<ResponseOfLudiiTrialExecution, String> {
        let call = self
            .peer
            .request_typed(METHOD_OF_EXECUTE_LUDII_TRIAL, request)
            .map_err(|error| format!("Could not dispatch trial through JSON-RPC: {error}"))?;
        let response = call
            .wait()
            .map_err(|error| format!("The JSON-RPC trial request failed: {error:?}"))?;
        serde_json::from_str(response.as_str())
            .map_err(|error| format!("Could not decode the Kotlin trial response: {error}"))
    }
}

impl WorkerOfLudiiTrialExecution for RuntimeProcessOfBackendValidation {
    fn acquire_generation(self: Arc<Self>) -> Result<GenerationOfLudiiTrialExecution, String> {
        if !self.is_alive() {
            return Err(
                "The backend-validation runtime process is no longer available.".to_owned(),
            );
        }
        let runtime_instance_id = self.runtime_instance_id.clone();
        let worker: Arc<dyn WorkerOfLudiiTrialExecution> = self;
        Ok(GenerationOfLudiiTrialExecution::new(
            worker,
            runtime_instance_id,
        ))
    }

    fn is_alive(&self) -> bool {
        self.is_alive.load(Ordering::Acquire)
    }

    fn retire(&self) {
        // The validation driver owns exactly one process and has no restart policy.
        self.shutdown();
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
        // EOF lets the runtime drain and close its tracer/JFR recording instead of killing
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
#[ignore = "invoked by the benchmark backend validation runner"]
async fn backend_validation_driver() {
    let config_path = std::env::var_os("VOLVELLE_BACKEND_DRIVER_CONFIG")
        .map(PathBuf::from)
        .expect("VOLVELLE_BACKEND_DRIVER_CONFIG must point to the per-run JSON configuration");
    let config_bytes =
        fs::read(&config_path).expect("the benchmark run configuration must be readable");
    let configuration: ConfigurationOfBackendValidationRun = serde_json::from_slice(&config_bytes)
        .expect("the benchmark run configuration must be valid");
    run_backend_validation_driver(configuration).await;
}

async fn run_backend_validation_driver(configuration: ConfigurationOfBackendValidationRun) {
    let repository_root = Path::new(env!("CARGO_MANIFEST_DIR"))
        .ancestors()
        .nth(2)
        .expect("the Tauri manifest must be nested two directories below the repository root");
    assert_architecture_is_approved(repository_root);
    assert!(
        configuration.count_of_trials > 0,
        "a validation run must include measured Trials"
    );
    assert_eq!(
        configuration.runtime_process_count, 1,
        "each benchmark campaign point must use exactly one runtime process",
    );
    assert!(
        configuration.trial_slot_count > 0,
        "a validation run must request at least one Trial slot",
    );
    assert!(
        configuration.mode != "saturation"
            || configuration
                .saturation_duration_seconds
                .is_some_and(|duration| duration > 0),
        "saturation runs must declare a positive steady-state measurement duration",
    );
    assert!(
        configuration.mode != "saturation"
            || (0.5..=1.0).contains(&configuration.saturation_minimum_duration_fraction),
        "saturation runs must declare a minimum measurement fraction between 0.5 and 1.0",
    );
    assert!(
        configuration.workload.maximum_concurrent_trials > 0,
        "the workload must declare a positive verified concurrency ceiling",
    );
    assert!(
        configuration.trial_slot_count <= configuration.workload.maximum_concurrent_trials,
        "the requested Trial-slot count must not exceed the workload's verified concurrency ceiling",
    );
    assert_eq!(
        configuration.workload.assignments.len(),
        2,
        "the workload matrix requires exactly two player assignments",
    );
    assert_eq!(
        configuration
            .workload
            .assignments
            .iter()
            .map(|assignment| assignment.number_of_player)
            .collect::<std::collections::BTreeSet<_>>(),
        [1_u32, 2_u32].into_iter().collect(),
        "the workload matrix must assign exactly players one and two",
    );
    assert!(
        configuration.workload.max_possible_moves > 0,
        "the workload must declare a positive maximum playout-move count",
    );
    assert!(
        configuration
            .workload
            .max_turns_per_player
            .is_some_and(|count| count > 0),
        "the workload must declare a positive per-player turn limit",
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
    // The single runtime is shared by warm-up and measured Simulations, so all JVM
    // lifecycle events belong to the campaign-level trace directory. Warm-up CSV
    // artifacts are nested under `warmup/`, but runtime events are not.
    let runtime_trace_directory = configuration.run_directory.join("events");
    fs::create_dir_all(&runtime_trace_directory).expect("the event directory must be creatable");

    let started_at_unix_milliseconds = unix_time_milliseconds();
    let started_at = Instant::now();
    let selections = configuration
        .workload
        .option_selections
        .iter()
        .map(|selection| {
            (
                selection.name_of_option.as_str(),
                selection.name_of_item.as_str(),
            )
        })
        .collect::<Vec<_>>();
    let (_database_directory, database, id_of_variant) =
        database_with_variant_using_source_and_selections(&source, &selections).await;
    let configuration_for_factory = Arc::new(configuration.clone());
    let runtime_trace_directory_for_factory = runtime_trace_directory.clone();
    let factory: Arc<FactoryOfLudiiRuntime> = Arc::new(move || {
        let runtime_process = RuntimeProcessOfBackendValidation::start(
            &configuration_for_factory,
            &runtime_trace_directory_for_factory,
        )?;
        Ok(runtime_process as Arc<dyn WorkerOfLudiiTrialExecution>)
    });
    let coordinator = CoordinatorOfSimulations::with_trial_slot_capacity(
        database.clone(),
        factory,
        configuration.trial_slot_count,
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
    let mut saturation_duration_reached = false;
    let mut completed_trials = 0;
    let mut runtime_instance_id: Option<String> = None;
    let mut abort_requested = false;

    if configuration.warmup_trial_count > 0 {
        let mut warmup_configuration = configuration.clone();
        warmup_configuration.run_id = format!("{}-warmup", configuration.run_id);
        warmup_configuration.run_directory = configuration.run_directory.join("warmup");
        warmup_configuration.count_of_trials = configuration.warmup_trial_count;
        warmup_configuration.warmup_trial_count = 0;
        warmup_configuration.trial_seeds = configuration.warmup_trial_seeds.clone();
        warmup_configuration.warmup_trial_seeds.clear();
        fs::create_dir_all(&warmup_configuration.run_directory)
            .expect("the warm-up artifact directory must be creatable");
        let id_of_warmup_simulation = create_validation_simulation(
            &database,
            id_of_variant,
            &warmup_configuration,
            NAME_OF_WARMUP_VALIDATION_SIMULATION,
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
            None,
            Instant::now(),
            None,
        )
        .await
        .0;
        abort_requested = warmup_simulation.status() == StatusOfSimulation::Paused
            || configuration.abort_file.exists();
        simulation_status = format!("{:?}", warmup_simulation.status());
        let counts = write_trial_artifacts(
            &database,
            id_of_warmup_simulation,
            &warmup_configuration,
            &runtime_trace_directory,
        )
        .await;
        completed_warmup_trials = counts.completed_trials;
        runtime_instance_id = counts.runtime_instance_id;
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
        let id_of_simulation = create_validation_simulation(
            &database,
            id_of_variant,
            &configuration,
            NAME_OF_MEASURED_VALIDATION_SIMULATION,
            "measured",
        )
        .await;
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
            runtime_instance_id: None,
            slot_index: None,
            outcome: None,
        });
        let measurement_started = Instant::now();
        coordinator.notify_queue_changed();
        let (measured_simulation, measured_elapsed_nanoseconds, duration_reached) =
            wait_for_simulation(
                &database,
                &coordinator,
                id_of_simulation,
                &configuration.abort_file,
                (configuration.mode == "saturation")
                    .then_some(configuration.measurement_stop_file.as_path()),
                measurement_started,
                Some(id_of_simulation),
            )
            .await;
        saturation_duration_reached = duration_reached;
        abort_requested = !saturation_duration_reached
            && (measured_simulation.status() == StatusOfSimulation::Paused
                || configuration.abort_file.exists());
        simulation_status = format!("{:?}", measured_simulation.status());
        if !abort_requested && !saturation_duration_reached {
            assert_eq!(
                measured_simulation.status(),
                StatusOfSimulation::Completed,
                "the production coordinator path must complete the configured Simulation: {:?}",
                measured_simulation.message_of_failure(),
            );
        }
        let counts = write_trial_artifacts(
            &database,
            id_of_simulation,
            &configuration,
            &runtime_trace_directory,
        )
        .await;
        completed_trials = counts.completed_trials;
        if let Some(measured_runtime_instance_id) = counts.runtime_instance_id {
            assert!(
                runtime_instance_id
                    .as_ref()
                    .is_none_or(|warmup_runtime_instance_id| warmup_runtime_instance_id
                        == &measured_runtime_instance_id),
                "warm-up and measured Trials must use the same runtime generation",
            );
            runtime_instance_id = Some(measured_runtime_instance_id);
        }
        if !abort_requested && !saturation_duration_reached {
            assert_eq!(completed_trials, configuration.count_of_trials);
        }
        let measurement_started_unix_milliseconds =
            measurement_started_at_unix_milliseconds.unwrap_or_else(unix_time_milliseconds);
        measurement_finished_at_unix_milliseconds = Some(
            measurement_started_unix_milliseconds
                .saturating_add(measured_elapsed_nanoseconds / 1_000_000),
        );
        measurement_elapsed_nanoseconds = Some(measured_elapsed_nanoseconds);
        if saturation_duration_reached {
            assert!(
                configuration.saturation_duration_seconds.is_some(),
                "a planned saturation stop must declare its target duration",
            );
            assert!(
                completed_trials < configuration.count_of_trials,
                "a planned saturation stop must leave queued Trials unconsumed",
            );
        }
    }

    if !abort_requested && !saturation_duration_reached {
        coordinator.shutdown_all().await;
    }

    let ludii_jar = configuration
        .runtime_library_directory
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
        source_sha256: source_hash,
        option_configuration_sha256,
        agent_configuration_sha256,
        configuration_sha256,
        ludii_jar_sha256,
        profiling_mode: configuration.profiling_mode,
        expected_java_version: configuration.expected_java_version,
        runtime_process_count: configuration.runtime_process_count,
        trial_slot_count: configuration.trial_slot_count,
        runtime_instance_id,
        started_at_unix_milliseconds,
        measurement_started_at_unix_milliseconds,
        measurement_finished_at_unix_milliseconds: measurement_finished_at_unix_milliseconds
            .unwrap_or_else(unix_time_milliseconds),
        finished_at_unix_milliseconds,
        measurement_elapsed_nanoseconds,
        elapsed_nanoseconds: started_at.elapsed().as_nanos(),
        abort_requested,
        saturation_duration_reached,
    };
    let result_path = configuration.run_directory.join("driver-result.json");
    fs::write(
        &result_path,
        serde_json::to_vec_pretty(&driver_result).expect("the driver result must serialize"),
    )
    .expect("the driver result must be persisted");
}

fn assert_architecture_is_approved(repository_root: &Path) {
    let marker_path = repository_root.join("scripts/backend-validation/architecture-approval.json");
    let marker_bytes = fs::read(&marker_path)
        .expect("benchmark execution requires an architecture-approval record");
    let marker: Value = serde_json::from_slice(&marker_bytes)
        .expect("the architecture-approval record must contain valid JSON");
    assert_eq!(
        marker.get("status").and_then(Value::as_str),
        Some("approved"),
        "benchmark execution is blocked until the runtime architecture is approved",
    );
}

async fn wait_for_simulation(
    database: &sqlx::SqlitePool,
    coordinator: &CoordinatorOfSimulations,
    id_of_simulation: IdOfSimulation,
    abort_file: &std::path::Path,
    measurement_stop_file: Option<&std::path::Path>,
    measurement_started: Instant,
    measured_simulation_id: Option<IdOfSimulation>,
) -> (crate::features::simulations::model::Simulation, u128, bool) {
    tokio::time::timeout(Duration::from_secs(86_400), async {
        loop {
            if abort_file.exists() {
                let elapsed = measurement_started.elapsed().as_nanos();
                if let Some(id) = measured_simulation_id {
                    record_coordinator_event(CoordinatorTraceEvent {
                        event_type: "measurement_completed",
                        simulation_id: Some(&id.to_string()),
                        trial_id: None,
                        trial_index: None,
                        attempt_id: None,
                        runtime_instance_id: None,
                        slot_index: None,
                        outcome: Some("aborted"),
                    });
                }
                coordinator.shutdown_all().await;
                let simulation = operations::get_simulation(database, id_of_simulation)
                    .await
                    .expect("the aborting Simulation must remain readable");
                break (simulation, elapsed, false);
            }
            if measurement_stop_file.is_some_and(|path| path.exists()) {
                let elapsed = measurement_started.elapsed().as_nanos();
                if let Some(id) = measured_simulation_id {
                    record_coordinator_event(CoordinatorTraceEvent {
                        event_type: "measurement_completed",
                        simulation_id: Some(&id.to_string()),
                        trial_id: None,
                        trial_index: None,
                        attempt_id: None,
                        runtime_instance_id: None,
                        slot_index: None,
                        outcome: Some("duration_reached"),
                    });
                }
                coordinator.shutdown_all().await;
                let simulation = operations::get_simulation(database, id_of_simulation)
                    .await
                    .expect("the duration-stopped Simulation must remain readable");
                break (simulation, elapsed, true);
            }
            let simulation = operations::get_simulation(database, id_of_simulation)
                .await
                .expect("the running Simulation must remain readable");
            if simulation.status().is_terminal() {
                let elapsed = measurement_started.elapsed().as_nanos();
                if let Some(id) = measured_simulation_id {
                    let outcome = if simulation.status() == StatusOfSimulation::Completed {
                        "completed"
                    } else {
                        "failed"
                    };
                    record_coordinator_event(CoordinatorTraceEvent {
                        event_type: "measurement_completed",
                        simulation_id: Some(&id.to_string()),
                        trial_id: None,
                        trial_index: None,
                        attempt_id: None,
                        runtime_instance_id: None,
                        slot_index: None,
                        outcome: Some(outcome),
                    });
                }
                break (simulation, elapsed, false);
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
    name: &str,
    identity_role: &str,
) -> IdOfSimulation {
    let stored_variant = persistence::get_variant_snapshot(database, id_of_variant)
        .await
        .expect("the validation Variant snapshot must be readable");
    let assignments = configuration
        .workload
        .assignments
        .iter()
        .map(|assignment| AssignmentOfAgentToPlayer {
            number_of_player: assignment.number_of_player,
            slot_of_agent: assignment.number_of_player,
            registered_agent_name: assignment.registered_agent_name.clone(),
            configuration: assignment.configuration.clone(),
            defaults_of_agent: assignment.defaults.clone(),
            assessment_of_randomness: AssessmentOfRandomSource {
                seedability: assignment.seedability,
                details: assignment.randomness_details.clone(),
            },
        })
        .collect();
    assert_eq!(
        configuration.trial_seeds.len(),
        configuration.count_of_trials as usize,
        "the validation seed plan must contain one seed per trial",
    );
    assert_eq!(
        configuration
            .trial_seeds
            .iter()
            .collect::<std::collections::HashSet<_>>()
            .len(),
        configuration.trial_seeds.len(),
        "the validation seed plan must contain unique seeds within the Simulation",
    );
    let simulation = Simulation::build(AttributesOfSimulation {
        name: name.to_owned(),
        notes: "Generated by the benchmark backend validation driver.".to_owned(),
        variant: SnapshotOfVariant {
            id: stored_variant.id,
            content_of_source: stored_variant.content_of_source,
            fingerprint_of_source_content: stored_variant.fingerprint_of_source_content,
            fingerprint: stored_variant.fingerprint,
            selections: stored_variant.selections,
        },
        count_of_trials_requested: configuration.count_of_trials,
        max_turns_per_player: configuration.workload.max_turns_per_player,
        assignments,
        assessment_of_game_randomness: AssessmentOfRandomSource {
            seedability: configuration.workload.game_randomness_seedability,
            details: configuration.workload.game_randomness_details.clone(),
        },
        version_of_ludii: configuration.expected_ludii_version.clone(),
        version_of_java: configuration.expected_java_version.clone(),
    })
    .expect("the configured validation Simulation must be constructible");

    let identity_scope = format!(
        "{}:{}:rep-{}:{identity_role}",
        configuration.workload.id, configuration.mode, configuration.repetition,
    );
    let trial_ids = (1..=configuration.count_of_trials)
        .map(|number_of_trial| {
            deterministic_trial_id(&configuration.campaign_id, &identity_scope, number_of_trial)
        })
        .collect::<Vec<_>>();

    let id_of_simulation = *simulation.id();
    persistence::insert_simulation_with_trial_ids_and_seeds(
        database,
        &simulation,
        &trial_ids,
        &configuration.trial_seeds,
    )
    .await
    .expect("the validation Simulation and immutable trial identities and seeds must be persisted");
    operations::get_simulation(database, id_of_simulation)
        .await
        .expect("the validation Simulation must be readable after insertion");
    id_of_simulation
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
        .expect("the deterministic UUID must be a valid trial ID")
}

async fn write_trial_artifacts(
    database: &sqlx::SqlitePool,
    id_of_simulation: IdOfSimulation,
    configuration: &ConfigurationOfBackendValidationRun,
    runtime_trace_directory: &Path,
) -> ResultOfBackendValidationRunCounts {
    let execution_durations_nanoseconds =
        read_runtime_execution_durations_nanoseconds(runtime_trace_directory);
    let rows = sqlx::query(
        "SELECT trial.id, trial.number_of_trial, trial.seed_of_game, trial.status, trial.json_of_result, \
         attempt.id AS id_of_attempt, attempt.runtime_instance_id, attempt.slot_index \
         FROM trials_of_simulation AS trial \
         LEFT JOIN trial_attempts AS attempt ON attempt.id_of_trial = trial.id \
         WHERE trial.id_of_simulation = ? ORDER BY trial.number_of_trial",
    )
    .bind(id_of_simulation.to_string())
    .fetch_all(database)
    .await
    .expect("the validation trial records must be queryable");
    let mut csv = String::from(concat!(
        "trialId,trialIndex,gameSeed,agent1Name,agent2Name,status,attemptId,runtimeInstanceId,slotIndex,",
        "runtimeExecutionDurationNanoseconds,playbackDurationMilliseconds,terminationReason,",
        "winnerPlayer,endType,player1Rank,player2Rank,countOfSetupMoves,countOfPlayoutMoves,",
        "player1Turns,player2Turns,agent1DecisionCount,agent1ThinkingTimeMilliseconds,",
        "agent2DecisionCount,agent2ThinkingTimeMilliseconds,totalAgentDecisionCount,",
        "totalAgentThinkingTimeMilliseconds,sourceSha256,optionConfigurationSha256,",
        "agentConfigurationSha256,ludiiJarSha256\n",
    ));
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
                .runtime_library_directory
                .join("Ludii-1.3.14.jar"),
        )
        .expect("the Ludii JAR must be readable"),
    );
    let mut completed_trials = 0_u32;
    let mut runtime_instance_ids = std::collections::BTreeSet::new();
    for row in rows {
        let id_of_trial: String = row.get("id");
        let number_of_trial: i64 = row.get("number_of_trial");
        let seed_of_game: i64 = row.get("seed_of_game");
        let status: String = row.get("status");
        let result: Option<String> = row.get("json_of_result");
        let id_of_attempt: Option<String> = row.get("id_of_attempt");
        let runtime_instance_id: Option<String> = row.get("runtime_instance_id");
        let slot_index: Option<i64> = row.get("slot_index");
        if let Some(runtime_instance_id) = runtime_instance_id
            .as_deref()
            .filter(|value| !value.is_empty())
        {
            runtime_instance_ids.insert(runtime_instance_id.to_owned());
        }
        if status == "completed" || status == "truncated" {
            completed_trials += 1;
        }
        let result_value = result
            .as_deref()
            .and_then(|value| serde_json::from_str::<Value>(value).ok());
        let playback_duration = result_value
            .as_ref()
            .and_then(|value| value.get("durationInMilliseconds"))
            .and_then(Value::as_u64);
        let result_field = |name: &str| result_value.as_ref().and_then(|value| value.get(name));
        let number_field = |name: &str| result_field(name).and_then(Value::as_u64);
        let string_field = |name: &str| result_field(name).and_then(Value::as_str).unwrap_or("");
        let player_turns = |player: u64| {
            metric_from_result_array(
                result_value.as_ref(),
                "turnsOfPlayers",
                "numberOfPlayer",
                player,
                "countOfTurns",
            )
        };
        let agent_decisions = |slot: u64| {
            metric_from_result_array(
                result_value.as_ref(),
                "timingsOfAgents",
                "slotOfAgent",
                slot,
                "countOfDecisions",
            )
        };
        let agent_thinking_time = |slot: u64| {
            metric_from_result_array(
                result_value.as_ref(),
                "timingsOfAgents",
                "slotOfAgent",
                slot,
                "totalThinkingTimeInMilliseconds",
            )
        };
        let agent_name = |player: u32| {
            configuration
                .workload
                .assignments
                .iter()
                .find(|assignment| assignment.number_of_player == player)
                .map(|assignment| assignment.registered_agent_name.as_str())
                .unwrap_or("")
        };
        let total_agent_decisions =
            agent_decisions(1).unwrap_or(0) + agent_decisions(2).unwrap_or(0);
        let total_agent_thinking_time =
            agent_thinking_time(1).unwrap_or(0) + agent_thinking_time(2).unwrap_or(0);
        if let Some(count_of_playout_moves) = number_field("countOfPlayoutMoves") {
            assert!(
                count_of_playout_moves <= configuration.workload.max_possible_moves,
                "Trial {id_of_trial} exceeded the workload maximum of {} playout moves",
                configuration.workload.max_possible_moves,
            );
        }
        if let Some(max_turns_per_player) = configuration.workload.max_turns_per_player {
            for number_of_player in [1_u64, 2_u64] {
                if let Some(count_of_turns) = player_turns(number_of_player) {
                    assert!(
                        count_of_turns <= max_turns_per_player as u64,
                        "Trial {id_of_trial} exceeded the {max_turns_per_player}-turn limit for player {number_of_player}",
                    );
                }
            }
        }
        csv.push_str(&format!(
            "{},{},{},{},{},{},{},{},{},{},{},{},{},{},{},{},{},{},{},{},{},{},{},{},{},{},{},{},{},{}\n",
            csv_field(&id_of_trial),
            number_of_trial,
            seed_of_game,
            csv_field(agent_name(1)),
            csv_field(agent_name(2)),
            csv_field(&status),
            csv_field(id_of_attempt.as_deref().unwrap_or("")),
            csv_field(runtime_instance_id.as_deref().unwrap_or("")),
            slot_index.map_or_else(String::new, |value| value.to_string()),
            execution_durations_nanoseconds
                .get(&id_of_trial)
                .map_or_else(String::new, u64::to_string),
            playback_duration.map_or_else(String::new, |value| value.to_string()),
            csv_field(string_field("terminationReason")),
            number_field("numberOfWinningPlayer")
                .map_or_else(String::new, |value| value.to_string()),
            csv_field(string_field("endType")),
            metric_from_result_array_f64(
                result_value.as_ref(),
                "ranking",
                "numberOfPlayer",
                1,
                "rank",
            )
            .map_or_else(String::new, |value| value.to_string()),
            metric_from_result_array_f64(
                result_value.as_ref(),
                "ranking",
                "numberOfPlayer",
                2,
                "rank",
            )
            .map_or_else(String::new, |value| value.to_string()),
            number_field("countOfSetupMoves").map_or_else(String::new, |value| value.to_string()),
            number_field("countOfPlayoutMoves").map_or_else(String::new, |value| value.to_string()),
            player_turns(1).map_or_else(String::new, |value| value.to_string()),
            player_turns(2).map_or_else(String::new, |value| value.to_string()),
            agent_decisions(1).map_or_else(String::new, |value| value.to_string()),
            agent_thinking_time(1).map_or_else(String::new, |value| value.to_string()),
            agent_decisions(2).map_or_else(String::new, |value| value.to_string()),
            agent_thinking_time(2).map_or_else(String::new, |value| value.to_string()),
            total_agent_decisions,
            total_agent_thinking_time,
            configuration.workload.source_sha256,
            option_configuration_sha256,
            agent_configuration_sha256,
            ludii_jar_sha256,
        ));
    }
    assert!(
        runtime_instance_ids.len() <= 1,
        "one campaign point must not span multiple runtime generations",
    );
    let path = configuration.run_directory.join("trials.csv");
    fs::write(path, csv).expect("the trial artifact must be persisted");
    ResultOfBackendValidationRunCounts {
        completed_trials,
        runtime_instance_id: runtime_instance_ids.into_iter().next(),
    }
}

/// Reads runtime execution intervals using monotonic timestamps from each JVM's own trace.
/// The interval includes request execution from `execution_started` through its terminal
/// event, but excludes coordinator admission and persistence time.
fn read_runtime_execution_durations_nanoseconds(events_directory: &Path) -> BTreeMap<String, u64> {
    let mut started: BTreeMap<String, (u64, u64)> = BTreeMap::new();
    let mut durations = BTreeMap::new();
    let Ok(entries) = fs::read_dir(events_directory) else {
        return durations;
    };

    for entry in entries.flatten() {
        let path = entry.path();
        if !path
            .file_name()
            .and_then(|name| name.to_str())
            .is_some_and(|name| name.starts_with("runtime-") && name.ends_with(".jsonl"))
        {
            continue;
        }
        let Ok(contents) = fs::read_to_string(path) else {
            continue;
        };
        for line in contents.lines() {
            let Ok(event) = serde_json::from_str::<Value>(line) else {
                continue;
            };
            let (Some(trial_id), Some(process_id), Some(monotonic_nanoseconds)) = (
                event.get("trialId").and_then(Value::as_str),
                event.get("processId").and_then(Value::as_u64),
                event.get("monotonicNanoseconds").and_then(Value::as_u64),
            ) else {
                continue;
            };

            match event.get("eventType").and_then(Value::as_str) {
                Some("execution_started") => {
                    started.insert(trial_id.to_owned(), (process_id, monotonic_nanoseconds));
                }
                Some("execution_completed" | "execution_failed" | "execution_cancelled") => {
                    if let Some((started_process_id, started_at)) = started.remove(trial_id)
                        && started_process_id == process_id
                        && let Some(duration) = monotonic_nanoseconds.checked_sub(started_at)
                    {
                        durations.insert(trial_id.to_owned(), duration);
                    }
                }
                _ => {}
            }
        }
    }
    durations
}

struct ResultOfBackendValidationRunCounts {
    completed_trials: u32,
    runtime_instance_id: Option<String>,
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

fn metric_from_result_array(
    result: Option<&Value>,
    array_field: &str,
    identity_field: &str,
    identity: u64,
    metric_field: &str,
) -> Option<u64> {
    result?
        .get(array_field)?
        .as_array()?
        .iter()
        .find(|item| item.get(identity_field).and_then(Value::as_u64) == Some(identity))?
        .get(metric_field)?
        .as_u64()
}

fn metric_from_result_array_f64(
    result: Option<&Value>,
    array_field: &str,
    identity_field: &str,
    identity: u64,
    metric_field: &str,
) -> Option<f64> {
    result?
        .get(array_field)?
        .as_array()?
        .iter()
        .find(|item| item.get(identity_field).and_then(Value::as_u64) == Some(identity))?
        .get(metric_field)?
        .as_f64()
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
    endpoint: &mut Endpoint<(), Framed<WriterOfBackendValidationRuntime>>,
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

#[cfg(test)]
mod tests {
    use std::{fs, time::SystemTime};

    use crate::shared::domain::text::{MAX_GRAPHEMES_OF_NAME, count_graphemes};

    use super::{
        NAME_OF_MEASURED_VALIDATION_SIMULATION, NAME_OF_WARMUP_VALIDATION_SIMULATION,
        read_runtime_execution_durations_nanoseconds,
    };

    #[test]
    fn generated_simulation_names_respect_the_domain_name_limit() {
        for name in [
            NAME_OF_WARMUP_VALIDATION_SIMULATION,
            NAME_OF_MEASURED_VALIDATION_SIMULATION,
        ] {
            assert!(
                count_graphemes(name) <= MAX_GRAPHEMES_OF_NAME,
                "validation simulation name exceeds the domain limit: {name}"
            );
        }
    }

    #[test]
    fn runtime_execution_duration_uses_one_jvms_monotonic_clock() {
        let nonce = SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .expect("system clock must be after the Unix epoch")
            .as_nanos();
        let directory = std::env::temp_dir().join(format!(
            "volvelle-runtime-duration-{}-{nonce}",
            std::process::id()
        ));
        fs::create_dir_all(&directory).expect("the temporary trace directory must be created");
        let trace = directory.join("runtime-test.jsonl");
        fs::write(
            &trace,
            concat!(
                "{\"processId\":41,\"trialId\":\"trial-1\",\"eventType\":\"execution_started\",\"monotonicNanoseconds\":100}\n",
                "{\"processId\":42,\"trialId\":\"trial-2\",\"eventType\":\"execution_started\",\"monotonicNanoseconds\":200}\n",
                "{\"processId\":41,\"trialId\":\"trial-1\",\"eventType\":\"execution_completed\",\"monotonicNanoseconds\":123556}\n",
                "{\"processId\":43,\"trialId\":\"trial-2\",\"eventType\":\"execution_completed\",\"monotonicNanoseconds\":300000}\n"
            ),
        )
        .expect("the temporary trace must be written");

        let durations = read_runtime_execution_durations_nanoseconds(&directory);

        assert_eq!(durations.get("trial-1"), Some(&123_456));
        assert!(!durations.contains_key("trial-2"));
        fs::remove_dir_all(directory).expect("the temporary trace directory must be removed");
    }

    #[test]
    fn shared_runtime_trace_contains_warmup_and_measured_trial_durations() {
        let nonce = SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .expect("system clock must be after the Unix epoch")
            .as_nanos();
        let run_directory = std::env::temp_dir().join(format!(
            "volvelle-shared-runtime-trace-{}-{nonce}",
            std::process::id()
        ));
        let runtime_trace_directory = run_directory.join("events");
        let warmup_artifact_directory = run_directory.join("warmup");
        fs::create_dir_all(&runtime_trace_directory)
            .expect("the campaign runtime trace directory must be created");
        fs::create_dir_all(&warmup_artifact_directory)
            .expect("the warm-up artifact directory must be created");
        let trace = runtime_trace_directory.join("runtime-test.jsonl");
        fs::write(
            &trace,
            concat!(
                "{\"processId\":41,\"trialId\":\"warmup-trial-1\",\"eventType\":\"execution_started\",\"monotonicNanoseconds\":100}\n",
                "{\"processId\":41,\"trialId\":\"warmup-trial-1\",\"eventType\":\"execution_completed\",\"monotonicNanoseconds\":200}\n",
                "{\"processId\":41,\"trialId\":\"measured-trial-1\",\"eventType\":\"execution_started\",\"monotonicNanoseconds\":300}\n",
                "{\"processId\":41,\"trialId\":\"measured-trial-1\",\"eventType\":\"execution_completed\",\"monotonicNanoseconds\":500}\n"
            ),
        )
        .expect("the shared runtime trace must be written");

        let durations = read_runtime_execution_durations_nanoseconds(&runtime_trace_directory);

        assert_eq!(durations.get("warmup-trial-1"), Some(&100));
        assert_eq!(durations.get("measured-trial-1"), Some(&200));
        assert!(
            read_runtime_execution_durations_nanoseconds(&warmup_artifact_directory.join("events"))
                .is_empty(),
            "warm-up artifact directories do not own separate runtime event traces"
        );
        fs::remove_dir_all(run_directory)
            .expect("the temporary campaign directory must be removed");
    }
}
