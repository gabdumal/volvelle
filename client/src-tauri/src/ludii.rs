use std::{
    error::Error,
    io::{self, Write},
    sync::{Arc, Mutex},
    time::Duration,
};

use rpc_io::{Config, Endpoint, Framed, Framing, Next, Peer, Router, jsonx::json};
use tauri::{AppHandle, State};
use tauri_plugin_shell::{
    ShellExt,
    process::{CommandChild, CommandEvent},
};

const SIDECAR_NAME: &str = "ludii-adapter";
const REQUEST_TIMEOUT: Duration = Duration::from_secs(30);

/// State shared by Tauri commands. Rust owns the Kotlin process and the
/// JSON-RPC peer for the lifetime of the application.
pub struct LudiiState {
    peer: Peer,
    child: SharedChild,
}

type SharedChild = Arc<Mutex<Option<CommandChild>>>;

impl LudiiState {
    /// Starts the Kotlin sidecar and creates its JSON-RPC connection.
    ///
    /// The sidecar must be declared in `bundle.externalBin` in
    /// `tauri.conf.json` and must use LSP4J's Content-Length framing on
    /// stdin/stdout.
    pub fn start(app: &AppHandle) -> Result<Self, Box<dyn Error>> {
        let (mut events, process) = app
            .shell()
            .sidecar(SIDECAR_NAME)?
            .set_raw_out(true)
            .set_process_group(true)
            .kill_on_drop(true)
            .spawn()?;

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

        // The endpoint must stay alive for the whole session: it receives
        // responses and resolves the calls created through `peer`.
        tauri::async_runtime::spawn(async move {
            let mut endpoint = endpoint;
            let mut terminate_child = false;

            while let Some(event) = events.recv().await {
                match event {
                    CommandEvent::Stdout(bytes) => {
                        if let Err(error) = feed_stdout(&mut endpoint, &bytes) {
                            eprintln!("Ludii sidecar stdout/RPC failure: {error}");
                            terminate_child = true;
                            break;
                        }
                    }
                    CommandEvent::Stderr(bytes) => {
                        let message = String::from_utf8_lossy(&bytes);
                        eprintln!("Ludii sidecar: {message}");
                    }
                    CommandEvent::Error(error) => {
                        eprintln!("Ludii sidecar process error: {error}");
                        terminate_child = true;
                        break;
                    }
                    CommandEvent::Terminated(status) => {
                        eprintln!(
                            "Ludii sidecar terminated (code: {:?}, signal: {:?})",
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
                // `finish` also closes the endpoint and fails any pending calls.
                eprintln!("Ludii RPC connection closed with an error: {error}");
            }
        });

        Ok(Self { peer, child })
    }

    /// Stops the sidecar when the Tauri application exits.
    pub fn shutdown(&self) {
        stop_child(&self.child);
    }
}

/// Sends a JSON-RPC Ping request to the Kotlin sidecar.
#[tauri::command]
pub async fn ludii_ping(state: State<'_, LudiiState>) -> Result<String, String> {
    let peer = state.peer.clone();
    let call = peer
        .request("ping", json!([]))
        .map_err(|error| format!("Could not send Ludii ping: {error}"))?;

    let result = call
        .await
        .map_err(|error| format!("Ludii ping failed: {error}"))?;

    serde_json::from_str::<String>(result.as_str())
        .map_err(|error| format!("Ludii returned an invalid ping result: {error}"))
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
            io::Error::new(io::ErrorKind::BrokenPipe, "Ludii sidecar is not running")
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

    if let Some(process) = process {
        if let Err(error) = process.kill() {
            eprintln!("Could not terminate the Ludii sidecar: {error}");
        }
    }
}
