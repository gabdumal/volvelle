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

use crate::infrastructure::jvm_memory::ConfigurationOfLudiiJvm;
use crate::integrations::ludii_simulation::{
    GenerationOfLudiiTrialExecution, METHOD_OF_EXECUTE_LUDII_TRIAL, RequestToExecuteLudiiTrial,
    ResponseOfLudiiTrialExecution, ServiceForLudiiTrialExecution, WorkerOfLudiiTrialExecution,
};
use crate::shared::domain::ids::IdOfRuntimeInstance;
use rpc_io::{CallError, Config, Endpoint, Error as RpcError, Framed, Framing, Next, Peer, Router};
use tauri::{AppHandle, Manager, path::BaseDirectory};
use tauri_plugin_shell::{
    ShellExt,
    process::{CommandChild, CommandEvent},
};

const LIBRARY_OF_LUDII_RUNTIME_RESOURCES: &str = "resources/ludii-service/runtime/lib";
const MAIN_CLASS_OF_LUDII_RUNTIME: &str = "com.gabdumal.volvelle.runtime.MainKt";
const NAME_OF_LUDII_JAR: &str = "Ludii-1.3.14.jar";
const MINIMUM_VERSION_OF_JAVA_MAJOR: u32 = 25;
const TIMEOUT_OF_LUDII_RUNTIME_REQUEST: Duration = Duration::from_secs(24 * 60 * 60);
const TIMEOUT_OF_LUDII_PROTOCOL_HANDSHAKE: Duration = Duration::from_secs(15);
const PROTOCOL_MAJOR_VERSION: u32 = 1;
const METHOD_OF_GET_WORKER_PROTOCOL_INFO: &str = "worker.getProtocolInfo";

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct ResponseOfWorkerProtocolInfo {
    protocol_major_version: u32,
    compatible: bool,
}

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
pub struct RuntimeOfLudii {
    inner: Arc<InnerOfLudiiRuntime>,
}

struct InnerOfLudiiRuntime {
    application_handle: AppHandle,
    configuration_of_ludii_jvm: ConfigurationOfLudiiJvm,
    state: Mutex<Option<StateOfLudiiService>>,
    is_shutdown: AtomicBool,
}

impl RuntimeOfLudii {
    /// Creates one lazy, application-wide runtime supervisor. Inspection, compilation,
    /// agent discovery, and trial execution all share this object and child process.
    pub fn new(
        application_handle: &AppHandle,
        configuration_of_ludii_jvm: ConfigurationOfLudiiJvm,
    ) -> Self {
        Self {
            inner: Arc::new(InnerOfLudiiRuntime {
                application_handle: application_handle.clone(),
                configuration_of_ludii_jvm,
                state: Mutex::new(None),
                is_shutdown: AtomicBool::new(false),
            }),
        }
    }

    fn running_state(&self) -> Result<StateOfLudiiService, String> {
        if self.inner.is_shutdown.load(Ordering::Acquire) {
            return Err("The Ludii runtime has been shut down.".to_owned());
        }

        let mut state = self
            .inner
            .state
            .lock()
            .map_err(|_| "The Ludii runtime state lock was poisoned.".to_owned())?;

        if let Some(running_state) = state.as_ref() {
            if running_state.is_alive() {
                return Ok(running_state.clone());
            }

            // Do not overlap JVM generations. The process event reader marks this
            // generation terminated only after its child has exited or been killed.
            running_state.wait_until_terminated()?;
            state.take();
        }

        if self.inner.is_shutdown.load(Ordering::Acquire) {
            return Err("The Ludii runtime has been shut down.".to_owned());
        }

        let running_state = StateOfLudiiService::start(
            &self.inner.application_handle,
            TIMEOUT_OF_LUDII_RUNTIME_REQUEST,
            self.inner.configuration_of_ludii_jvm,
        )?;
        if let Err(error) = running_state.verify_protocol_compatibility() {
            running_state.shutdown();
            if let Err(termination_error) = running_state.wait_until_terminated() {
                tracing::error!(
                    %termination_error,
                    "Could not confirm incompatible Ludii worker termination"
                );
            }
            return Err(error);
        }
        *state = Some(running_state.clone());
        Ok(running_state)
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
        let state = self.running_state()?;
        let runtime_instance_id = state.runtime_instance_id().to_owned();
        let call = match state.peer_of_rpc.request_typed(method, request) {
            Ok(call) => call,
            Err(error) => {
                if matches!(
                    &error,
                    RpcError::Io(_) | RpcError::Frame(_) | RpcError::Closed
                ) {
                    self.retire_generation(&runtime_instance_id);
                }
                return Err(format!(
                    "Could not send LudiiService request '{method}': {error}"
                ));
            }
        };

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
                if matches!(&error, CallError::TimedOut | CallError::Closed) {
                    self.retire_generation(&runtime_instance_id);
                }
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

    /// Retires the current process generation but leaves the supervisor restartable.
    pub fn retire(&self) {
        if let Ok(state) = self.inner.state.lock()
            && let Some(state) = state.as_ref()
        {
            state.shutdown();
        }
    }

    /// A stale lease may finish after a replacement generation has started. Retire only
    /// the generation captured by that lease; never shut down the replacement process.
    fn retire_generation(&self, runtime_instance_id: &str) {
        if let Ok(state) = self.inner.state.lock()
            && let Some(state) = state.as_ref()
            && state.runtime_instance_id() == runtime_instance_id
        {
            state.shutdown();
        }
    }

    /// Permanently prevents new generations and terminates the one current child.
    pub fn shutdown(&self) {
        self.inner.is_shutdown.store(true, Ordering::Release);
        if let Ok(state) = self.inner.state.lock()
            && let Some(state) = state.as_ref()
        {
            state.shutdown();
        }
    }

    /// Waits for the child-process monitor to confirm OS-level termination.
    /// Call only after active trial RPCs have drained and admission has closed.
    pub fn shutdown_and_wait(&self) {
        self.shutdown();
        let state = self.inner.state.lock().ok().and_then(|state| state.clone());
        if let Some(state) = state
            && let Err(error) = state.wait_until_terminated()
        {
            tracing::error!(%error, "Could not confirm Ludii runtime termination");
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
    is_retiring: Arc<AtomicBool>,
    termination: Arc<(Mutex<bool>, std::sync::Condvar)>,
    runtime_instance_id: String,
}

type SharedProcessOfLudiiService = Arc<Mutex<Option<CommandChild>>>;

impl StateOfLudiiService {
    fn start(
        application_handle: &AppHandle,
        request_timeout: Duration,
        configuration_of_ludii_jvm: ConfigurationOfLudiiJvm,
    ) -> Result<Self, String> {
        let directory_of_ludii_service_library = resolve_ludii_service_library_directory(
            application_handle,
            LIBRARY_OF_LUDII_RUNTIME_RESOURCES,
        )?;
        let executable_of_java = resolve_java_executable()?;
        let maximum_heap_argument = configuration_of_ludii_jvm.maximum_heap_argument();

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
        let runtime_instance_id = IdOfRuntimeInstance::new_v4().to_string();
        let (mut events_of_ludii_service_process, process_of_ludii_service) = application_handle
            .shell()
            .command(executable_of_java.as_os_str())
            .arg(maximum_heap_argument)
            .arg("-cp")
            .arg(jar_classpath_of_ludii_service.as_os_str())
            .arg(MAIN_CLASS_OF_LUDII_RUNTIME)
            .env("VOLVELLE_RUNTIME_INSTANCE_ID", runtime_instance_id.clone())
            .current_dir(&working_directory_of_ludii_service)
            .set_raw_out(true)
            .set_process_group(true)
            .kill_on_drop(true)
            .spawn()
            .map_err(|error| format!("Could not start LudiiService with Java: {error}"))?;

        let shared_process_of_ludii_service = Arc::new(Mutex::new(Some(process_of_ludii_service)));
        let is_process_alive = Arc::new(AtomicBool::new(true));
        let is_retiring = Arc::new(AtomicBool::new(false));
        let termination = Arc::new((Mutex::new(false), std::sync::Condvar::new()));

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
        let termination_for_event_reader = Arc::clone(&termination);

        tauri::async_runtime::spawn(async move {
            let mut endpoint_of_rpc = endpoint_of_rpc;
            let mut process_terminated = false;
            let mut should_terminate_ludii_service = false;

            while let Some(event_of_ludii_service_process) =
                events_of_ludii_service_process.recv().await
            {
                match event_of_ludii_service_process {
                    CommandEvent::Stdout(bytes_of_stdout) if !should_terminate_ludii_service => {
                        if let Err(error) = feed_stdout_bytes_into_rpc_endpoint(
                            &mut endpoint_of_rpc,
                            &bytes_of_stdout,
                        ) {
                            eprintln!("LudiiService stdout/RPC failure: {error}");
                            should_terminate_ludii_service = true;
                            endpoint_of_rpc.close();
                            stop_ludii_service_process(&process_of_ludii_service_for_event_reader);
                        }
                    }
                    CommandEvent::Stdout(_) => {}
                    CommandEvent::Stderr(bytes_of_stderr) => {
                        let message_of_stderr = String::from_utf8_lossy(&bytes_of_stderr);
                        eprintln!("LudiiService: {message_of_stderr}");
                    }
                    CommandEvent::Error(error) => {
                        eprintln!("LudiiService process error: {error}");
                        if !should_terminate_ludii_service {
                            should_terminate_ludii_service = true;
                            endpoint_of_rpc.close();
                            stop_ludii_service_process(&process_of_ludii_service_for_event_reader);
                        }
                    }
                    CommandEvent::Terminated(termination_status) => {
                        eprintln!(
                            "LudiiService runtime generation terminated (code: {:?}, signal: {:?})",
                            termination_status.code, termination_status.signal
                        );
                        process_terminated = true;
                        break;
                    }
                    _ => {}
                }
            }

            if !process_terminated {
                // The shell API's kill call only sends a signal. Without its explicit
                // Terminated event, fail closed: never signal that a replacement may start.
                endpoint_of_rpc.close();
                stop_ludii_service_process(&process_of_ludii_service_for_event_reader);
                is_process_alive_for_event_reader.store(false, Ordering::Release);
                tracing::error!(
                    "Ludii runtime event stream closed before termination was confirmed"
                );
                return;
            }

            if should_terminate_ludii_service {
                endpoint_of_rpc.close();
            } else if let Err(error) = endpoint_of_rpc.finish() {
                eprintln!("Ludii RPC connection closed with an error: {error}");
            }

            // A replacement generation is admitted only after the shell reports that
            // the old OS process has exited (not merely after sending its kill signal).
            is_process_alive_for_event_reader.store(false, Ordering::Release);
            let (is_terminated, notification_of_termination) = &*termination_for_event_reader;
            if let Ok(mut is_terminated) = is_terminated.lock() {
                *is_terminated = true;
                notification_of_termination.notify_all();
            }
        });

        tracing::info!(
            runtime_instance_id = %runtime_instance_id,
            library_directory = %directory_of_ludii_service_library.display(),
            maximum_heap_mebibytes = configuration_of_ludii_jvm.maximum_heap_mebibytes(),
            "Started the unified Ludii runtime JVM"
        );

        Ok(Self {
            peer_of_rpc,
            process_of_ludii_service: shared_process_of_ludii_service,
            is_process_alive,
            is_retiring,
            termination,
            runtime_instance_id,
        })
    }

    fn verify_protocol_compatibility(&self) -> Result<(), String> {
        let call = self
            .peer_of_rpc
            .request_with_timeout(
                METHOD_OF_GET_WORKER_PROTOCOL_INFO,
                rpc_io::jsonx::json!({
                    "clientProtocolMajorVersion": PROTOCOL_MAJOR_VERSION,
                }),
                TIMEOUT_OF_LUDII_PROTOCOL_HANDSHAKE,
            )
            .map_err(|error| {
                format!("Could not request Ludii worker protocol information: {error}")
            })?;
        let raw_response = call.wait().map_err(|error| {
            format!("Could not receive Ludii worker protocol information: {error:?}")
        })?;
        let response: ResponseOfWorkerProtocolInfo =
            decode_ludii_response(METHOD_OF_GET_WORKER_PROTOCOL_INFO, raw_response.as_str())?;

        if response.compatible && response.protocol_major_version == PROTOCOL_MAJOR_VERSION {
            return Ok(());
        }

        let worker_protocol_major_version = response.protocol_major_version;
        Err(format!(
            "Incompatible Ludii worker protocol: desktop requires major version {PROTOCOL_MAJOR_VERSION}, worker reports major version {worker_protocol_major_version}."
        ))
    }

    fn is_alive(&self) -> bool {
        self.is_process_alive.load(Ordering::Acquire) && !self.is_retiring.load(Ordering::Acquire)
    }

    fn shutdown(&self) {
        self.is_retiring.store(true, Ordering::Release);
        stop_ludii_service_process(&self.process_of_ludii_service);
    }

    fn wait_until_terminated(&self) -> Result<(), String> {
        let (is_terminated, notification_of_termination) = &*self.termination;
        let mut is_terminated = is_terminated
            .lock()
            .map_err(|error| format!("Could not lock Ludii runtime termination state: {error}"))?;
        while !*is_terminated {
            is_terminated = notification_of_termination
                .wait(is_terminated)
                .map_err(|error| {
                    format!("Could not wait for Ludii runtime termination: {error}")
                })?;
        }
        Ok(())
    }

    fn runtime_instance_id(&self) -> &str {
        &self.runtime_instance_id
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

struct WorkerOfLudiiRuntimeGeneration {
    runtime: Arc<RuntimeOfLudii>,
    state: StateOfLudiiService,
}

impl ServiceForLudiiTrialExecution for WorkerOfLudiiRuntimeGeneration {
    fn execute_trial(
        &self,
        request: &RequestToExecuteLudiiTrial,
    ) -> Result<ResponseOfLudiiTrialExecution, String> {
        let call = self
            .state
            .peer_of_rpc
            .request_typed(METHOD_OF_EXECUTE_LUDII_TRIAL, request)
            .map_err(|error| {
                format!(
                    "Could not send a trial request to the captured runtime generation: {error}"
                )
            })?;
        let raw_response = call.wait().map_err(|error| {
            format!("The captured runtime generation failed the trial request: {error:?}")
        })?;
        decode_ludii_response(METHOD_OF_EXECUTE_LUDII_TRIAL, raw_response.as_str())
    }
}

impl WorkerOfLudiiTrialExecution for WorkerOfLudiiRuntimeGeneration {
    fn acquire_generation(self: Arc<Self>) -> Result<GenerationOfLudiiTrialExecution, String> {
        let runtime_instance_id = self.state.runtime_instance_id().to_owned();
        let worker: Arc<dyn WorkerOfLudiiTrialExecution> = self;
        Ok(GenerationOfLudiiTrialExecution::new(
            worker,
            runtime_instance_id,
        ))
    }

    fn is_alive(&self) -> bool {
        !self.runtime.inner.is_shutdown.load(Ordering::Acquire) && self.state.is_alive()
    }

    fn retire(&self) {
        self.runtime
            .retire_generation(self.state.runtime_instance_id());
    }

    fn shutdown(&self) {
        self.runtime.shutdown();
    }
}

impl WorkerOfLudiiTrialExecution for RuntimeOfLudii {
    fn acquire_generation(self: Arc<Self>) -> Result<GenerationOfLudiiTrialExecution, String> {
        let state = self.running_state()?;
        let runtime_instance_id = state.runtime_instance_id().to_owned();
        let generation_worker = Arc::new(WorkerOfLudiiRuntimeGeneration {
            runtime: self,
            state,
        });
        let worker: Arc<dyn WorkerOfLudiiTrialExecution> = generation_worker;
        Ok(GenerationOfLudiiTrialExecution::new(
            worker,
            runtime_instance_id,
        ))
    }

    fn is_alive(&self) -> bool {
        if self.inner.is_shutdown.load(Ordering::Acquire) {
            return false;
        }
        self.inner
            .state
            .lock()
            .map(|state| state.as_ref().is_some_and(StateOfLudiiService::is_alive))
            .unwrap_or(false)
    }

    fn retire(&self) {
        RuntimeOfLudii::retire(self);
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

    #[cfg(debug_assertions)]
    let development_library_directory =
        Some(PathBuf::from(env!("CARGO_MANIFEST_DIR")).join(library_resource_path));
    #[cfg(not(debug_assertions))]
    let development_library_directory: Option<PathBuf> = None;

    select_ludii_service_library_directory(
        &bundled_library_directory,
        development_library_directory.as_deref(),
    )
    .ok_or_else(|| {
        format!(
            concat!(
                "The bundled LudiiService application distribution is missing or incomplete. ",
                "Expected '{}' inside '{}'. Run client/prepare-ludii-service.sh before building."
            ),
            NAME_OF_LUDII_JAR,
            bundled_library_directory.display()
        )
    })
}

fn select_ludii_service_library_directory(
    bundled_library_directory: &Path,
    development_library_directory: Option<&Path>,
) -> Option<PathBuf> {
    // Debug builds must use the distribution freshly staged from the current source tree.
    // A resource copy from a previous bundle may still exist and contain an older worker.
    if let Some(development_library_directory) = development_library_directory
        && contains_ludii_runtime_jar(development_library_directory)
    {
        return Some(development_library_directory.to_path_buf());
    }

    contains_ludii_runtime_jar(bundled_library_directory)
        .then(|| bundled_library_directory.to_path_buf())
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

        let major_version_digits: String = quoted_or_numeric_version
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
        DiscoveryOfLudiiAgentsForGame, hex_bytes_around_json_error,
        parse_java_major_version, select_ludii_service_library_directory,
        NAME_OF_LUDII_JAR,
    };

    #[test]
    fn prefers_the_current_development_worker_over_a_stale_bundled_worker() {
        let temporary_directory = tempfile::tempdir().unwrap();
        let bundled_library_directory = temporary_directory.path().join("bundled");
        let development_library_directory = temporary_directory.path().join("development");
        std::fs::create_dir_all(&bundled_library_directory).unwrap();
        std::fs::create_dir_all(&development_library_directory).unwrap();
        std::fs::File::create(bundled_library_directory.join(NAME_OF_LUDII_JAR)).unwrap();
        std::fs::File::create(development_library_directory.join(NAME_OF_LUDII_JAR)).unwrap();

        let selected_library_directory = select_ludii_service_library_directory(
            &bundled_library_directory,
            Some(&development_library_directory),
        );

        assert_eq!(
            selected_library_directory.as_deref(),
            Some(development_library_directory.as_path())
        );
    }

    #[test]
    fn falls_back_to_the_bundled_worker_when_no_development_worker_exists() {
        let temporary_directory = tempfile::tempdir().unwrap();
        let bundled_library_directory = temporary_directory.path().join("bundled");
        let development_library_directory = temporary_directory.path().join("development");
        std::fs::create_dir_all(&bundled_library_directory).unwrap();
        std::fs::create_dir_all(&development_library_directory).unwrap();
        std::fs::File::create(bundled_library_directory.join(NAME_OF_LUDII_JAR)).unwrap();

        let selected_library_directory = select_ludii_service_library_directory(
            &bundled_library_directory,
            Some(&development_library_directory),
        );

        assert_eq!(
            selected_library_directory.as_deref(),
            Some(bundled_library_directory.as_path())
        );
    }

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
    fn parses_early_access_version() {
        assert_eq!(
            parse_java_major_version("openjdk version \"26-ea\""),
            Some(26)
        );
    }
}
