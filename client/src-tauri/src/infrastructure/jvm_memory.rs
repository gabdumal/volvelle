//! JVM heap configuration and Rust-owned admission for the single Ludii runtime.
//!
//! The runtime memory envelope includes its configured maximum Java heap plus a
//! conservative allowance for native/JVM memory (thread stacks, code cache, metaspace,
//! direct buffers, native libraries, and allocator overhead). The global budget also keeps
//! an explicit operating-system/application reserve. Memory admission is an estimate, not
//! an OS-enforced RSS limit; cgroups and the operating system remain the containment boundary.

use std::{
    env,
    sync::{
        Arc,
        atomic::{AtomicBool, Ordering},
    },
};

#[cfg(all(target_os = "linux", test))]
use std::{fs, path::Path};

use crate::infrastructure::machine_resources::CapabilitiesOfMachine;
#[cfg(target_os = "linux")]
use crate::infrastructure::resource_probe::detect_diagnostics_of_machine_resources;

#[cfg(test)]
use std::sync::atomic::AtomicUsize;

pub const ENV_OF_JVM_MAX_HEAP_MEBIBYTES: &str = "VOLVELLE_JVM_MAX_HEAP_MIB";
pub const ENV_OF_TRIAL_SLOT_MEMORY_BUDGET_MEBIBYTES: &str = "VOLVELLE_TRIAL_SLOT_MEMORY_BUDGET_MIB";
pub const DEFAULT_JVM_MAX_HEAP_MEBIBYTES: u64 = 1_536;
pub const DEFAULT_TRIAL_SLOT_MEMORY_BUDGET_MEBIBYTES: u64 = 1_024;
const MINIMUM_JVM_MAX_HEAP_MEBIBYTES: u64 = 512;
const MAXIMUM_JVM_MAX_HEAP_MEBIBYTES: u64 = 65_536;
const BYTES_PER_MEBIBYTE: u64 = 1_048_576;
#[cfg(test)]
const BYTES_PER_GIBIBYTE: u64 = 1_073_741_824;

// These are engine-owned generic resource defaults. Benchmark policy, workload catalogues,
// and calibration evidence are deliberately not compiled into or read by the runtime.
const NATIVE_OVERHEAD_DIVISOR: u64 = 2;
const MINIMUM_NATIVE_OVERHEAD_MEBIBYTES: u64 = 512;
const SYSTEM_APPLICATION_RESERVE_DIVISOR: u64 = 20;
const MINIMUM_SYSTEM_APPLICATION_RESERVE_MEBIBYTES: u64 = 1_536;
const UNKNOWN_MEMORY_LIMIT_FALLBACK_CAPACITY: usize = 1;
const MAXIMUM_RUNTIME_TRIAL_SLOT_CAPACITY: usize = i32::MAX as usize;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum SourceOfTrialSlotMemoryBudget {
    Default,
    Environment,
}

impl SourceOfTrialSlotMemoryBudget {
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Default => "default",
            Self::Environment => "environment",
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum SourceOfJvmMemoryLimit {
    CgroupV2,
    CgroupV1,
    HostAvailableMemory,
    ConservativeFallback,
}

impl SourceOfJvmMemoryLimit {
    pub fn as_str(self) -> &'static str {
        match self {
            Self::CgroupV2 => "cgroup_v2",
            Self::CgroupV1 => "cgroup_v1",
            Self::HostAvailableMemory => "host_available_memory",
            Self::ConservativeFallback => "conservative_fallback",
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum SourceOfJvmHeapConfiguration {
    Environment,
    Default,
}

impl SourceOfJvmHeapConfiguration {
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Environment => "environment",
            Self::Default => "default",
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct PlanOfLudiiRuntimeMemory {
    pub maximum_heap_bytes: u64,
    pub native_overhead_bytes: u64,
    /// Estimated whole-runtime heap plus native/JVM memory envelope.
    pub estimated_jvm_memory_bytes: u64,
    /// Marginal memory budget assigned to each additional Trial slot.
    /// Generic engine-owned estimate for every additional Trial, independent of game or agent.
    pub per_trial_slot_memory_budget_bytes: u64,
    pub source_of_trial_slot_memory_budget: SourceOfTrialSlotMemoryBudget,
    pub source_of_heap_configuration: SourceOfJvmHeapConfiguration,
    pub source_of_memory_limit: SourceOfJvmMemoryLimit,
    pub effective_memory_limit_bytes: Option<u64>,
    pub available_memory_at_start_bytes: Option<u64>,
    pub system_application_reserve_bytes: Option<u64>,
    pub usable_memory_budget_bytes: u64,
    pub maximum_trial_slot_capacity_by_memory: usize,
}

impl PlanOfLudiiRuntimeMemory {
    pub fn maximum_heap_mebibytes(&self) -> u64 {
        self.maximum_heap_bytes / BYTES_PER_MEBIBYTE
    }

    pub fn maximum_heap_argument(&self) -> String {
        format!("-Xmx{}m", self.maximum_heap_mebibytes())
    }

    pub fn describe_admission(&self) -> String {
        format!(
            concat!(
                "The estimated Ludii runtime memory envelope is {} bytes ({} bytes heap + ",
                "{} bytes native/JVM overhead). The per-additional-trial-slot estimate is ",
                "{} bytes ({}); {} slots fit the {}-byte usable budget after system/application ",
                "headroom.",
            ),
            self.estimated_jvm_memory_bytes,
            self.maximum_heap_bytes,
            self.native_overhead_bytes,
            self.per_trial_slot_memory_budget_bytes,
            self.source_of_trial_slot_memory_budget.as_str(),
            self.maximum_trial_slot_capacity_by_memory,
            self.usable_memory_budget_bytes,
        )
    }
}

#[derive(Clone)]
pub struct AdmissionOfLudiiRuntime {
    inner: Arc<InnerOfLudiiRuntimeAdmission>,
}

struct InnerOfLudiiRuntimeAdmission {
    plan: PlanOfLudiiRuntimeMemory,
    is_runtime_reserved: AtomicBool,
}

/// A cloneable reservation held for the lifetime of the one supervised JVM generation.
#[derive(Clone)]
pub struct ReservationOfLudiiRuntime {
    _inner: Arc<InnerOfLudiiRuntimeReservation>,
}

struct InnerOfLudiiRuntimeReservation {
    admission: AdmissionOfLudiiRuntime,
}

impl Drop for InnerOfLudiiRuntimeReservation {
    fn drop(&mut self) {
        if !self
            .admission
            .inner
            .is_runtime_reserved
            .swap(false, Ordering::AcqRel)
        {
            tracing::error!("The Ludii runtime memory reservation was released more than once");
        }
    }
}

impl AdmissionOfLudiiRuntime {
    /// Detects memory constraints once at application startup and creates the immutable
    /// memory budget for one lazy Ludii runtime and its bounded trial slots.
    pub fn detect(capabilities: &CapabilitiesOfMachine) -> Self {
        let (maximum_heap_mebibytes, source_of_heap_configuration) =
            resolve_maximum_heap_configuration(env::var(ENV_OF_JVM_MAX_HEAP_MEBIBYTES).ok());
        let maximum_heap_bytes = maximum_heap_mebibytes.saturating_mul(BYTES_PER_MEBIBYTE);
        let native_overhead_bytes = native_overhead_for_heap(maximum_heap_bytes);
        let estimated_jvm_memory_bytes = maximum_heap_bytes.saturating_add(native_overhead_bytes);
        let default_slot_budget_bytes =
            DEFAULT_TRIAL_SLOT_MEMORY_BUDGET_MEBIBYTES.saturating_mul(BYTES_PER_MEBIBYTE);
        let (per_trial_slot_memory_budget_bytes, source_of_trial_slot_memory_budget) =
            resolve_trial_slot_memory_budget(
                default_slot_budget_bytes,
                env::var(ENV_OF_TRIAL_SLOT_MEMORY_BUDGET_MEBIBYTES)
                    .ok()
                    .as_deref(),
            );

        let detected_memory = detect_available_memory(capabilities);
        let (
            source_of_memory_limit,
            effective_memory_limit_bytes,
            available_memory_at_start_bytes,
            system_application_reserve_bytes,
            usable_memory_budget_bytes,
            maximum_trial_slot_capacity_by_memory,
        ) = match detected_memory {
            Some((source, memory_limit_bytes, available_memory_bytes)) => {
                let reserve_bytes = reserve_for_system_and_application(memory_limit_bytes);
                let usable_bytes = available_memory_bytes.saturating_sub(reserve_bytes);
                let trial_slot_capacity = trial_slot_capacity_admitted_by_budget(
                    usable_bytes,
                    estimated_jvm_memory_bytes,
                    per_trial_slot_memory_budget_bytes,
                )
                .min(MAXIMUM_RUNTIME_TRIAL_SLOT_CAPACITY);
                (
                    source,
                    Some(memory_limit_bytes),
                    Some(available_memory_bytes),
                    Some(reserve_bytes),
                    usable_bytes,
                    trial_slot_capacity,
                )
            }
            None => {
                // Without a trustworthy host/cgroup sample, use the engine's explicit
                // one-slot fallback. Benchmark evidence never changes this runtime default.
                (
                    SourceOfJvmMemoryLimit::ConservativeFallback,
                    None,
                    None,
                    None,
                    estimated_jvm_memory_bytes,
                    UNKNOWN_MEMORY_LIMIT_FALLBACK_CAPACITY,
                )
            }
        };

        let plan = PlanOfLudiiRuntimeMemory {
            maximum_heap_bytes,
            native_overhead_bytes,
            estimated_jvm_memory_bytes,
            per_trial_slot_memory_budget_bytes,
            source_of_trial_slot_memory_budget,
            source_of_heap_configuration,
            source_of_memory_limit,
            effective_memory_limit_bytes,
            available_memory_at_start_bytes,
            system_application_reserve_bytes,
            usable_memory_budget_bytes,
            maximum_trial_slot_capacity_by_memory,
        };

        tracing::info!(
            maximum_heap_mebibytes,
            heap_configuration_source = source_of_heap_configuration.as_str(),
            memory_limit_source = source_of_memory_limit.as_str(),
            effective_memory_limit_bytes = ?effective_memory_limit_bytes,
            available_memory_at_start_bytes = ?available_memory_at_start_bytes,
            system_application_reserve_bytes = ?system_application_reserve_bytes,
            usable_memory_budget_bytes,
            estimated_jvm_memory_bytes,
            per_trial_slot_memory_budget_bytes,
            trial_slot_memory_budget_source = source_of_trial_slot_memory_budget.as_str(),
            maximum_trial_slot_capacity_by_memory,
            "Configured the single Ludii runtime memory-admission budget"
        );

        if source_of_memory_limit == SourceOfJvmMemoryLimit::ConservativeFallback {
            tracing::warn!(
                maximum_trial_slot_capacity_by_memory,
                concat!(
                    "Could not determine a reliable host or cgroup memory limit; using the ",
                    "conservative one-slot runtime fallback",
                )
            );
        } else if maximum_trial_slot_capacity_by_memory == 0 {
            tracing::warn!(
                usable_memory_budget_bytes,
                estimated_jvm_memory_bytes,
                "The detected memory headroom cannot admit the unified Ludii runtime"
            );
        }

        Self {
            inner: Arc::new(InnerOfLudiiRuntimeAdmission {
                plan,
                is_runtime_reserved: AtomicBool::new(false),
            }),
        }
    }

    pub fn plan(&self) -> &PlanOfLudiiRuntimeMemory {
        &self.inner.plan
    }

    /// Reads current free memory from the same source used by the startup admission plan.
    /// A cgroup sample is bounded by host headroom when available. A failed cgroup read
    /// remains unknown instead of silently switching to host memory.
    pub fn current_available_memory_bytes(
        &self,
        available_host_memory_bytes: Option<u64>,
    ) -> Option<u64> {
        match self.inner.plan.source_of_memory_limit {
            SourceOfJvmMemoryLimit::HostAvailableMemory => available_host_memory_bytes,
            SourceOfJvmMemoryLimit::CgroupV1 | SourceOfJvmMemoryLimit::CgroupV2 => {
                #[cfg(target_os = "linux")]
                {
                    detect_current_cgroup_memory_snapshot(self.inner.plan.source_of_memory_limit)
                        .map(|snapshot| {
                            minimum_of_host_and_cgroup_memory_headroom(
                                snapshot.available_bytes,
                                available_host_memory_bytes,
                            )
                        })
                }
                #[cfg(not(target_os = "linux"))]
                {
                    None
                }
            }
            SourceOfJvmMemoryLimit::ConservativeFallback => None,
        }
    }

    /// Whether the one runtime and at least one conservative trial-slot budget fit.
    pub fn can_admit_ludii_runtime(&self) -> bool {
        self.maximum_trial_slot_capacity_by_memory() > 0
    }

    pub fn maximum_trial_slot_capacity_by_memory(&self) -> usize {
        self.inner.plan.maximum_trial_slot_capacity_by_memory
    }

    pub fn is_runtime_reserved(&self) -> bool {
        self.inner.is_runtime_reserved.load(Ordering::Acquire)
    }

    /// Reserves the one runtime memory envelope before Java is spawned.
    pub fn try_reserve_ludii_runtime(&self) -> Result<ReservationOfLudiiRuntime, String> {
        if !self.can_admit_ludii_runtime() {
            return Err(self.message_when_ludii_runtime_is_not_admissible());
        }

        self.inner
            .is_runtime_reserved
            .compare_exchange(false, true, Ordering::AcqRel, Ordering::Acquire)
            .map_err(|_| {
                "The unified Ludii runtime already owns the machine memory reservation.".to_owned()
            })?;

        tracing::info!(
            estimated_jvm_memory_bytes = self.inner.plan.estimated_jvm_memory_bytes,
            maximum_heap_bytes = self.inner.plan.maximum_heap_bytes,
            native_overhead_bytes = self.inner.plan.native_overhead_bytes,
            "Admitted the unified Ludii runtime JVM"
        );

        Ok(ReservationOfLudiiRuntime {
            _inner: Arc::new(InnerOfLudiiRuntimeReservation {
                admission: self.clone(),
            }),
        })
    }

    pub fn message_when_ludii_runtime_is_not_admissible(&self) -> String {
        format!(
            concat!(
                "The current memory budget cannot admit the unified Ludii runtime. {} ",
                "Reduce VOLVELLE_JVM_MAX_HEAP_MIB or free system memory, then restart Volvelle.",
            ),
            self.inner.plan.describe_admission()
        )
    }
}

/// Parses a generic engine memory-budget override. It does not identify or load any
/// benchmark, game, agent, workload class, or calibration artifact.
fn parse_trial_slot_memory_budget_mebibytes(value: &str) -> Option<u64> {
    if value.is_empty() || !value.bytes().all(|byte| byte.is_ascii_digit()) {
        return None;
    }

    value
        .parse::<u64>()
        .ok()
        .filter(|mebibytes| *mebibytes > 0)
        .and_then(|mebibytes| mebibytes.checked_mul(BYTES_PER_MEBIBYTE))
}

fn resolve_trial_slot_memory_budget(
    default_budget_bytes: u64,
    configured_budget_mebibytes: Option<&str>,
) -> (u64, SourceOfTrialSlotMemoryBudget) {
    match configured_budget_mebibytes.and_then(parse_trial_slot_memory_budget_mebibytes) {
        Some(budget_bytes) => (budget_bytes, SourceOfTrialSlotMemoryBudget::Environment),
        None => (default_budget_bytes, SourceOfTrialSlotMemoryBudget::Default),
    }
}

fn trial_slot_capacity_admitted_by_budget(
    usable_memory_budget_bytes: u64,
    estimated_jvm_memory_bytes: u64,
    per_trial_slot_memory_budget_bytes: u64,
) -> usize {
    if estimated_jvm_memory_bytes == 0
        || usable_memory_budget_bytes < estimated_jvm_memory_bytes
        || per_trial_slot_memory_budget_bytes == 0
    {
        return 0;
    }

    let additional_slots = (usable_memory_budget_bytes - estimated_jvm_memory_bytes)
        / per_trial_slot_memory_budget_bytes;
    usize::try_from(additional_slots)
        .unwrap_or(usize::MAX)
        .saturating_add(1)
}

#[cfg(any(target_os = "linux", test))]
fn minimum_of_host_and_cgroup_memory_headroom(
    available_cgroup_memory_bytes: u64,
    available_host_memory_bytes: Option<u64>,
) -> u64 {
    available_host_memory_bytes.map_or(available_cgroup_memory_bytes, |host_available| {
        available_cgroup_memory_bytes.min(host_available)
    })
}

fn resolve_maximum_heap_configuration(
    configured_mebibytes: Option<String>,
) -> (u64, SourceOfJvmHeapConfiguration) {
    match configured_mebibytes {
        Some(value) => match parse_maximum_heap_mebibytes(&value) {
            Ok(maximum_heap_mebibytes) => (
                maximum_heap_mebibytes,
                SourceOfJvmHeapConfiguration::Environment,
            ),
            Err(error) => {
                tracing::warn!(
                    configured_value = %value,
                    %error,
                    default_heap_mebibytes = DEFAULT_JVM_MAX_HEAP_MEBIBYTES,
                    "Invalid JVM maximum heap configuration; using the documented default"
                );
                (
                    DEFAULT_JVM_MAX_HEAP_MEBIBYTES,
                    SourceOfJvmHeapConfiguration::Default,
                )
            }
        },
        None => (
            DEFAULT_JVM_MAX_HEAP_MEBIBYTES,
            SourceOfJvmHeapConfiguration::Default,
        ),
    }
}

fn parse_maximum_heap_mebibytes(value: &str) -> Result<u64, String> {
    let value = value.trim();
    let maximum_heap_mebibytes = value
        .parse::<u64>()
        .map_err(|_| "The value must be a whole number of MiB.".to_owned())?;
    if !(MINIMUM_JVM_MAX_HEAP_MEBIBYTES..=MAXIMUM_JVM_MAX_HEAP_MEBIBYTES)
        .contains(&maximum_heap_mebibytes)
    {
        return Err(format!(
            "The heap size must be between {MINIMUM_JVM_MAX_HEAP_MEBIBYTES} and {MAXIMUM_JVM_MAX_HEAP_MEBIBYTES} MiB."
        ));
    }
    Ok(maximum_heap_mebibytes)
}

fn native_overhead_for_heap(maximum_heap_bytes: u64) -> u64 {
    let minimum_overhead = MINIMUM_NATIVE_OVERHEAD_MEBIBYTES * BYTES_PER_MEBIBYTE;
    (maximum_heap_bytes / NATIVE_OVERHEAD_DIVISOR).max(minimum_overhead)
}

fn reserve_for_system_and_application(memory_limit_bytes: u64) -> u64 {
    let minimum_reserve = MINIMUM_SYSTEM_APPLICATION_RESERVE_MEBIBYTES * BYTES_PER_MEBIBYTE;
    let proportional_reserve = memory_limit_bytes / SYSTEM_APPLICATION_RESERVE_DIVISOR;
    minimum_reserve.max(proportional_reserve)
}

fn detect_available_memory(
    capabilities: &CapabilitiesOfMachine,
) -> Option<(SourceOfJvmMemoryLimit, u64, u64)> {
    let diagnostics = &capabilities.resource_diagnostics;
    if let Some(cgroup_limit_bytes) = diagnostics.cgroup_memory_limit_bytes {
        // A finite cgroup limit with an unavailable usage sample is not permission to
        // fall back to host RAM: doing so could admit more trials than the container allows.
        let cgroup_available_bytes = diagnostics.cgroup_memory_available_bytes?;
        let effective_limit_bytes = if capabilities.total_memory_bytes > 0 {
            cgroup_limit_bytes.min(capabilities.total_memory_bytes)
        } else {
            cgroup_limit_bytes
        };
        let available_bytes = cgroup_available_bytes.min(capabilities.available_memory_bytes);
        let source = match diagnostics.cgroup_version {
            Some(1) => SourceOfJvmMemoryLimit::CgroupV1,
            Some(2) => SourceOfJvmMemoryLimit::CgroupV2,
            _ => return None,
        };
        return Some((source, effective_limit_bytes, available_bytes));
    }

    if diagnostics.cgroup_status == "unreadable" {
        return None;
    }

    if capabilities.total_memory_bytes > 0
        && capabilities.available_memory_bytes <= capabilities.total_memory_bytes
    {
        return Some((
            SourceOfJvmMemoryLimit::HostAvailableMemory,
            capabilities.total_memory_bytes,
            capabilities.available_memory_bytes,
        ));
    }

    None
}

#[cfg(target_os = "linux")]
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
struct SnapshotOfCgroupMemory {
    source: SourceOfJvmMemoryLimit,
    limit_bytes: u64,
    available_bytes: u64,
}

#[cfg(all(target_os = "linux", test))]
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
struct ErrorOfCgroupMemorySnapshot;

#[cfg(all(target_os = "linux", test))]
fn read_current_cgroup_memory_snapshot_for_hierarchy(
    cgroup_mount: &Path,
    group_path: &str,
    name_of_memory_limit_file: &str,
    name_of_current_usage_file: &str,
    source: SourceOfJvmMemoryLimit,
) -> Option<SnapshotOfCgroupMemory> {
    let mut directory = cgroup_mount.join(group_path.trim_start_matches('/'));
    let mut most_restrictive_snapshot: Option<SnapshotOfCgroupMemory> = None;

    loop {
        match read_cgroup_memory_snapshot(
            &directory,
            name_of_memory_limit_file,
            name_of_current_usage_file,
            source,
        ) {
            Ok(Some(snapshot)) => {
                most_restrictive_snapshot = Some(match most_restrictive_snapshot {
                    Some(previous) => SnapshotOfCgroupMemory {
                        source,
                        limit_bytes: previous.limit_bytes.min(snapshot.limit_bytes),
                        available_bytes: previous.available_bytes.min(snapshot.available_bytes),
                    },
                    None => snapshot,
                });
            }
            Ok(None) => {}
            // A finite limit without a trustworthy usage sample makes the hierarchy
            // unknown. Do not silently fall back to a less restrictive ancestor.
            Err(ErrorOfCgroupMemorySnapshot) => return None,
        }

        if directory == cgroup_mount || !directory.pop() {
            break;
        }
    }

    most_restrictive_snapshot
}

#[cfg(all(target_os = "linux", test))]
fn read_cgroup_memory_snapshot_for_hierarchy(
    cgroup_mount: &Path,
    group_path: &str,
    name_of_memory_limit_file: &str,
    name_of_current_usage_file: &str,
    source: SourceOfJvmMemoryLimit,
) -> Option<SnapshotOfCgroupMemory> {
    read_current_cgroup_memory_snapshot_for_hierarchy(
        cgroup_mount,
        group_path,
        name_of_memory_limit_file,
        name_of_current_usage_file,
        source,
    )
}

#[cfg(target_os = "linux")]
fn detect_current_cgroup_memory_snapshot(
    source: SourceOfJvmMemoryLimit,
) -> Option<SnapshotOfCgroupMemory> {
    // Reuse the canonical probe so startup admission and live adaptive admission apply
    // identical v1/v2 parsing, ancestor limits, and fail-closed behavior.
    let diagnostics = detect_diagnostics_of_machine_resources();
    let expected_version = match source {
        SourceOfJvmMemoryLimit::CgroupV1 => 1,
        SourceOfJvmMemoryLimit::CgroupV2 => 2,
        SourceOfJvmMemoryLimit::HostAvailableMemory
        | SourceOfJvmMemoryLimit::ConservativeFallback => return None,
    };
    if diagnostics.cgroup_version != Some(expected_version)
        || diagnostics.cgroup_status != "readable"
    {
        return None;
    }

    Some(SnapshotOfCgroupMemory {
        source,
        limit_bytes: diagnostics.cgroup_memory_limit_bytes?,
        available_bytes: diagnostics.cgroup_memory_available_bytes?,
    })
}

#[cfg(all(target_os = "linux", test))]
fn read_cgroup_memory_snapshot(
    directory: &Path,
    name_of_memory_limit_file: &str,
    name_of_current_usage_file: &str,
    source: SourceOfJvmMemoryLimit,
) -> Result<Option<SnapshotOfCgroupMemory>, ErrorOfCgroupMemorySnapshot> {
    let limit_path = directory.join(name_of_memory_limit_file);
    let limit_contents = match fs::read_to_string(limit_path) {
        Ok(contents) => contents,
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => return Ok(None),
        Err(_) => return Err(ErrorOfCgroupMemorySnapshot),
    };
    let limit_value = limit_contents.trim();
    if limit_value == "max" {
        return Ok(None);
    }

    // Parse separately so malformed data fails closed while the cgroup v1 unlimited
    // sentinel remains distinguishable from a finite limit.
    let numeric_limit = limit_value
        .parse::<u64>()
        .map_err(|_| ErrorOfCgroupMemorySnapshot)?;
    if numeric_limit >= (1_u64 << 60) {
        return Ok(None);
    }
    let limit_bytes = parse_finite_cgroup_limit(limit_value).ok_or(ErrorOfCgroupMemorySnapshot)?;
    let usage_contents = fs::read_to_string(directory.join(name_of_current_usage_file))
        .map_err(|_| ErrorOfCgroupMemorySnapshot)?;
    let current_usage_bytes = usage_contents
        .trim()
        .parse::<u64>()
        .map_err(|_| ErrorOfCgroupMemorySnapshot)?;

    Ok(Some(SnapshotOfCgroupMemory {
        source,
        limit_bytes,
        available_bytes: limit_bytes.saturating_sub(current_usage_bytes),
    }))
}

#[cfg(test)]
fn parse_finite_cgroup_limit(contents: &str) -> Option<u64> {
    let value = contents.trim();
    if value.is_empty() || value == "max" {
        return None;
    }
    let limit_bytes = value.parse::<u64>().ok()?;
    // cgroup v1 represents an unlimited limit with a very large sentinel value.
    (limit_bytes < (1_u64 << 60)).then_some(limit_bytes)
}

#[cfg(all(target_os = "linux", test))]
fn path_of_cgroup_v2(contents: &str) -> Option<&str> {
    contents.lines().find_map(|line| {
        let (hierarchy, group_path) = line.split_once("::")?;
        (hierarchy == "0").then_some(group_path)
    })
}

#[cfg(all(target_os = "linux", test))]
fn path_of_cgroup_v1_memory(contents: &str) -> Option<&str> {
    contents.lines().find_map(|line| {
        let (hierarchy, rest) = line.split_once(':')?;
        let (controllers, group_path) = rest.split_once(':')?;
        let has_memory_controller = controllers
            .split(',')
            .any(|controller| controller == "memory");
        (!hierarchy.is_empty() && has_memory_controller).then_some(group_path)
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn plan_for_capacity(
        usable_memory_budget_bytes: u64,
        maximum_trial_slot_capacity_by_memory: usize,
    ) -> PlanOfLudiiRuntimeMemory {
        PlanOfLudiiRuntimeMemory {
            maximum_heap_bytes: 1_536 * BYTES_PER_MEBIBYTE,
            native_overhead_bytes: 768 * BYTES_PER_MEBIBYTE,
            estimated_jvm_memory_bytes: 2_304 * BYTES_PER_MEBIBYTE,
            per_trial_slot_memory_budget_bytes: 1_024 * BYTES_PER_MEBIBYTE,
            source_of_trial_slot_memory_budget: SourceOfTrialSlotMemoryBudget::Default,
            source_of_heap_configuration: SourceOfJvmHeapConfiguration::Default,
            source_of_memory_limit: SourceOfJvmMemoryLimit::HostAvailableMemory,
            effective_memory_limit_bytes: Some(16 * BYTES_PER_GIBIBYTE),
            available_memory_at_start_bytes: Some(12 * BYTES_PER_GIBIBYTE),
            system_application_reserve_bytes: Some(2 * BYTES_PER_GIBIBYTE),
            usable_memory_budget_bytes,
            maximum_trial_slot_capacity_by_memory,
        }
    }

    #[test]
    fn runtime_trial_slot_budget_is_generic_and_operator_configurable() {
        let default_budget = DEFAULT_TRIAL_SLOT_MEMORY_BUDGET_MEBIBYTES * BYTES_PER_MEBIBYTE;

        assert_eq!(DEFAULT_TRIAL_SLOT_MEMORY_BUDGET_MEBIBYTES, 1_024);
        assert_eq!(
            ENV_OF_TRIAL_SLOT_MEMORY_BUDGET_MEBIBYTES,
            "VOLVELLE_TRIAL_SLOT_MEMORY_BUDGET_MIB"
        );
        assert_eq!(
            resolve_trial_slot_memory_budget(default_budget, None),
            (default_budget, SourceOfTrialSlotMemoryBudget::Default)
        );
        assert_eq!(
            resolve_trial_slot_memory_budget(default_budget, Some("256")),
            (
                256 * BYTES_PER_MEBIBYTE,
                SourceOfTrialSlotMemoryBudget::Environment
            )
        );
        for invalid_value in ["", "0", " 256", "256 ", "+256", "256MiB", "-256"] {
            assert_eq!(
                resolve_trial_slot_memory_budget(default_budget, Some(invalid_value)),
                (default_budget, SourceOfTrialSlotMemoryBudget::Default),
                "invalid generic memory budget {invalid_value:?} must retain the engine default",
            );
        }
    }

    #[test]
    fn runtime_trial_slot_budget_has_no_workload_or_agent_dimension() {
        let default_budget = DEFAULT_TRIAL_SLOT_MEMORY_BUDGET_MEBIBYTES * BYTES_PER_MEBIBYTE;
        let random_named_workload = resolve_trial_slot_memory_budget(default_budget, None);
        let uct_named_workload = resolve_trial_slot_memory_budget(default_budget, None);
        let unlisted_game = resolve_trial_slot_memory_budget(default_budget, None);

        assert_eq!(random_named_workload, uct_named_workload);
        assert_eq!(uct_named_workload, unlisted_game);
    }

    #[test]
    fn memory_capacity_is_bounded_by_runtime_representation_after_overflow_safe_calculation() {
        let capacity = trial_slot_capacity_admitted_by_budget(u64::MAX, 1, 1)
            .min(MAXIMUM_RUNTIME_TRIAL_SLOT_CAPACITY);

        assert_eq!(capacity, i32::MAX as usize);
    }

    #[test]
    fn finite_cgroup_capacity_uses_the_stricter_host_and_cgroup_memory_headroom() {
        let capabilities = CapabilitiesOfMachine {
            cpu_model: "Test CPU".to_owned(),
            physical_core_count: Some(4),
            logical_processor_count: 8,
            available_parallelism: 8,
            total_memory_bytes: 16 * BYTES_PER_GIBIBYTE,
            available_memory_bytes: 2 * BYTES_PER_GIBIBYTE,
            operating_system: "Test OS".to_owned(),
            architecture: "test-architecture".to_owned(),
            resource_diagnostics:
                crate::infrastructure::resource_probe::DiagnosticsOfMachineResources {
                    cgroup_version: Some(2),
                    cgroup_status: "readable",
                    cgroup_memory_limit_bytes: Some(8 * BYTES_PER_GIBIBYTE),
                    cgroup_memory_available_bytes: Some(3 * BYTES_PER_GIBIBYTE),
                    ..Default::default()
                },
        };

        assert_eq!(
            detect_available_memory(&capabilities),
            Some((
                SourceOfJvmMemoryLimit::CgroupV2,
                8 * BYTES_PER_GIBIBYTE,
                2 * BYTES_PER_GIBIBYTE,
            ))
        );
    }

    #[test]
    fn low_memory_headroom_does_not_admit_the_shared_runtime() {
        assert_eq!(trial_slot_capacity_admitted_by_budget(100, 101, 1), 0);
        assert_eq!(trial_slot_capacity_admitted_by_budget(100, 100, 1), 1);
    }

    #[test]
    fn finite_cgroup_limit_without_usage_sample_is_not_replaced_by_host_memory() {
        let capabilities = CapabilitiesOfMachine {
            cpu_model: "Test CPU".to_owned(),
            physical_core_count: Some(4),
            logical_processor_count: 8,
            available_parallelism: 8,
            total_memory_bytes: 16 * BYTES_PER_GIBIBYTE,
            available_memory_bytes: 12 * BYTES_PER_GIBIBYTE,
            operating_system: "Test OS".to_owned(),
            architecture: "test-architecture".to_owned(),
            resource_diagnostics:
                crate::infrastructure::resource_probe::DiagnosticsOfMachineResources {
                    cgroup_version: Some(2),
                    cgroup_status: "readable",
                    cgroup_memory_limit_bytes: Some(4 * BYTES_PER_GIBIBYTE),
                    cgroup_memory_available_bytes: None,
                    ..Default::default()
                },
        };

        assert_eq!(detect_available_memory(&capabilities), None);
    }

    #[test]
    fn runtime_memory_sampling_uses_the_startup_memory_source() {
        let mut host_plan = plan_for_capacity(2_304 * BYTES_PER_MEBIBYTE, 1);
        host_plan.source_of_memory_limit = SourceOfJvmMemoryLimit::HostAvailableMemory;
        let host_admission = AdmissionOfLudiiRuntime {
            inner: Arc::new(InnerOfLudiiRuntimeAdmission {
                plan: host_plan,
                is_runtime_reserved: AtomicBool::new(false),
            }),
        };
        assert_eq!(
            host_admission.current_available_memory_bytes(Some(123)),
            Some(123)
        );

        let mut fallback_plan = plan_for_capacity(2_304 * BYTES_PER_MEBIBYTE, 1);
        fallback_plan.source_of_memory_limit = SourceOfJvmMemoryLimit::ConservativeFallback;
        let fallback_admission = AdmissionOfLudiiRuntime {
            inner: Arc::new(InnerOfLudiiRuntimeAdmission {
                plan: fallback_plan,
                is_runtime_reserved: AtomicBool::new(false),
            }),
        };
        assert_eq!(
            fallback_admission.current_available_memory_bytes(Some(123)),
            None
        );
        assert_eq!(host_admission.current_available_memory_bytes(None), None);
    }

    #[test]
    fn cgroup_headroom_is_never_greater_than_measured_host_headroom() {
        assert_eq!(
            minimum_of_host_and_cgroup_memory_headroom(500, Some(300)),
            300
        );
        assert_eq!(
            minimum_of_host_and_cgroup_memory_headroom(300, Some(500)),
            300
        );
        assert_eq!(minimum_of_host_and_cgroup_memory_headroom(300, None), 300);
    }

    #[cfg(target_os = "linux")]
    #[test]
    fn runtime_cgroup_sampling_uses_the_most_restrictive_ancestor_headroom() {
        let directory = tempfile::tempdir().expect("a temporary cgroup hierarchy should exist");
        let child = directory.path().join("child");
        std::fs::create_dir_all(&child).expect("the child cgroup directory should be created");
        std::fs::write(child.join("memory.max"), "1024")
            .expect("the child memory limit should be written");
        std::fs::write(child.join("memory.current"), "256")
            .expect("the child memory usage should be written");
        std::fs::write(directory.path().join("memory.max"), "2048")
            .expect("the parent memory limit should be written");
        std::fs::write(directory.path().join("memory.current"), "1800")
            .expect("the parent memory usage should be written");

        assert_eq!(
            read_current_cgroup_memory_snapshot_for_hierarchy(
                directory.path(),
                "child",
                "memory.max",
                "memory.current",
                SourceOfJvmMemoryLimit::CgroupV2,
            ),
            Some(SnapshotOfCgroupMemory {
                source: SourceOfJvmMemoryLimit::CgroupV2,
                limit_bytes: 1_024,
                available_bytes: 248,
            }),
        );
    }

    #[cfg(target_os = "linux")]
    #[test]
    fn runtime_cgroup_sampling_returns_unknown_when_a_finite_limit_usage_read_fails() {
        let directory = tempfile::tempdir().expect("a temporary cgroup hierarchy should exist");
        let child = directory.path().join("child");
        std::fs::create_dir_all(&child).expect("the child cgroup directory should be created");
        std::fs::write(child.join("memory.max"), "1024")
            .expect("the child memory limit should be written");
        std::fs::write(directory.path().join("memory.max"), "2048")
            .expect("the parent memory limit should be written");
        std::fs::write(directory.path().join("memory.current"), "256")
            .expect("the parent memory usage should be written");

        assert_eq!(
            read_current_cgroup_memory_snapshot_for_hierarchy(
                directory.path(),
                "child",
                "memory.max",
                "memory.current",
                SourceOfJvmMemoryLimit::CgroupV2,
            ),
            None,
            "a missing usage sample must not be replaced with a less restrictive parent reading",
        );
    }

    #[test]
    fn heap_configuration_accepts_values_within_the_supported_range() {
        assert_eq!(parse_maximum_heap_mebibytes("1024").unwrap(), 1_024);
        assert_eq!(parse_maximum_heap_mebibytes(" 2048 ").unwrap(), 2_048);
        assert!(parse_maximum_heap_mebibytes("511").is_err());
        assert!(parse_maximum_heap_mebibytes("65537").is_err());
        assert!(parse_maximum_heap_mebibytes("1.5G").is_err());

        let plan = plan_for_capacity(2_304 * BYTES_PER_MEBIBYTE, 1);
        assert_eq!(plan.maximum_heap_argument(), "-Xmx1536m");
    }

    #[test]
    fn heap_configuration_uses_the_default_and_tracks_a_valid_override() {
        assert_eq!(
            resolve_maximum_heap_configuration(None),
            (
                DEFAULT_JVM_MAX_HEAP_MEBIBYTES,
                SourceOfJvmHeapConfiguration::Default,
            )
        );
        assert_eq!(
            resolve_maximum_heap_configuration(Some("2048".to_owned())),
            (2_048, SourceOfJvmHeapConfiguration::Environment)
        );
        assert_eq!(
            resolve_maximum_heap_configuration(Some("invalid".to_owned())),
            (
                DEFAULT_JVM_MAX_HEAP_MEBIBYTES,
                SourceOfJvmHeapConfiguration::Default,
            )
        );
    }

    #[test]
    fn engine_memory_defaults_are_independent_of_benchmark_policy() {
        assert_eq!(NATIVE_OVERHEAD_DIVISOR, 2);
        assert_eq!(MINIMUM_NATIVE_OVERHEAD_MEBIBYTES, 512);
        assert_eq!(SYSTEM_APPLICATION_RESERVE_DIVISOR, 20);
        assert_eq!(MINIMUM_SYSTEM_APPLICATION_RESERVE_MEBIBYTES, 1_536);
        assert_eq!(UNKNOWN_MEMORY_LIMIT_FALLBACK_CAPACITY, 1);
        assert_eq!(MAXIMUM_RUNTIME_TRIAL_SLOT_CAPACITY, i32::MAX as usize);
    }

    #[test]
    fn memory_slot_capacity_includes_the_runtime_envelope_and_each_additional_slot() {
        let runtime_memory_bytes = 2_304 * BYTES_PER_MEBIBYTE;
        let per_trial_slot_memory_bytes = runtime_memory_bytes;

        assert_eq!(
            trial_slot_capacity_admitted_by_budget(
                runtime_memory_bytes * 3,
                runtime_memory_bytes,
                per_trial_slot_memory_bytes,
            ),
            3
        );
        assert_eq!(
            trial_slot_capacity_admitted_by_budget(
                runtime_memory_bytes * 3 - 1,
                runtime_memory_bytes,
                per_trial_slot_memory_bytes,
            ),
            2,
            "a partial additional-slot budget must not be rounded up",
        );
        assert_eq!(
            trial_slot_capacity_admitted_by_budget(
                runtime_memory_bytes - 1,
                runtime_memory_bytes,
                per_trial_slot_memory_bytes,
            ),
            0
        );
        assert_eq!(
            trial_slot_capacity_admitted_by_budget(
                runtime_memory_bytes * 2,
                runtime_memory_bytes,
                0,
            ),
            0
        );
    }

    #[test]
    fn generic_default_budget_allows_more_slots_than_a_full_runtime_envelope() {
        let runtime_envelope = 2_304 * BYTES_PER_MEBIBYTE;
        let default_budget = DEFAULT_TRIAL_SLOT_MEMORY_BUDGET_MEBIBYTES * BYTES_PER_MEBIBYTE;
        let usable_memory = 20 * BYTES_PER_GIBIBYTE;

        let capacity =
            trial_slot_capacity_admitted_by_budget(usable_memory, runtime_envelope, default_budget);
        let full_runtime_envelope_capacity = trial_slot_capacity_admitted_by_budget(
            usable_memory,
            runtime_envelope,
            runtime_envelope,
        );

        assert_eq!(capacity, 18);
        assert_eq!(full_runtime_envelope_capacity, 8);
        assert!(capacity > full_runtime_envelope_capacity);
    }

    #[test]
    fn native_overhead_uses_engine_owned_default_divisor_and_minimum() {
        let small_heap = 512 * BYTES_PER_MEBIBYTE;
        let large_heap = 2_048 * BYTES_PER_MEBIBYTE;
        let minimum_overhead = MINIMUM_NATIVE_OVERHEAD_MEBIBYTES * BYTES_PER_MEBIBYTE;

        assert_eq!(native_overhead_for_heap(small_heap), minimum_overhead);
        assert_eq!(
            native_overhead_for_heap(large_heap),
            large_heap / NATIVE_OVERHEAD_DIVISOR
        );
    }

    #[test]
    fn system_reserve_uses_engine_owned_default_divisor_and_minimum() {
        let minimum_reserve = MINIMUM_SYSTEM_APPLICATION_RESERVE_MEBIBYTES * BYTES_PER_MEBIBYTE;

        assert_eq!(
            reserve_for_system_and_application(16 * BYTES_PER_GIBIBYTE),
            minimum_reserve
        );
        assert_eq!(
            reserve_for_system_and_application(64 * BYTES_PER_GIBIBYTE),
            (64 * BYTES_PER_GIBIBYTE) / SYSTEM_APPLICATION_RESERVE_DIVISOR
        );
    }

    #[test]
    fn cgroup_limit_parsing_rejects_unlimited_and_malformed_values() {
        assert_eq!(
            parse_finite_cgroup_limit("1073741824\n"),
            Some(BYTES_PER_GIBIBYTE)
        );
        assert_eq!(parse_finite_cgroup_limit("max"), None);
        assert_eq!(parse_finite_cgroup_limit("0"), Some(0));
        assert_eq!(parse_finite_cgroup_limit("9223372036854771712"), None);
        assert_eq!(parse_finite_cgroup_limit("unavailable"), None);
    }

    #[cfg(target_os = "linux")]
    #[test]
    fn cgroup_memory_admission_uses_the_most_restrictive_ancestor_limit() {
        use std::fs;

        let cgroup_mount = std::env::temp_dir().join(format!(
            "volvelle-cgroup-hierarchy-test-{}",
            std::process::id()
        ));
        let group = cgroup_mount.join("slice/user");
        fs::create_dir_all(&group).expect("cgroup fixture should be created");
        fs::write(cgroup_mount.join("memory.max"), "max").unwrap();
        fs::write(cgroup_mount.join("memory.current"), "0").unwrap();
        fs::write(cgroup_mount.join("slice/memory.max"), "8589934592").unwrap();
        fs::write(cgroup_mount.join("slice/memory.current"), "6442450944").unwrap();
        fs::write(group.join("memory.max"), "4294967296").unwrap();
        fs::write(group.join("memory.current"), "1073741824").unwrap();

        let snapshot = read_cgroup_memory_snapshot_for_hierarchy(
            &cgroup_mount,
            "/slice/user",
            "memory.max",
            "memory.current",
            SourceOfJvmMemoryLimit::CgroupV2,
        )
        .expect("a finite ancestor cgroup limit should be found");

        assert_eq!(snapshot.limit_bytes, 4 * BYTES_PER_GIBIBYTE);
        assert_eq!(snapshot.available_bytes, 2 * BYTES_PER_GIBIBYTE);

        fs::remove_dir_all(cgroup_mount).expect("cgroup fixture should be removed");
    }

    #[cfg(target_os = "linux")]
    #[test]
    fn cgroup_paths_resolve_v2_and_memory_controller_v1_entries() {
        let v2 = "0::/user.slice/user-1000.slice/session-2.scope\n";
        let v1 = "2:cpu,cpuacct:/\n5:memory:/docker/abc123\n";

        assert_eq!(
            path_of_cgroup_v2(v2),
            Some("/user.slice/user-1000.slice/session-2.scope")
        );
        assert_eq!(path_of_cgroup_v1_memory(v1), Some("/docker/abc123"));
        assert_eq!(path_of_cgroup_v2(v1), None);
        assert_eq!(path_of_cgroup_v1_memory(v2), None);
    }

    #[test]
    fn an_unknown_memory_limit_uses_the_engine_fallback_capacity() {
        let maximum_heap_bytes = DEFAULT_JVM_MAX_HEAP_MEBIBYTES * BYTES_PER_MEBIBYTE;
        let native_overhead_bytes = native_overhead_for_heap(maximum_heap_bytes);
        let estimated_runtime_bytes = maximum_heap_bytes + native_overhead_bytes;
        let fallback = PlanOfLudiiRuntimeMemory {
            maximum_heap_bytes,
            native_overhead_bytes,
            estimated_jvm_memory_bytes: estimated_runtime_bytes,
            per_trial_slot_memory_budget_bytes: DEFAULT_TRIAL_SLOT_MEMORY_BUDGET_MEBIBYTES
                * BYTES_PER_MEBIBYTE,
            source_of_trial_slot_memory_budget: SourceOfTrialSlotMemoryBudget::Default,
            source_of_heap_configuration: SourceOfJvmHeapConfiguration::Default,
            source_of_memory_limit: SourceOfJvmMemoryLimit::ConservativeFallback,
            effective_memory_limit_bytes: None,
            available_memory_at_start_bytes: None,
            system_application_reserve_bytes: None,
            usable_memory_budget_bytes: estimated_runtime_bytes,
            maximum_trial_slot_capacity_by_memory: UNKNOWN_MEMORY_LIMIT_FALLBACK_CAPACITY,
        };

        let admission = AdmissionOfLudiiRuntime {
            inner: Arc::new(InnerOfLudiiRuntimeAdmission {
                plan: fallback.clone(),
                is_runtime_reserved: AtomicBool::new(false),
            }),
        };

        assert_eq!(fallback.maximum_trial_slot_capacity_by_memory, 1);
        assert!(admission.can_admit_ludii_runtime());
        assert_eq!(
            fallback.source_of_memory_limit.as_str(),
            "conservative_fallback"
        );
    }

    #[test]
    fn runtime_reservation_is_exclusive_and_released_on_drop() {
        let admission = AdmissionOfLudiiRuntime {
            inner: Arc::new(InnerOfLudiiRuntimeAdmission {
                plan: plan_for_capacity(2_304 * BYTES_PER_MEBIBYTE, 1),
                is_runtime_reserved: AtomicBool::new(false),
            }),
        };

        let reservation = admission.try_reserve_ludii_runtime().unwrap();
        assert!(admission.is_runtime_reserved());
        assert!(admission.try_reserve_ludii_runtime().is_err());
        drop(reservation);
        assert!(!admission.is_runtime_reserved());
        assert!(admission.try_reserve_ludii_runtime().is_ok());
    }

    #[test]
    fn concurrent_startups_cannot_reserve_the_runtime_twice() {
        use std::sync::Barrier;

        let admission = Arc::new(AdmissionOfLudiiRuntime {
            inner: Arc::new(InnerOfLudiiRuntimeAdmission {
                plan: plan_for_capacity(2_304 * BYTES_PER_MEBIBYTE, 1),
                is_runtime_reserved: AtomicBool::new(false),
            }),
        });
        let barrier = Arc::new(Barrier::new(8));
        let count_of_admissions = Arc::new(AtomicUsize::new(0));
        let threads = (0..8)
            .map(|_| {
                let admission = Arc::clone(&admission);
                let barrier = Arc::clone(&barrier);
                let count_of_admissions = Arc::clone(&count_of_admissions);
                std::thread::spawn(move || {
                    barrier.wait();
                    let reservation = admission.try_reserve_ludii_runtime().ok();
                    if reservation.is_some() {
                        count_of_admissions.fetch_add(1, Ordering::SeqCst);
                    }
                    barrier.wait();
                    drop(reservation);
                })
            })
            .collect::<Vec<_>>();

        for thread in threads {
            thread.join().expect("reservation thread should complete");
        }

        assert_eq!(count_of_admissions.load(Ordering::SeqCst), 1);
        assert!(!admission.is_runtime_reserved());
    }

    #[test]
    fn a_zero_memory_slot_budget_rejects_runtime_startup() {
        let admission = AdmissionOfLudiiRuntime {
            inner: Arc::new(InnerOfLudiiRuntimeAdmission {
                plan: plan_for_capacity(0, 0),
                is_runtime_reserved: AtomicBool::new(false),
            }),
        };

        assert!(!admission.can_admit_ludii_runtime());
        assert!(admission.try_reserve_ludii_runtime().is_err());
        assert!(!admission.is_runtime_reserved());
    }
}
