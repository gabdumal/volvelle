use serde::{Deserialize, Serialize, de::DeserializeOwned};
use specta::Type;

use crate::features::variants::materialization::{
    RequestToCompileGame, RequestToInspectGame, ResponseOfLudiiGameCompilation,
    ResponseOfLudiiGameInspection, SelectionOfOption, ServiceForLudiiGame,
};

use std::{
    env,
    io::{self, Write},
    path::{Path, PathBuf},
    process::Command as ProcessCommand,
    sync::{
        Arc, Mutex,
        atomic::{AtomicBool, Ordering},
    },
    time::{Duration, Instant},
};

use crate::infrastructure::jvm_memory::{AdmissionOfJvmProcesses, ReservationOfJvmProcess};
use crate::integrations::ludii_simulation::{
    METHOD_OF_EXECUTE_LUDII_TRIAL, RequestToExecuteLudiiTrial, ResponseOfLudiiTrialExecution,
    ServiceForLudiiTrialExecution, WorkerOfLudiiTrialExecution,
};
use rpc_io::{Config, Endpoint, Framed, Framing, Next, Peer, Router};
use tauri::{AppHandle, Manager, path::BaseDirectory};
use tauri_plugin_shell::{
    ShellExt,
    process::{CommandChild, CommandEvent},
};

const LIBRARY_OF_SIDECAR_RESOURCES: &str = "resources/ludii-service/sidecar/lib";
const LIBRARY_OF_SIMULATION_WORKER_RESOURCES: &str =
    "resources/ludii-service/simulation-worker/lib";
const MAIN_CLASS_OF_SERVICE: &str = "com.gabdumal.volvelle.sidecar.MainKt";
const MAIN_CLASS_OF_SIMULATION_WORKER: &str = "com.gabdumal.volvelle.simulation.worker.MainKt";
const NAME_OF_LUDII_JAR: &str = "Ludii-1.3.14.jar";
const MINIMUM_VERSION_OF_JAVA_MAJOR: u32 = 25;
const TIMEOUT_OF_RPC_REQUEST: Duration = Duration::from_secs(30);
const TIMEOUT_OF_SIMULATION_WORKER_REQUEST: Duration = Duration::from_secs(24 * 60 * 60);

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct RequestToInspectLudiiAgents<'a> {
    content_of_source: &'a str,
    selections: &'a [SelectionOfOption],
}

#[derive(Debug, Clone, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct LudiiRegisteredAgent {
    pub registered_name: String,
    pub class_name: Option<String>,
    pub friendly_name: Option<String>,
    pub default_max_seconds_per_move: Option<f64>,
    pub default_max_iterations_per_move: Option<i32>,
    pub default_max_search_depth_per_move: Option<i32>,
    pub default_leniency: Option<f64>,
    pub seedability: String,
    pub seedability_details: String,
    pub error: Option<String>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct RequestToInspectLudiiAgentConfigurations<'a> {
    registered_names: &'a [String],
}

#[derive(Debug, Clone, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct DiscoveryOfLudiiAgentsForGame {
    pub version: String,
    pub java_version: String,
    pub name_of_game: String,
    pub count_of_players: i32,
    pub is_alternating: bool,
    pub is_simultaneous: bool,
    pub is_stochastic: bool,
    pub game_randomness_seedability: String,
    pub game_randomness_seedability_details: String,
    pub registered_agent_names: Vec<String>,
    pub notes: Vec<String>,
}

#[derive(Clone)]
pub enum RuntimeOfLudii {
    /// The shared sidecar is started on the first inspection, compilation, or agent
    /// discovery request. Merely launching the desktop application does not start a JVM.
    Lazy {
        application_handle: AppHandle,
        admission_of_jvm_processes: AdmissionOfJvmProcesses,
        state: Arc<Mutex<Option<Result<StateOfLudiiService, String>>>>,
    },
    /// Dedicated, eagerly-created JVM shard leased from the reusable simulation pool.
    Running(StateOfLudiiService),
}

impl RuntimeOfLudii {
    pub fn start(
        application_handle: &AppHandle,
        admission_of_jvm_processes: AdmissionOfJvmProcesses,
    ) -> Self {
        Self::Lazy {
            application_handle: application_handle.clone(),
            admission_of_jvm_processes,
            state: Arc::new(Mutex::new(None)),
        }
    }

    /// Starts one separately supervised simulation JVM shard. The application-wide pool
    /// may reuse it for subsequent Trials and Simulations and may multiplex eligible Trial
    /// requests over its single RPC connection. Killing it cannot affect other shards or the
    /// shared prototype inspection/compilation sidecar.
    pub fn start_simulation_worker(
        application_handle: &AppHandle,
        admission_of_jvm_processes: AdmissionOfJvmProcesses,
    ) -> Result<Self, String> {
        StateOfLudiiService::start_with_main_class(
            application_handle,
            TIMEOUT_OF_SIMULATION_WORKER_REQUEST,
            MAIN_CLASS_OF_SIMULATION_WORKER,
            LIBRARY_OF_SIMULATION_WORKER_RESOURCES,
            admission_of_jvm_processes,
            "simulation_worker",
        )
        .map(Self::Running)
    }

    fn running_state(&self) -> Result<StateOfLudiiService, String> {
        match self {
            Self::Running(running_state) => Ok(running_state.clone()),
            Self::Lazy {
                application_handle,
                admission_of_jvm_processes,
                state,
            } => {
                let mut state = state
                    .lock()
                    .map_err(|_| "The Ludii sidecar state lock was poisoned.".to_owned())?;
                if state.is_none() {
                    *state = Some(StateOfLudiiService::start(
                        application_handle,
                        TIMEOUT_OF_RPC_REQUEST,
                        admission_of_jvm_processes.clone(),
                    ));
                }

                state
                    .as_ref()
                    .expect("the lazy Ludii runtime was initialized")
                    .clone()
            }
        }
    }

    fn peer_of_rpc(&self) -> Result<Peer, String> {
        self.running_state().map(|state| state.peer_of_rpc.clone())
    }

    fn request_typed<TRequest, TResponse>(
        &self,
        method: &str,
        request: &TRequest,
    ) -> Result<TResponse, String>
    where
        TRequest: Serialize + ?Sized,
        TResponse: DeserializeOwned,
    {
        let peer = self.peer_of_rpc()?;
        let call = peer
            .request_typed(method, request)
            .map_err(|error| format!("Could not send LudiiService request '{method}': {error}"))?;

        let started_at = Instant::now();
        match call.wait() {
            Ok(raw_response) => {
                let response = decode_ludii_response(method, raw_response.as_str())?;
                if matches!(method, "ludii.listAgentsForGame" | "ludii.inspectAgents") {
                    tracing::info!(
                        rpc_method = method,
                        elapsed_milliseconds = started_at.elapsed().as_millis() as u64,
                        "Ludii agent request completed"
                    );
                }
                Ok(response)
            }
            Err(error) => {
                if matches!(method, "ludii.listAgentsForGame" | "ludii.inspectAgents") {
                    tracing::warn!(
                        rpc_method = method,
                        elapsed_milliseconds = started_at.elapsed().as_millis() as u64,
                        error = ?error,
                        "Ludii agent request failed"
                    );
                }
                Err(format!(
                    "LudiiService request '{method}' did not complete successfully: {error:?}"
                ))
            }
        }
    }

    pub fn list_agents_for_game(
        &self,
        content_of_source: &str,
        selections: &[SelectionOfOption],
    ) -> Result<DiscoveryOfLudiiAgentsForGame, String> {
        self.request_typed(
            "ludii.listAgentsForGame",
            &RequestToInspectLudiiAgents {
                content_of_source,
                selections,
            },
        )
    }

    pub fn inspect_agents(
        &self,
        registered_names: &[String],
    ) -> Result<Vec<LudiiRegisteredAgent>, String> {
        self.request_typed(
            "ludii.inspectAgents",
            &RequestToInspectLudiiAgentConfigurations { registered_names },
        )
    }

    pub fn shutdown(&self) {
        match self {
            Self::Running(running_state) => running_state.shutdown(),
            Self::Lazy { state, .. } => {
                let running_state = state
                    .lock()
                    .ok()
                    .and_then(|mut state| state.take())
                    .and_then(Result::ok);
                if let Some(running_state) = running_state {
                    running_state.shutdown();
                }
            }
        }
    }
}

fn decode_ludii_response<TResponse: DeserializeOwned>(
    method: &str,
    raw_response: &str,
) -> Result<TResponse, String> {
    serde_json::from_str(raw_response).map_err(|error| {
        let bytes_around_error = hex_bytes_around_json_error(raw_response, &error);
        format!(
            "LudiiService response for '{method}' could not be decoded: {error}; \
             response_bytes={}; bytes_around_error_hex=[{bytes_around_error}]",
            raw_response.len(),
        )
    })
}

fn hex_bytes_around_json_error(raw_response: &str, error: &serde_json::Error) -> String {
    let bytes = raw_response.as_bytes();
    let start_of_line = raw_response
        .split_inclusive('\n')
        .take(error.line().saturating_sub(1))
        .map(str::len)
        .sum::<usize>();
    let offset = start_of_line
        .saturating_add(error.column().saturating_sub(1))
        .min(bytes.len());
    let start = offset.saturating_sub(12);
    let end = offset.saturating_add(12).min(bytes.len());

    bytes[start..end]
        .iter()
        .map(|byte| format!("{byte:02X}"))
        .collect::<Vec<_>>()
        .join(" ")
}

impl ServiceForLudiiGame for RuntimeOfLudii {
    fn inspect_game(
        &self,
        content_of_source: &str,
    ) -> Result<ResponseOfLudiiGameInspection, String> {
        self.request_typed(
            "game.inspect",
            &RequestToInspectGame {
                content_of_source: content_of_source.to_owned(),
            },
        )
    }

    fn compile_game(
        &self,
        content_of_source: &str,
        selections: &[SelectionOfOption],
    ) -> Result<ResponseOfLudiiGameCompilation, String> {
        self.request_typed(
            "game.compile",
            &RequestToCompileGame {
                content_of_source: content_of_source.to_owned(),
                selections: selections.to_vec(),
            },
        )
    }
}

#[derive(Clone)]
pub struct StateOfLudiiService {
    peer_of_rpc: Peer,
    process_of_ludii_service: SharedProcessOfLudiiService,
    is_process_alive: Arc<AtomicBool>,
    _memory_reservation: ReservationOfJvmProcess,
}

type SharedProcessOfLudiiService = Arc<Mutex<Option<CommandChild>>>;

impl StateOfLudiiService {
    fn start(
        application_handle: &AppHandle,
        request_timeout: Duration,
        admission_of_jvm_processes: AdmissionOfJvmProcesses,
    ) -> Result<Self, String> {
        Self::start_with_main_class(
            application_handle,
            request_timeout,
            MAIN_CLASS_OF_SERVICE,
            LIBRARY_OF_SIDECAR_RESOURCES,
            admission_of_jvm_processes,
            "shared_sidecar",
        )
    }

    fn start_with_main_class(
        application_handle: &AppHandle,
        request_timeout: Duration,
        main_class: &str,
        library_resource_path: &str,
        admission_of_jvm_processes: AdmissionOfJvmProcesses,
        process_kind: &'static str,
    ) -> Result<Self, String> {
        let directory_of_ludii_service_library =
            resolve_ludii_service_library_directory(application_handle, library_resource_path)?;
        let executable_of_java = resolve_java_executable()?;
        let memory_reservation = admission_of_jvm_processes.try_reserve(process_kind)?;
        let maximum_heap_argument = admission_of_jvm_processes.plan().maximum_heap_argument();

        let working_directory_of_ludii_service =
            application_handle.path().app_data_dir().map_err(|error| {
                format!("Could not resolve Volvelle's application data directory: {error}")
            })?;

        std::fs::create_dir_all(&working_directory_of_ludii_service).map_err(|error| {
            format!(
                "Could not create Volvelle's application data directory '{}': {error}",
                working_directory_of_ludii_service.display()
            )
        })?;

        let jar_classpath_of_ludii_service = directory_of_ludii_service_library.join("*");

        let (mut events_of_ludii_service_process, process_of_ludii_service) = application_handle
            .shell()
            .command(executable_of_java.as_os_str())
            .arg(maximum_heap_argument)
            .arg("-cp")
            .arg(jar_classpath_of_ludii_service.as_os_str())
            .arg(main_class)
            .current_dir(&working_directory_of_ludii_service)
            .set_raw_out(true)
            .set_process_group(true)
            .kill_on_drop(true)
            .spawn()
            .map_err(|error| format!("Could not start LudiiService with Java: {error}"))?;

        let shared_process_of_ludii_service = Arc::new(Mutex::new(Some(process_of_ludii_service)));
        let is_process_alive = Arc::new(AtomicBool::new(true));

        let writer_of_rpc_message = Framed::new(
            StdinOfLudiiServiceProcess {
                shared_process_of_ludii_service: Arc::clone(&shared_process_of_ludii_service),
            },
            Framing::ContentLength,
        );

        let endpoint_of_rpc = Endpoint::new(writer_of_rpc_message, Router::<()>::new(), ())
            .with_config(Config::new().with_request_timeout(Some(request_timeout)));

        let peer_of_rpc = endpoint_of_rpc.peer();
        let process_of_ludii_service_for_event_reader =
            Arc::clone(&shared_process_of_ludii_service);
        let is_process_alive_for_event_reader = Arc::clone(&is_process_alive);

        tauri::async_runtime::spawn(async move {
            let mut endpoint_of_rpc = endpoint_of_rpc;
            let mut should_terminate_ludii_service = false;

            while let Some(event_of_ludii_service_process) =
                events_of_ludii_service_process.recv().await
            {
                match event_of_ludii_service_process {
                    CommandEvent::Stdout(bytes_of_stdout) => {
                        if let Err(error) = feed_stdout_bytes_into_rpc_endpoint(
                            &mut endpoint_of_rpc,
                            &bytes_of_stdout,
                        ) {
                            eprintln!("LudiiService stdout/RPC failure: {error}");
                            should_terminate_ludii_service = true;
                            break;
                        }
                    }
                    CommandEvent::Stderr(bytes_of_stderr) => {
                        let message_of_stderr = String::from_utf8_lossy(&bytes_of_stderr);
                        eprintln!("LudiiService: {message_of_stderr}");
                    }
                    CommandEvent::Error(error) => {
                        eprintln!("LudiiService process error: {error}");
                        should_terminate_ludii_service = true;
                        break;
                    }
                    CommandEvent::Terminated(termination_status) => {
                        eprintln!(
                            "LudiiService terminated (code: {:?}, signal: {:?})",
                            termination_status.code, termination_status.signal
                        );
                        break;
                    }
                    _ => {}
                }
            }

            is_process_alive_for_event_reader.store(false, Ordering::Release);

            if should_terminate_ludii_service {
                endpoint_of_rpc.close();
                stop_ludii_service_process(&process_of_ludii_service_for_event_reader);
            } else if let Err(error) = endpoint_of_rpc.finish() {
                eprintln!("Ludii RPC connection closed with an error: {error}");
            }
        });

        tracing::info!(
            process_kind,
            maximum_heap_bytes = admission_of_jvm_processes.plan().maximum_heap_bytes,
            native_overhead_reservation_bytes =
                admission_of_jvm_processes.plan().native_overhead_bytes,
            "Started a Ludii JVM with an explicit maximum heap"
        );

        Ok(Self {
            peer_of_rpc,
            process_of_ludii_service: shared_process_of_ludii_service,
            is_process_alive,
            _memory_reservation: memory_reservation,
        })
    }

    fn is_alive(&self) -> bool {
        self.is_process_alive.load(Ordering::Acquire)
    }

    fn shutdown(&self) {
        self.is_process_alive.store(false, Ordering::Release);
        stop_ludii_service_process(&self.process_of_ludii_service);
    }
}

impl ServiceForLudiiTrialExecution for RuntimeOfLudii {
    fn execute_trial(
        &self,
        request: &RequestToExecuteLudiiTrial,
    ) -> Result<ResponseOfLudiiTrialExecution, String> {
        self.request_typed(METHOD_OF_EXECUTE_LUDII_TRIAL, request)
    }
}

impl WorkerOfLudiiTrialExecution for RuntimeOfLudii {
    fn is_alive(&self) -> bool {
        match self {
            Self::Running(state) => state.is_alive(),
            Self::Lazy { .. } => false,
        }
    }

    fn shutdown(&self) {
        RuntimeOfLudii::shutdown(self);
    }
}

fn resolve_ludii_service_library_directory(
    application_handle: &AppHandle,
    library_resource_path: &str,
) -> Result<PathBuf, String> {
    let bundled_library_directory = application_handle
        .path()
        .resolve(library_resource_path, BaseDirectory::Resource)
        .map_err(|error| format!("Could not resolve bundled LudiiService resources: {error}"))?;

    if contains_ludii_runtime_jar(&bundled_library_directory) {
        return Ok(bundled_library_directory);
    }

    #[cfg(debug_assertions)]
    {
        let development_library_directory =
            PathBuf::from(env!("CARGO_MANIFEST_DIR")).join(library_resource_path);

        if contains_ludii_runtime_jar(&development_library_directory) {
            return Ok(development_library_directory);
        }
    }

    Err(format!(
        concat!(
            "The bundled LudiiService application distribution is missing or incomplete. ",
            "Expected '{}' inside '{}'. Run client/prepare-ludii-service.sh before building."
        ),
        NAME_OF_LUDII_JAR,
        bundled_library_directory.display()
    ))
}

fn contains_ludii_runtime_jar(directory_of_ludii_service_library: &Path) -> bool {
    directory_of_ludii_service_library
        .join(NAME_OF_LUDII_JAR)
        .is_file()
}

fn resolve_java_executable() -> Result<PathBuf, String> {
    let name_of_java_executable = if cfg!(windows) { "java.exe" } else { "java" };
    let mut candidates_of_java_executable = Vec::new();

    if let Some(directory_of_java_home) = env::var_os("JAVA_HOME") {
        candidates_of_java_executable.push(
            PathBuf::from(directory_of_java_home)
                .join("bin")
                .join(name_of_java_executable),
        );
    }

    if let Some(variable_of_path_environment) = env::var_os("PATH") {
        candidates_of_java_executable.extend(
            env::split_paths(&variable_of_path_environment)
                .map(|directory| directory.join(name_of_java_executable)),
        );
    }

    #[cfg(target_os = "macos")]
    candidates_of_java_executable.push(PathBuf::from("/usr/bin/java"));

    let mut inspected_java_executables = std::collections::HashSet::new();
    let mut incompatible_java_runtime_errors = Vec::new();

    for candidate_of_java_executable in candidates_of_java_executable {
        if !inspected_java_executables.insert(candidate_of_java_executable.clone())
            || !candidate_of_java_executable.is_file()
        {
            continue;
        }

        match check_java_version(&candidate_of_java_executable) {
            Ok(()) => return Ok(candidate_of_java_executable),
            Err(error_of_java_version) => {
                incompatible_java_runtime_errors.push(error_of_java_version)
            }
        }
    }

    if incompatible_java_runtime_errors.is_empty() {
        Err(format!(
            "Java {MINIMUM_VERSION_OF_JAVA_MAJOR} or newer was not found. Install a compatible Java runtime and make '{}' available through JAVA_HOME or PATH, then restart Volvelle.",
            name_of_java_executable
        ))
    } else {
        Err(format!(
            "A Java executable was found, but no compatible Java {MINIMUM_VERSION_OF_JAVA_MAJOR}+ runtime was available:\n{}",
            incompatible_java_runtime_errors.join("\n")
        ))
    }
}

fn check_java_version(path_of_java_executable: &Path) -> Result<(), String> {
    let version_command_output = ProcessCommand::new(path_of_java_executable)
        .arg("-version")
        .output()
        .map_err(|error| {
            format!(
                "Found Java at '{}', but could not execute it: {error}",
                path_of_java_executable.display()
            )
        })?;

    let output_of_combined_version = format!(
        "{}\n{}",
        String::from_utf8_lossy(&version_command_output.stdout),
        String::from_utf8_lossy(&version_command_output.stderr)
    );

    if !version_command_output.status.success() {
        return Err(format!(
            "Java was found at '{}', but `java -version` failed:\n{}",
            path_of_java_executable.display(),
            output_of_combined_version.trim()
        ));
    }

    let major_version_of_java =
        parse_java_major_version(&output_of_combined_version).ok_or_else(|| {
            format!(
                "Could not determine the Java version from '{} -version' output:\n{}",
                path_of_java_executable.display(),
                output_of_combined_version.trim()
            )
        })?;

    if major_version_of_java < MINIMUM_VERSION_OF_JAVA_MAJOR {
        return Err(format!(
            "Volvelle's LudiiService requires Java {MINIMUM_VERSION_OF_JAVA_MAJOR} or newer, but Java {major_version_of_java} was found at '{}'. Install a compatible runtime and restart Volvelle.",
            path_of_java_executable.display()
        ));
    }

    Ok(())
}

fn parse_java_major_version(output_of_java_version: &str) -> Option<u32> {
    for version_line in output_of_java_version.lines() {
        let quoted_or_numeric_version = version_line.split('"').nth(1).or_else(|| {
            version_line.split_whitespace().find(|version_token| {
                version_token
                    .chars()
                    .next()
                    .is_some_and(|first_character| first_character.is_ascii_digit())
            })
        });
        let Some(quoted_or_numeric_version) = quoted_or_numeric_version else {
            continue;
        };

        let normalized_version = quoted_or_numeric_version
            .strip_prefix("1.")
            .unwrap_or(quoted_or_numeric_version);
        let major_version_digits: String = normalized_version
            .chars()
            .take_while(|character| character.is_ascii_digit())
            .collect();

        if let Ok(major_version_of_java) = major_version_digits.parse::<u32>() {
            return Some(major_version_of_java);
        }
    }

    None
}

struct StdinOfLudiiServiceProcess {
    shared_process_of_ludii_service: SharedProcessOfLudiiService,
}

impl Write for StdinOfLudiiServiceProcess {
    fn write(&mut self, bytes_of_rpc_message: &[u8]) -> io::Result<usize> {
        let mut guard_of_ludii_service_process = self
            .shared_process_of_ludii_service
            .lock()
            .map_err(|_| io::Error::other("Ludii child-process lock was poisoned"))?;

        let process_of_ludii_service =
            guard_of_ludii_service_process.as_mut().ok_or_else(|| {
                io::Error::new(io::ErrorKind::BrokenPipe, "LudiiService is not running")
            })?;

        process_of_ludii_service
            .write(bytes_of_rpc_message)
            .map_err(|error| io::Error::new(io::ErrorKind::BrokenPipe, error.to_string()))?;

        Ok(bytes_of_rpc_message.len())
    }

    fn flush(&mut self) -> io::Result<()> {
        Ok(())
    }
}

fn feed_stdout_bytes_into_rpc_endpoint(
    endpoint_of_rpc: &mut Endpoint<(), Framed<StdinOfLudiiServiceProcess>>,
    bytes_of_stdout: &[u8],
) -> Result<(), String> {
    let mut bytes_consumed_from_stdout = 0;

    while bytes_consumed_from_stdout < bytes_of_stdout.len() {
        let bytes_to_commit_of_read_buffer = match endpoint_of_rpc
            .next_read(Framing::ContentLength)
            .map_err(|error| error.to_string())?
        {
            Next::Read(buffer_of_rpc_read) => {
                let bytes_to_commit_of_read_buffer = (bytes_of_stdout.len()
                    - bytes_consumed_from_stdout)
                    .min(buffer_of_rpc_read.len());
                if bytes_to_commit_of_read_buffer == 0 {
                    return Err("RPC decoder returned an empty read buffer".to_owned());
                }

                let bytes_of_next_stdout = &bytes_of_stdout[bytes_consumed_from_stdout
                    ..bytes_consumed_from_stdout + bytes_to_commit_of_read_buffer];
                buffer_of_rpc_read[..bytes_to_commit_of_read_buffer]
                    .copy_from_slice(bytes_of_next_stdout);
                bytes_to_commit_of_read_buffer
            }
            Next::Stopped => return Ok(()),
        };

        endpoint_of_rpc.commit(bytes_to_commit_of_read_buffer);
        bytes_consumed_from_stdout += bytes_to_commit_of_read_buffer;
    }

    match endpoint_of_rpc
        .next_read(Framing::ContentLength)
        .map_err(|error| error.to_string())?
    {
        Next::Read(_) => endpoint_of_rpc.commit(0),
        Next::Stopped => {}
    }

    Ok(())
}

fn stop_ludii_service_process(shared_process_of_ludii_service: &SharedProcessOfLudiiService) {
    let process_of_ludii_service = match shared_process_of_ludii_service.lock() {
        Ok(mut guard_of_ludii_service_process) => guard_of_ludii_service_process.take(),
        Err(error) => {
            eprintln!("Could not lock the Ludii child process for shutdown: {error}");
            None
        }
    };

    if let Some(process_of_ludii_service) = process_of_ludii_service
        && let Err(error) = process_of_ludii_service.kill()
    {
        eprintln!("Could not terminate the LudiiService: {error}");
    }
}

#[cfg(test)]
mod tests {
    use super::{
        DiscoveryOfLudiiAgentsForGame, hex_bytes_around_json_error, parse_java_major_version,
    };

    #[test]
    fn reports_only_hex_bytes_around_an_invalid_response_position() {
        let raw_response = r#"{"privateLabel":"do not include","value": }"#;
        let error = serde_json::from_str::<serde_json::Value>(raw_response).unwrap_err();

        let context = hex_bytes_around_json_error(raw_response, &error);

        assert!(context.contains("7D"));
        assert!(!context.contains("privateLabel"));
        assert!(!context.contains("do not include"));
    }

    #[test]
    fn deserializes_noun_first_ludii_agent_metadata_fields() {
        let response = serde_json::json!({
            "version": "1.3.14",
            "javaVersion": "25",
            "nameOfGame": "Tic-Tac-Toe",
            "countOfPlayers": 2,
            "isAlternating": true,
            "isSimultaneous": false,
            "isStochastic": false,
            "gameRandomnessSeedability": "GUARANTEED",
            "gameRandomnessSeedabilityDetails": "All game random sources are seeded.",
            "registeredAgentNames": [],
            "notes": []
        });

        let metadata: DiscoveryOfLudiiAgentsForGame = serde_json::from_value(response).unwrap();

        assert_eq!(metadata.name_of_game, "Tic-Tac-Toe");
        assert_eq!(metadata.count_of_players, 2);
    }

    #[test]
    fn deserializes_lightweight_game_filtered_agent_names() {
        let response = serde_json::json!({
            "version": "1.3.14",
            "javaVersion": "25.0.5",
            "nameOfGame": "Tic-Tac-Toe",
            "countOfPlayers": 2,
            "isAlternating": true,
            "isSimultaneous": false,
            "isStochastic": false,
            "gameRandomnessSeedability": "GUARANTEED",
            "gameRandomnessSeedabilityDetails": "Context RNG is restored before game start.",
            "registeredAgentNames": ["Random", "UCT"],
            "notes": ["Names come from Ludii's game-filtered registry."]
        });

        let metadata: DiscoveryOfLudiiAgentsForGame = serde_json::from_value(response).unwrap();
        assert_eq!(
            metadata.registered_agent_names,
            vec!["Random".to_owned(), "UCT".to_owned()]
        );
        assert_eq!(metadata.notes.len(), 1);
    }

    #[test]
    fn parses_modern_openjdk_version() {
        assert_eq!(
            parse_java_major_version("openjdk version \"25.0.1\" 2025-10-21"),
            Some(25)
        );
    }

    #[test]
    fn parses_legacy_java_version() {
        assert_eq!(
            parse_java_major_version("java version \"1.8.0_432\""),
            Some(8)
        );
    }

    #[test]
    fn parses_early_access_version() {
        assert_eq!(
            parse_java_major_version("openjdk version \"26-ea\""),
            Some(26)
        );
    }
}
