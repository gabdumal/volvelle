//! Optional append-only coordinator trace for post-freeze backend validation campaigns.
//!
//! The trace is disabled unless `VOLVELLE_BACKEND_TRACE_DIRECTORY` is configured. Failures
//! are diagnostic-only and must never change queue, persistence, or lease behavior.

use std::{
    fs::{File, OpenOptions, create_dir_all},
    io::{BufWriter, Write},
    path::PathBuf,
    process,
    sync::{
        Mutex, OnceLock,
        atomic::{AtomicU64, Ordering},
    },
    time::{Instant, SystemTime, UNIX_EPOCH},
};

use serde::Serialize;

const ENVIRONMENT_VARIABLE_OF_TRACE_DIRECTORY: &str = "VOLVELLE_BACKEND_TRACE_DIRECTORY";

static SEQUENCE: AtomicU64 = AtomicU64::new(0);
static STARTED_AT: OnceLock<Instant> = OnceLock::new();
static WRITER: OnceLock<Option<Mutex<BufWriter<File>>>> = OnceLock::new();

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct EventOfCoordinatorTrace<'a> {
    seq: u64,
    process_id: u32,
    shard_id: &'static str,
    slot_id: Option<u32>,
    request_id: Option<&'a str>,
    trial_id: Option<&'a str>,
    trial_index: Option<u32>,
    event_type: &'a str,
    phase: Option<&'a str>,
    outcome: Option<&'a str>,
    simulation_id: Option<&'a str>,
    attempt_id: Option<&'a str>,
    worker_instance_id: Option<&'a str>,
    monotonic_nanoseconds: u128,
    wall_clock_unix_milliseconds: u128,
}

/// Fields captured for one coordinator lifecycle event.
#[derive(Clone, Copy)]
pub struct CoordinatorTraceEvent<'a> {
    pub event_type: &'a str,
    pub simulation_id: Option<&'a str>,
    pub trial_id: Option<&'a str>,
    pub trial_index: Option<u32>,
    pub attempt_id: Option<&'a str>,
    pub worker_instance_id: Option<&'a str>,
    pub slot_id: Option<u32>,
    pub outcome: Option<&'a str>,
}

/// Records a coordinator lifecycle event when a validation trace directory is configured.
pub fn record_coordinator_event(details: CoordinatorTraceEvent<'_>) {
    let Some(writer) = trace_writer() else {
        return;
    };
    if let Ok(mut writer) = writer.lock() {
        // Allocate the sequence and monotonic timestamp under the same lock as append so
        // concurrent scheduler tasks cannot write later sequence numbers first.
        let monotonic_nanoseconds = STARTED_AT.get_or_init(Instant::now).elapsed().as_nanos();
        let wall_clock_unix_milliseconds = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map_or(0, |duration| duration.as_millis());
        let event = EventOfCoordinatorTrace {
            seq: SEQUENCE.fetch_add(1, Ordering::Relaxed) + 1,
            process_id: process::id(),
            shard_id: "coordinator",
            slot_id: details.slot_id,
            request_id: details.trial_id,
            trial_id: details.trial_id,
            trial_index: details.trial_index,
            event_type: details.event_type,
            phase: None,
            outcome: details.outcome,
            simulation_id: details.simulation_id,
            attempt_id: details.attempt_id,
            worker_instance_id: details.worker_instance_id,
            monotonic_nanoseconds,
            wall_clock_unix_milliseconds,
        };
        if serde_json::to_writer(&mut *writer, &event).is_err()
            || writer.write_all(b"\n").is_err()
            || writer.flush().is_err()
        {
            eprintln!("Could not append the Volvelle backend validation coordinator trace");
        }
    }
}

fn trace_writer() -> Option<&'static Mutex<BufWriter<File>>> {
    WRITER
        .get_or_init(|| {
            let directory = std::env::var_os(ENVIRONMENT_VARIABLE_OF_TRACE_DIRECTORY)?;
            let directory = PathBuf::from(directory);
            if let Err(error) = create_dir_all(&directory) {
                eprintln!("Could not create backend validation trace directory: {error}");
                return None;
            }
            let path = directory.join(format!("coordinator-{}.jsonl", process::id()));
            match OpenOptions::new().create(true).append(true).open(path) {
                Ok(file) => Some(Mutex::new(BufWriter::new(file))),
                Err(error) => {
                    eprintln!("Could not open backend validation coordinator trace: {error}");
                    None
                }
            }
        })
        .as_ref()
}
