use serde::{Serialize, de::DeserializeOwned};

use crate::features::variants::catalogue::{
    CompileGameRequest, GameCompilationDto, GameInspectionDto, InspectGameRequest, LudiiGameService,
};

use std::{
    env,
    io::{self, Write},
    path::{Path, PathBuf},
    process::Command as ProcessCommand,
    sync::{Arc, Mutex},
    time::Duration,
};

use rpc_io::{Config, Endpoint, Framed, Framing, Next, Peer, Router};
use tauri::{AppHandle, Manager, path::BaseDirectory};
use tauri_plugin_shell::{
    ShellExt,
    process::{CommandChild, CommandEvent},
};

const SERVICE_RESOURCE_LIB: &str = "resources/ludii-service/lib";
const SERVICE_MAIN_CLASS: &str = "com.gabdumal.volvelle.app.MainKt";
const LUDII_JAR_NAME: &str = "Ludii-1.3.14.jar";
const MINIMUM_JAVA_MAJOR_VERSION: u32 = 25;
const RPC_REQUEST_TIMEOUT: Duration = Duration::from_secs(30);

#[derive(Clone)]
pub enum LudiiRuntime {
    Running(LudiiServiceState),
    Unavailable(String),
}

impl LudiiRuntime {
    pub fn start(application_handle: &AppHandle) -> Self {
        match LudiiServiceState::start(application_handle) {
            Ok(running_state) => Self::Running(running_state),
            Err(error) => Self::Unavailable(error),
        }
    }

    pub fn unavailable_reason(&self) -> Option<&str> {
        match self {
            Self::Running(_) => None,
            Self::Unavailable(reason) => Some(reason),
        }
    }

    fn rpc_peer(&self) -> Result<Peer, String> {
        match self {
            Self::Running(running_state) => Ok(running_state.rpc_peer.clone()),
            Self::Unavailable(reason) => Err(reason.clone()),
        }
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
        let peer = self.rpc_peer()?;
        let call = peer
            .request_typed(method, request)
            .map_err(|error| format!("Could not send LudiiService request '{method}': {error}"))?;

        call.wait_typed().map_err(|error| {
            format!("LudiiService request '{method}' did not complete successfully: {error:?}")
        })
    }

    pub fn shutdown(&self) {
        if let Self::Running(running_state) = self {
            running_state.shutdown();
        }
    }
}

impl LudiiGameService for LudiiRuntime {
    fn inspect_game(&self, source_content: &str) -> Result<GameInspectionDto, String> {
        self.request_typed(
            "game.inspect",
            &InspectGameRequest {
                source_content: Some(source_content.to_owned()),
            },
        )
    }

    fn compile_game(
        &self,
        source_content: &str,
        option_settings: &[String],
    ) -> Result<GameCompilationDto, String> {
        self.request_typed(
            "game.compile",
            &CompileGameRequest {
                source_content: Some(source_content.to_owned()),
                option_settings: Some(option_settings.to_vec()),
            },
        )
    }
}

#[derive(Clone)]
pub struct LudiiServiceState {
    rpc_peer: Peer,
    ludii_service_process: SharedLudiiServiceProcess,
}

type SharedLudiiServiceProcess = Arc<Mutex<Option<CommandChild>>>;

impl LudiiServiceState {
    fn start(application_handle: &AppHandle) -> Result<Self, String> {
        let ludii_service_library_directory =
            resolve_ludii_service_library_directory(application_handle)?;
        let java_executable = resolve_java_executable()?;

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

        let jar_classpath_of_ludii_service = ludii_service_library_directory.join("*");

        let (mut ludii_service_process_events, ludii_service_process) = application_handle
            .shell()
            .command(java_executable.as_os_str())
            .arg("-cp")
            .arg(jar_classpath_of_ludii_service.as_os_str())
            .arg(SERVICE_MAIN_CLASS)
            .current_dir(&working_directory_of_ludii_service)
            .set_raw_out(true)
            .set_process_group(true)
            .kill_on_drop(true)
            .spawn()
            .map_err(|error| format!("Could not start LudiiService with Java: {error}"))?;

        let shared_ludii_service_process = Arc::new(Mutex::new(Some(ludii_service_process)));

        let rpc_message_writer = Framed::new(
            LudiiServiceProcessStdin {
                shared_ludii_service_process: Arc::clone(&shared_ludii_service_process),
            },
            Framing::ContentLength,
        );

        let rpc_endpoint = Endpoint::new(rpc_message_writer, Router::<()>::new(), ())
            .with_config(Config::new().with_request_timeout(Some(RPC_REQUEST_TIMEOUT)));

        let rpc_peer = rpc_endpoint.peer();
        let ludii_service_process_for_event_reader = Arc::clone(&shared_ludii_service_process);

        tauri::async_runtime::spawn(async move {
            let mut rpc_endpoint = rpc_endpoint;
            let mut should_terminate_ludii_service = false;

            while let Some(ludii_service_process_event) = ludii_service_process_events.recv().await
            {
                match ludii_service_process_event {
                    CommandEvent::Stdout(stdout_bytes) => {
                        if let Err(error) =
                            feed_stdout_bytes_into_rpc_endpoint(&mut rpc_endpoint, &stdout_bytes)
                        {
                            eprintln!("LudiiService stdout/RPC failure: {error}");
                            should_terminate_ludii_service = true;
                            break;
                        }
                    }
                    CommandEvent::Stderr(stderr_bytes) => {
                        let stderr_message = String::from_utf8_lossy(&stderr_bytes);
                        eprintln!("LudiiService: {stderr_message}");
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

            if should_terminate_ludii_service {
                rpc_endpoint.close();
                stop_ludii_service_process(&ludii_service_process_for_event_reader);
            } else if let Err(error) = rpc_endpoint.finish() {
                eprintln!("Ludii RPC connection closed with an error: {error}");
            }
        });

        Ok(Self {
            rpc_peer,
            ludii_service_process: shared_ludii_service_process,
        })
    }

    fn shutdown(&self) {
        stop_ludii_service_process(&self.ludii_service_process);
    }
}

fn resolve_ludii_service_library_directory(
    application_handle: &AppHandle,
) -> Result<PathBuf, String> {
    let bundled_library_directory = application_handle
        .path()
        .resolve(SERVICE_RESOURCE_LIB, BaseDirectory::Resource)
        .map_err(|error| format!("Could not resolve bundled LudiiService resources: {error}"))?;

    if contains_ludii_runtime_jar(&bundled_library_directory) {
        return Ok(bundled_library_directory);
    }

    #[cfg(debug_assertions)]
    {
        let development_library_directory =
            PathBuf::from(env!("CARGO_MANIFEST_DIR")).join(SERVICE_RESOURCE_LIB);

        if contains_ludii_runtime_jar(&development_library_directory) {
            return Ok(development_library_directory);
        }
    }

    Err(format!(
        concat!(
            "The bundled LudiiService distribution is missing or incomplete. ",
            "Expected '{}' inside '{}'. Run client/prepare-ludii-service.sh before building."
        ),
        LUDII_JAR_NAME,
        bundled_library_directory.display()
    ))
}

fn contains_ludii_runtime_jar(ludii_service_library_directory: &Path) -> bool {
    ludii_service_library_directory
        .join(LUDII_JAR_NAME)
        .is_file()
}

fn resolve_java_executable() -> Result<PathBuf, String> {
    let java_executable_name = if cfg!(windows) { "java.exe" } else { "java" };
    let mut java_executable_candidates = Vec::new();

    if let Some(java_home_directory) = env::var_os("JAVA_HOME") {
        java_executable_candidates.push(
            PathBuf::from(java_home_directory)
                .join("bin")
                .join(java_executable_name),
        );
    }

    if let Some(path_environment_variable) = env::var_os("PATH") {
        java_executable_candidates.extend(
            env::split_paths(&path_environment_variable)
                .map(|directory| directory.join(java_executable_name)),
        );
    }

    #[cfg(target_os = "macos")]
    java_executable_candidates.push(PathBuf::from("/usr/bin/java"));

    let mut inspected_java_executables = std::collections::HashSet::new();
    let mut incompatible_java_runtime_errors = Vec::new();

    for java_executable_candidate in java_executable_candidates {
        if !inspected_java_executables.insert(java_executable_candidate.clone())
            || !java_executable_candidate.is_file()
        {
            continue;
        }

        match check_java_version(&java_executable_candidate) {
            Ok(()) => return Ok(java_executable_candidate),
            Err(java_version_error) => incompatible_java_runtime_errors.push(java_version_error),
        }
    }

    if incompatible_java_runtime_errors.is_empty() {
        Err(format!(
            "Java {MINIMUM_JAVA_MAJOR_VERSION} or newer was not found. Install a compatible Java runtime and make '{}' available through JAVA_HOME or PATH, then restart Volvelle.",
            java_executable_name
        ))
    } else {
        Err(format!(
            "A Java executable was found, but no compatible Java {MINIMUM_JAVA_MAJOR_VERSION}+ runtime was available:\n{}",
            incompatible_java_runtime_errors.join("\n")
        ))
    }
}

fn check_java_version(java_executable_path: &Path) -> Result<(), String> {
    let version_command_output = ProcessCommand::new(java_executable_path)
        .arg("-version")
        .output()
        .map_err(|error| {
            format!(
                "Found Java at '{}', but could not execute it: {error}",
                java_executable_path.display()
            )
        })?;

    let combined_version_output = format!(
        "{}\n{}",
        String::from_utf8_lossy(&version_command_output.stdout),
        String::from_utf8_lossy(&version_command_output.stderr)
    );

    if !version_command_output.status.success() {
        return Err(format!(
            "Java was found at '{}', but `java -version` failed:\n{}",
            java_executable_path.display(),
            combined_version_output.trim()
        ));
    }

    let java_major_version =
        parse_java_major_version(&combined_version_output).ok_or_else(|| {
            format!(
                "Could not determine the Java version from '{} -version' output:\n{}",
                java_executable_path.display(),
                combined_version_output.trim()
            )
        })?;

    if java_major_version < MINIMUM_JAVA_MAJOR_VERSION {
        return Err(format!(
            "Volvelle's LudiiService requires Java {MINIMUM_JAVA_MAJOR_VERSION} or newer, but Java {java_major_version} was found at '{}'. Install a compatible runtime and restart Volvelle.",
            java_executable_path.display()
        ));
    }

    Ok(())
}

fn parse_java_major_version(java_version_output: &str) -> Option<u32> {
    for version_line in java_version_output.lines() {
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

        if let Ok(java_major_version) = major_version_digits.parse::<u32>() {
            return Some(java_major_version);
        }
    }

    None
}

struct LudiiServiceProcessStdin {
    shared_ludii_service_process: SharedLudiiServiceProcess,
}

impl Write for LudiiServiceProcessStdin {
    fn write(&mut self, rpc_message_bytes: &[u8]) -> io::Result<usize> {
        let mut ludii_service_process_guard = self
            .shared_ludii_service_process
            .lock()
            .map_err(|_| io::Error::other("Ludii child-process lock was poisoned"))?;

        let ludii_service_process = ludii_service_process_guard.as_mut().ok_or_else(|| {
            io::Error::new(io::ErrorKind::BrokenPipe, "LudiiService is not running")
        })?;

        ludii_service_process
            .write(rpc_message_bytes)
            .map_err(|error| io::Error::new(io::ErrorKind::BrokenPipe, error.to_string()))?;

        Ok(rpc_message_bytes.len())
    }

    fn flush(&mut self) -> io::Result<()> {
        Ok(())
    }
}

fn feed_stdout_bytes_into_rpc_endpoint(
    rpc_endpoint: &mut Endpoint<(), Framed<LudiiServiceProcessStdin>>,
    stdout_bytes: &[u8],
) -> Result<(), String> {
    let mut stdout_bytes_consumed = 0;

    while stdout_bytes_consumed < stdout_bytes.len() {
        let read_buffer_bytes_to_commit = match rpc_endpoint
            .next_read(Framing::ContentLength)
            .map_err(|error| error.to_string())?
        {
            Next::Read(rpc_read_buffer) => {
                let read_buffer_bytes_to_commit =
                    (stdout_bytes.len() - stdout_bytes_consumed).min(rpc_read_buffer.len());
                if read_buffer_bytes_to_commit == 0 {
                    return Err("RPC decoder returned an empty read buffer".to_owned());
                }

                let next_stdout_bytes = &stdout_bytes
                    [stdout_bytes_consumed..stdout_bytes_consumed + read_buffer_bytes_to_commit];
                rpc_read_buffer[..read_buffer_bytes_to_commit].copy_from_slice(next_stdout_bytes);
                read_buffer_bytes_to_commit
            }
            Next::Stopped => return Ok(()),
        };

        rpc_endpoint.commit(read_buffer_bytes_to_commit);
        stdout_bytes_consumed += read_buffer_bytes_to_commit;
    }

    match rpc_endpoint
        .next_read(Framing::ContentLength)
        .map_err(|error| error.to_string())?
    {
        Next::Read(_) => rpc_endpoint.commit(0),
        Next::Stopped => {}
    }

    Ok(())
}

fn stop_ludii_service_process(shared_ludii_service_process: &SharedLudiiServiceProcess) {
    let ludii_service_process = match shared_ludii_service_process.lock() {
        Ok(mut ludii_service_process_guard) => ludii_service_process_guard.take(),
        Err(error) => {
            eprintln!("Could not lock the Ludii child process for shutdown: {error}");
            None
        }
    };

    if let Some(ludii_service_process) = ludii_service_process
        && let Err(error) = ludii_service_process.kill()
    {
        eprintln!("Could not terminate the LudiiService: {error}");
    }
}

#[cfg(test)]
mod tests {
    use super::parse_java_major_version;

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
