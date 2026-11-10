use std::{
    env,
    io::{self, Write},
    path::{Path, PathBuf},
    process::Command as ProcessCommand,
    sync::{Arc, Mutex},
    time::Duration,
};

use rpc_io::{Config, Endpoint, Framed, Framing, Next, Peer, Router, jsonx::json};
use tauri::{AppHandle, Manager, State, path::BaseDirectory};
use tauri_plugin_shell::{
    ShellExt,
    process::{CommandChild, CommandEvent},
};

const ADAPTER_RESOURCE_LIB: &str = "resources/ludii-adapter/lib";
const ADAPTER_MAIN_CLASS: &str = "com.gabdumal.volvelle.app.MainKt";
const LUDII_JAR_NAME: &str = "Ludii-1.3.14.jar";
const MINIMUM_JAVA_MAJOR_VERSION: u32 = 25;
const REQUEST_TIMEOUT: Duration = Duration::from_secs(30);

/// Runtime state exposed to Tauri commands.
///
/// Volvelle remains usable when Java is missing or incompatible. Commands that
/// require Ludii return the startup error rather than preventing the desktop
/// application from opening.
pub enum LudiiRuntime {
    Running(LudiiState),
    Unavailable(String),
}

impl LudiiRuntime {
    /// Attempts to start the Kotlin adapter. Startup failures are retained as
    /// a state so the frontend can show a useful error without losing the app.
    pub fn start(app: &AppHandle) -> Self {
        match LudiiState::start(app) {
            Ok(state) => Self::Running(state),
            Err(error) => Self::Unavailable(error),
        }
    }

    pub fn unavailable_reason(&self) -> Option<&str> {
        match self {
            Self::Running(_) => None,
            Self::Unavailable(reason) => Some(reason),
        }
    }

    fn peer(&self) -> Result<Peer, String> {
        match self {
            Self::Running(state) => Ok(state.peer.clone()),
            Self::Unavailable(reason) => Err(reason.clone()),
        }
    }

    /// Stops the adapter if it was successfully started.
    pub fn shutdown(&self) {
        if let Self::Running(state) = self {
            state.shutdown();
        }
    }
}

/// Sends a JSON-RPC Ping request to the Kotlin adapter.
#[tauri::command]
#[specta::specta]
pub async fn ludii_ping(state: State<'_, LudiiRuntime>) -> Result<String, String> {
    // Clone the peer before awaiting so the Tauri state lock is not held while
    // the JSON-RPC request is in flight.
    let peer = state.peer()?;
    let call = peer
        .request("ping", json!([]))
        .map_err(|error| format!("Could not send Ludii ping: {error}"))?;

    let result = call
        .await
        .map_err(|error| format!("Ludii ping failed: {error}"))?;

    serde_json::from_str::<String>(result.as_str())
        .map_err(|error| format!("Ludii returned an invalid ping result: {error}"))
}

/// State shared by Tauri commands. Rust owns the Kotlin process and the
/// JSON-RPC peer for the lifetime of the application.
pub struct LudiiState {
    peer: Peer,
    child: SharedChild,
}

type SharedChild = Arc<Mutex<Option<CommandChild>>>;

impl LudiiState {
    /// Starts the Kotlin adapter using the user's installed Java runtime and
    /// the JARs bundled as Tauri resources.
    fn start(app: &AppHandle) -> Result<Self, String> {
        let lib_dir = resolve_adapter_lib(app)?;
        let java = resolve_java_executable()?;

        // The adapter may create files relative to its working directory.
        // Never use the read-only installation/resource directory for that.
        let working_dir = app.path().app_data_dir().map_err(|error| {
            format!("Could not resolve Volvelle's application data directory: {error}")
        })?;

        std::fs::create_dir_all(&working_dir).map_err(|error| {
            format!(
                "Could not create Volvelle's application data directory '{}': {error}",
                working_dir.display()
            )
        })?;

        // Java expands the trailing * and loads every JAR directly in lib/.
        let classpath = lib_dir.join("*");

        let (mut events, process) = app
            .shell()
            .command(java.as_os_str())
            .arg("-cp")
            .arg(classpath.as_os_str())
            .arg(ADAPTER_MAIN_CLASS)
            .current_dir(&working_dir)
            .set_raw_out(true)
            .set_process_group(true)
            .kill_on_drop(true)
            .spawn()
            .map_err(|error| format!("Could not start the Ludii adapter with Java: {error}"))?;

        let child = Arc::new(Mutex::new(Some(process)));

        let sink = Framed::new(
            ChildStdin {
                child: Arc::clone(&child),
            },
            Framing::ContentLength,
        );

        let endpoint = Endpoint::new(sink, Router::<()>::new(), ())
            .with_config(Config::new().with_request_timeout(Some(REQUEST_TIMEOUT)));

        let peer = endpoint.peer();
        let child_for_reader = Arc::clone(&child);

        // Keep the endpoint alive for the whole session: it receives responses
        // and resolves calls created through `peer`.
        tauri::async_runtime::spawn(async move {
            let mut endpoint = endpoint;
            let mut terminate_child = false;

            while let Some(event) = events.recv().await {
                match event {
                    CommandEvent::Stdout(bytes) => {
                        if let Err(error) = feed_stdout(&mut endpoint, &bytes) {
                            eprintln!("Ludii adapter stdout/RPC failure: {error}");
                            terminate_child = true;
                            break;
                        }
                    }
                    CommandEvent::Stderr(bytes) => {
                        let message = String::from_utf8_lossy(&bytes);
                        eprintln!("Ludii adapter: {message}");
                    }
                    CommandEvent::Error(error) => {
                        eprintln!("Ludii adapter process error: {error}");
                        terminate_child = true;
                        break;
                    }
                    CommandEvent::Terminated(status) => {
                        eprintln!(
                            "Ludii adapter terminated (code: {:?}, signal: {:?})",
                            status.code, status.signal
                        );
                        break;
                    }
                    _ => {}
                }
            }

            if terminate_child {
                endpoint.close();
                stop_child(&child_for_reader);
            } else if let Err(error) = endpoint.finish() {
                // `finish` closes the endpoint and fails any pending calls.
                eprintln!("Ludii RPC connection closed with an error: {error}");
            }
        });

        Ok(Self { peer, child })
    }

    /// Stops the adapter when the Tauri application exits.
    fn shutdown(&self) {
        stop_child(&self.child);
    }
}

fn resolve_adapter_lib(app: &AppHandle) -> Result<PathBuf, String> {
    let bundled = app
        .path()
        .resolve(ADAPTER_RESOURCE_LIB, BaseDirectory::Resource)
        .map_err(|error| format!("Could not resolve bundled Ludii adapter resources: {error}"))?;

    if contains_ludii_jar(&bundled) {
        return Ok(bundled);
    }

    // `bundle.resources` are not necessarily present in `tauri dev`, so use
    // the checked-in staging directory as the development fallback.
    #[cfg(debug_assertions)]
    {
        let development = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join(ADAPTER_RESOURCE_LIB);

        if contains_ludii_jar(&development) {
            return Ok(development);
        }
    }

    Err(format!(
        "The bundled Ludii adapter distribution is missing or incomplete. Expected '{}' inside '{}'. Run client/prepare-adapter.sh before building.",
        LUDII_JAR_NAME,
        bundled.display()
    ))
}

fn contains_ludii_jar(lib_dir: &Path) -> bool {
    lib_dir.join(LUDII_JAR_NAME).is_file()
}

/// Resolves Java from JAVA_HOME first, then from PATH.
///
/// The installed application therefore needs a Java 25+ runtime available via
/// JAVA_HOME or PATH. We deliberately do not invoke a shell, so paths containing
/// spaces are handled safely.
fn resolve_java_executable() -> Result<PathBuf, String> {
    let executable = if cfg!(windows) { "java.exe" } else { "java" };
    let mut candidates = Vec::new();

    if let Some(java_home) = env::var_os("JAVA_HOME") {
        candidates.push(PathBuf::from(java_home).join("bin").join(executable));
    }

    if let Some(path_value) = env::var_os("PATH") {
        candidates
            .extend(env::split_paths(&path_value).map(|directory| directory.join(executable)));
    }

    // macOS provides this launcher even when the user's shell PATH is not
    // inherited by a GUI application. It resolves registered JDK installs.
    #[cfg(target_os = "macos")]
    candidates.push(PathBuf::from("/usr/bin/java"));

    let mut seen = std::collections::HashSet::new();
    let mut failures = Vec::new();

    for candidate in candidates {
        if !seen.insert(candidate.clone()) || !candidate.is_file() {
            continue;
        }

        match check_java_version(&candidate) {
            Ok(()) => return Ok(candidate),
            Err(error) => failures.push(error),
        }
    }

    if failures.is_empty() {
        Err(format!(
            "Java {MINIMUM_JAVA_MAJOR_VERSION} or newer was not found. Install a compatible Java runtime and make '{}' available through JAVA_HOME or PATH, then restart Volvelle.",
            executable
        ))
    } else {
        Err(format!(
            "A Java executable was found, but no compatible Java {MINIMUM_JAVA_MAJOR_VERSION}+ runtime was available:
{}",
            failures.join("\n")
        ))
    }
}

fn check_java_version(java: &Path) -> Result<(), String> {
    let output = ProcessCommand::new(java)
        .arg("-version")
        .output()
        .map_err(|error| {
            format!(
                "Found Java at '{}', but could not execute it: {error}",
                java.display()
            )
        })?;

    let version_output = format!(
        "{}\n{}",
        String::from_utf8_lossy(&output.stdout),
        String::from_utf8_lossy(&output.stderr)
    );

    if !output.status.success() {
        return Err(format!(
            "Java was found at '{}', but `java -version` failed:\n{}",
            java.display(),
            version_output.trim()
        ));
    }

    let major = parse_java_major_version(&version_output).ok_or_else(|| {
        format!(
            "Could not determine the Java version from '{} -version' output:\n{}",
            java.display(),
            version_output.trim()
        )
    })?;

    if major < MINIMUM_JAVA_MAJOR_VERSION {
        return Err(format!(
            "Volvelle's Ludii adapter requires Java {MINIMUM_JAVA_MAJOR_VERSION} or newer, but Java {major} was found at '{}'. Install a compatible runtime and restart Volvelle.",
            java.display()
        ));
    }

    Ok(())
}

fn parse_java_major_version(version_output: &str) -> Option<u32> {
    for line in version_output.lines() {
        // Standard HotSpot/OpenJDK output places the version in quotes, e.g.
        // `openjdk version "25.0.1"`. Fall back to the first numeric token for
        // alternative JVM distributions.
        let Some(token) = line.split('"').nth(1).or_else(|| {
            line.split_whitespace()
                .find(|part| part.chars().next().is_some_and(|ch| ch.is_ascii_digit()))
        }) else {
            continue;
        };

        let normalized = token.strip_prefix("1.").unwrap_or(token);
        let digits: String = normalized
            .chars()
            .take_while(|character| character.is_ascii_digit())
            .collect();

        if let Ok(major) = digits.parse::<u32>() {
            return Some(major);
        }
    }

    None
}

/// Adapts Tauri's child stdin handle to the `std::io::Write` required by
/// `rpc_io::Framed`.
struct ChildStdin {
    child: SharedChild,
}

impl Write for ChildStdin {
    fn write(&mut self, bytes: &[u8]) -> io::Result<usize> {
        let mut guard = self
            .child
            .lock()
            .map_err(|_| io::Error::other("Ludii child-process lock was poisoned"))?;

        let child = guard.as_mut().ok_or_else(|| {
            io::Error::new(io::ErrorKind::BrokenPipe, "Ludii adapter is not running")
        })?;

        child
            .write(bytes)
            .map_err(|error| io::Error::new(io::ErrorKind::BrokenPipe, error.to_string()))?;

        // `CommandChild::write` uses `write_all`, so the entire buffer was
        // accepted or an error was returned.
        Ok(bytes.len())
    }

    fn flush(&mut self) -> io::Result<()> {
        // CommandChild::write writes directly to the pipe and does not buffer.
        Ok(())
    }
}

/// Feeds a raw stdout chunk into the endpoint's own Content-Length decoder.
/// `next_read` processes previously committed bytes before returning the
/// next writable buffer, so a final call is required after the last commit.
fn feed_stdout(
    endpoint: &mut Endpoint<(), Framed<ChildStdin>>,
    bytes: &[u8],
) -> Result<(), String> {
    let mut offset = 0;

    while offset < bytes.len() {
        let count = match endpoint
            .next_read(Framing::ContentLength)
            .map_err(|error| error.to_string())?
        {
            Next::Read(buffer) => {
                let count = (bytes.len() - offset).min(buffer.len());
                if count == 0 {
                    return Err("RPC decoder returned an empty read buffer".to_owned());
                }

                buffer[..count].copy_from_slice(&bytes[offset..offset + count]);
                count
            }
            Next::Stopped => return Ok(()),
        };

        endpoint.commit(count);
        offset += count;
    }

    // Process the bytes committed by the final iteration. A zero-byte commit
    // releases the next read buffer when the endpoint needs more input.
    match endpoint
        .next_read(Framing::ContentLength)
        .map_err(|error| error.to_string())?
    {
        Next::Read(_) => endpoint.commit(0),
        Next::Stopped => {}
    }

    Ok(())
}

fn stop_child(child: &SharedChild) {
    let process = match child.lock() {
        Ok(mut guard) => guard.take(),
        Err(error) => {
            eprintln!("Could not lock the Ludii child process for shutdown: {error}");
            None
        }
    };

    if let Some(process) = process
        && let Err(error) = process.kill()
    {
        eprintln!("Could not terminate the Ludii adapter: {error}");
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
