//! JVM heap configuration and Rust-owned admission for every Ludii JVM process.
//!
//! A process reservation includes its configured maximum Java heap plus a conservative
//! allowance for native/JVM memory (thread stacks, code cache, metaspace, direct buffers,
//! native libraries, and allocator overhead). The global budget also keeps an explicit
//! operating-system/application reserve. This is an admission estimate, not an OS-enforced
//! RSS limit; the operating system remains the final containment boundary.

use std::{
    env,
    sync::{
        Arc,
        atomic::{AtomicUsize, Ordering},
    },
};

#[cfg(target_os = "linux")]
use std::{fs, path::Path};

use crate::infrastructure::machine_resources::CapabilitiesOfMachine;

pub const ENV_OF_JVM_MAX_HEAP_MEBIBYTES: &str = "VOLVELLE_JVM_MAX_HEAP_MIB";
pub const DEFAULT_JVM_MAX_HEAP_MEBIBYTES: u64 = 1_536;
const MINIMUM_JVM_MAX_HEAP_MEBIBYTES: u64 = 512;
const MAXIMUM_JVM_MAX_HEAP_MEBIBYTES: u64 = 65_536;
const BYTES_PER_MEBIBYTE: u64 = 1_048_576;
#[cfg(test)]
const BYTES_PER_GIBIBYTE: u64 = 1_073_741_824;
const MINIMUM_NATIVE_OVERHEAD_BYTES: u64 = 512 * BYTES_PER_MEBIBYTE;
const NATIVE_OVERHEAD_DIVISOR: u64 = 2;
const MINIMUM_SYSTEM_APPLICATION_RESERVE_BYTES: u64 = 1_536 * BYTES_PER_MEBIBYTE;
const UNKNOWN_MEMORY_LIMIT_PROCESS_CAPACITY: usize = 1;
const RESERVED_PROCESS_COUNT_FOR_SIDECAR: usize = 1;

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
pub struct PlanOfJvmMemoryAdmission {
    pub maximum_heap_bytes: u64,
    pub native_overhead_bytes: u64,
    pub reservation_per_process_bytes: u64,
    pub source_of_heap_configuration: SourceOfJvmHeapConfiguration,
    pub source_of_memory_limit: SourceOfJvmMemoryLimit,
    pub effective_memory_limit_bytes: Option<u64>,
    pub available_memory_at_start_bytes: Option<u64>,
    pub system_application_reserve_bytes: Option<u64>,
    pub usable_memory_budget_bytes: u64,
    pub maximum_process_count: usize,
}

impl PlanOfJvmMemoryAdmission {
    pub fn maximum_heap_mebibytes(&self) -> u64 {
        self.maximum_heap_bytes / BYTES_PER_MEBIBYTE
    }

    pub fn maximum_heap_argument(&self) -> String {
        format!("-Xmx{}m", self.maximum_heap_mebibytes())
    }

    pub fn describe_capacity(&self, active_process_count: usize) -> String {
        format!(
            "JVM memory admission allows {} process(es); {} of {} reservation(s) are active. Each process reserves {} bytes ({} bytes heap + {} bytes native/JVM overhead) against a {}-byte usable budget.",
            self.maximum_process_count,
            active_process_count,
            self.maximum_process_count,
            self.reservation_per_process_bytes,
            self.maximum_heap_bytes,
            self.native_overhead_bytes,
            self.usable_memory_budget_bytes,
        )
    }
}

#[derive(Clone)]
pub struct AdmissionOfJvmProcesses {
    inner: Arc<InnerOfJvmProcessAdmission>,
}

struct InnerOfJvmProcessAdmission {
    plan: PlanOfJvmMemoryAdmission,
    active_process_count: AtomicUsize,
}

/// A cloneable reservation that is released when the final process-state clone drops.
#[derive(Clone)]
pub struct ReservationOfJvmProcess {
    _inner: Arc<InnerOfJvmProcessReservation>,
}

struct InnerOfJvmProcessReservation {
    admission: AdmissionOfJvmProcesses,
}

impl Drop for InnerOfJvmProcessReservation {
    fn drop(&mut self) {
        let previous_count = self
            .admission
            .inner
            .active_process_count
            .fetch_sub(1, Ordering::AcqRel);
        if previous_count == 0 {
            // This is an internal invariant violation. Restore the counter rather than
            // allowing it to wrap and accidentally admit unbounded future processes.
            self.admission
                .inner
                .active_process_count
                .store(0, Ordering::Release);
            tracing::error!("A JVM process memory reservation was released more than once");
        }
    }
}

impl AdmissionOfJvmProcesses {
    /// Detects a memory limit once at application startup and creates the immutable
    /// global reservation budget shared by the sidecar and all simulation workers.
    pub fn detect(capabilities: &CapabilitiesOfMachine) -> Self {
        let (maximum_heap_mebibytes, source_of_heap_configuration) =
            resolve_maximum_heap_configuration(env::var(ENV_OF_JVM_MAX_HEAP_MEBIBYTES).ok());
        let maximum_heap_bytes = maximum_heap_mebibytes.saturating_mul(BYTES_PER_MEBIBYTE);
        let native_overhead_bytes =
            (maximum_heap_bytes / NATIVE_OVERHEAD_DIVISOR).max(MINIMUM_NATIVE_OVERHEAD_BYTES);
        let reservation_per_process_bytes =
            maximum_heap_bytes.saturating_add(native_overhead_bytes);

        let detected_memory = detect_available_memory(capabilities);
        let (
            source_of_memory_limit,
            effective_memory_limit_bytes,
            available_memory_at_start_bytes,
            system_application_reserve_bytes,
            usable_memory_budget_bytes,
            maximum_process_count,
        ) = match detected_memory {
            Some((source, memory_limit_bytes, available_memory_bytes)) => {
                let reserve_bytes = reserve_for_system_and_application(memory_limit_bytes);
                let usable_bytes = available_memory_bytes.saturating_sub(reserve_bytes);
                let process_count =
                    process_count_admitted_by_budget(usable_bytes, reservation_per_process_bytes);
                (
                    source,
                    Some(memory_limit_bytes),
                    Some(available_memory_bytes),
                    Some(reserve_bytes),
                    usable_bytes,
                    process_count,
                )
            }
            None => {
                // Never infer that all physical RAM is available when the effective
                // limit cannot be measured. Permit at most one JVM process instead.
                (
                    SourceOfJvmMemoryLimit::ConservativeFallback,
                    None,
                    None,
                    None,
                    reservation_per_process_bytes,
                    UNKNOWN_MEMORY_LIMIT_PROCESS_CAPACITY,
                )
            }
        };

        let plan = PlanOfJvmMemoryAdmission {
            maximum_heap_bytes,
            native_overhead_bytes,
            reservation_per_process_bytes,
            source_of_heap_configuration,
            source_of_memory_limit,
            effective_memory_limit_bytes,
            available_memory_at_start_bytes,
            system_application_reserve_bytes,
            usable_memory_budget_bytes,
            maximum_process_count,
        };

        tracing::info!(
            maximum_heap_mebibytes,
            heap_configuration_source = source_of_heap_configuration.as_str(),
            memory_limit_source = source_of_memory_limit.as_str(),
            effective_memory_limit_bytes = ?effective_memory_limit_bytes,
            available_memory_at_start_bytes = ?available_memory_at_start_bytes,
            system_application_reserve_bytes = ?system_application_reserve_bytes,
            usable_memory_budget_bytes,
            native_overhead_reservation_bytes = native_overhead_bytes,
            reservation_per_jvm_process_bytes = reservation_per_process_bytes,
            maximum_jvm_process_count = maximum_process_count,
            "Configured the global JVM memory admission budget"
        );

        if source_of_memory_limit == SourceOfJvmMemoryLimit::ConservativeFallback {
            tracing::warn!(
                maximum_jvm_process_count = maximum_process_count,
                "Could not determine a reliable host or cgroup memory limit; using the conservative JVM process cap"
            );
        } else if maximum_process_count == 0 {
            tracing::warn!(
                usable_memory_budget_bytes,
                reservation_per_jvm_process_bytes = reservation_per_process_bytes,
                "The detected memory headroom cannot admit a Ludii JVM process"
            );
        }

        Self {
            inner: Arc::new(InnerOfJvmProcessAdmission {
                plan,
                active_process_count: AtomicUsize::new(0),
            }),
        }
    }

    pub fn plan(&self) -> &PlanOfJvmMemoryAdmission {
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

    /// Maximum simulation workers after keeping one process slot available for the
    /// lazily started inspection/compilation sidecar.
    pub fn maximum_simulation_worker_process_count(&self) -> usize {
        self.maximum_process_count()
            .saturating_sub(RESERVED_PROCESS_COUNT_FOR_SIDECAR)
    }

    pub fn maximum_process_count(&self) -> usize {
        self.inner.plan.maximum_process_count
    }

    pub fn active_process_count(&self) -> usize {
        self.inner.active_process_count.load(Ordering::Acquire)
    }

    /// Reserves the estimated aggregate memory cost before Java is spawned. The
    /// compare/exchange is the single Rust-owned admission point for all JVM shards.
    pub fn try_reserve(
        &self,
        process_kind: &'static str,
    ) -> Result<ReservationOfJvmProcess, String> {
        let mut active_process_count = self.active_process_count();
        loop {
            if active_process_count >= self.maximum_process_count() {
                let message = self.rejection_message(active_process_count);
                tracing::warn!(
                    process_kind,
                    active_process_count,
                    maximum_process_count = self.maximum_process_count(),
                    reservation_per_jvm_process_bytes =
                        self.inner.plan.reservation_per_process_bytes,
                    usable_memory_budget_bytes = self.inner.plan.usable_memory_budget_bytes,
                    "Rejected JVM process startup because the global memory budget is exhausted"
                );
                return Err(message);
            }

            match self.inner.active_process_count.compare_exchange_weak(
                active_process_count,
                active_process_count + 1,
                Ordering::AcqRel,
                Ordering::Acquire,
            ) {
                Ok(_) => break,
                Err(observed_process_count) => active_process_count = observed_process_count,
            }
        }

        let active_process_count = self.active_process_count();
        tracing::info!(
            process_kind,
            active_process_count,
            maximum_process_count = self.maximum_process_count(),
            maximum_heap_bytes = self.inner.plan.maximum_heap_bytes,
            reservation_per_jvm_process_bytes = self.inner.plan.reservation_per_process_bytes,
            "Admitted JVM process startup"
        );

        Ok(ReservationOfJvmProcess {
            _inner: Arc::new(InnerOfJvmProcessReservation {
                admission: self.clone(),
            }),
        })
    }

    pub fn rejection_message(&self, active_process_count: usize) -> String {
        format!(
            "The Ludii JVM could not be started because the global memory budget is exhausted. {}",
            self.inner.plan.describe_capacity(active_process_count)
        )
    }

    pub fn message_when_no_simulation_worker_is_admissible(&self) -> String {
        format!(
            "The current memory budget leaves no simulation-worker process slot after reserving one JVM for the shared inspection/compilation sidecar. {} Reduce VOLVELLE_JVM_MAX_HEAP_MIB or free system memory, then restart Volvelle.",
            self.inner
                .plan
                .describe_capacity(self.active_process_count())
        )
    }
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

fn reserve_for_system_and_application(memory_limit_bytes: u64) -> u64 {
    let proportional_reserve = memory_limit_bytes / 20;
    MINIMUM_SYSTEM_APPLICATION_RESERVE_BYTES.max(proportional_reserve)
}

fn process_count_admitted_by_budget(
    usable_memory_budget_bytes: u64,
    reservation_per_process_bytes: u64,
) -> usize {
    usize::try_from(usable_memory_budget_bytes / reservation_per_process_bytes.max(1))
        .unwrap_or(usize::MAX)
}

fn detect_available_memory(
    capabilities: &CapabilitiesOfMachine,
) -> Option<(SourceOfJvmMemoryLimit, u64, u64)> {
    #[cfg(target_os = "linux")]
    if let Some(snapshot) = detect_cgroup_memory_snapshot() {
        let physical_memory_limit = capabilities.total_memory_bytes;
        let effective_limit_bytes = if physical_memory_limit > 0 {
            snapshot.limit_bytes.min(physical_memory_limit)
        } else {
            snapshot.limit_bytes
        };
        let available_bytes = if capabilities.total_memory_bytes > 0 {
            snapshot
                .available_bytes
                .min(capabilities.available_memory_bytes)
        } else {
            snapshot.available_bytes
        };
        return Some((snapshot.source, effective_limit_bytes, available_bytes));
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

#[cfg(target_os = "linux")]
fn detect_cgroup_memory_snapshot() -> Option<SnapshotOfCgroupMemory> {
    let contents_of_cgroup = fs::read_to_string("/proc/self/cgroup").ok()?;

    if let Some(group_path) = path_of_cgroup_v2(&contents_of_cgroup)
        && let Some(snapshot) = read_cgroup_memory_snapshot_for_hierarchy(
            Path::new("/sys/fs/cgroup"),
            group_path,
            "memory.max",
            "memory.current",
            SourceOfJvmMemoryLimit::CgroupV2,
        )
    {
        return Some(snapshot);
    }

    let group_path = path_of_cgroup_v1_memory(&contents_of_cgroup)?;
    read_cgroup_memory_snapshot_for_hierarchy(
        Path::new("/sys/fs/cgroup/memory"),
        group_path,
        "memory.limit_in_bytes",
        "memory.usage_in_bytes",
        SourceOfJvmMemoryLimit::CgroupV1,
    )
}

#[cfg(target_os = "linux")]
fn read_cgroup_memory_snapshot_for_hierarchy(
    cgroup_mount: &Path,
    group_path: &str,
    name_of_memory_limit_file: &str,
    name_of_current_usage_file: &str,
    source: SourceOfJvmMemoryLimit,
) -> Option<SnapshotOfCgroupMemory> {
    let mut directory = cgroup_mount.join(group_path.trim_start_matches('/'));
    let mut most_restrictive_snapshot: Option<SnapshotOfCgroupMemory> = None;

    loop {
        if let Some(snapshot) = read_cgroup_memory_snapshot(
            &directory,
            name_of_memory_limit_file,
            name_of_current_usage_file,
            source,
        ) {
            most_restrictive_snapshot = Some(match most_restrictive_snapshot {
                Some(previous) => SnapshotOfCgroupMemory {
                    source,
                    limit_bytes: previous.limit_bytes.min(snapshot.limit_bytes),
                    available_bytes: previous.available_bytes.min(snapshot.available_bytes),
                },
                None => snapshot,
            });
        }

        if directory == cgroup_mount || !directory.pop() {
            break;
        }
    }

    most_restrictive_snapshot
}

#[cfg(target_os = "linux")]
fn detect_current_cgroup_memory_snapshot(
    source: SourceOfJvmMemoryLimit,
) -> Option<SnapshotOfCgroupMemory> {
    let contents_of_cgroup = fs::read_to_string("/proc/self/cgroup").ok()?;
    let (cgroup_mount, group_path, name_of_limit_file, name_of_usage_file) = match source {
        SourceOfJvmMemoryLimit::CgroupV2 => (
            Path::new("/sys/fs/cgroup"),
            path_of_cgroup_v2(&contents_of_cgroup)?,
            "memory.max",
            "memory.current",
        ),
        SourceOfJvmMemoryLimit::CgroupV1 => (
            Path::new("/sys/fs/cgroup/memory"),
            path_of_cgroup_v1_memory(&contents_of_cgroup)?,
            "memory.limit_in_bytes",
            "memory.usage_in_bytes",
        ),
        SourceOfJvmMemoryLimit::HostAvailableMemory
        | SourceOfJvmMemoryLimit::ConservativeFallback => return None,
    };

    read_current_cgroup_memory_snapshot_for_hierarchy(
        cgroup_mount,
        group_path,
        name_of_limit_file,
        name_of_usage_file,
        source,
    )
}

#[cfg(target_os = "linux")]
fn read_current_cgroup_memory_snapshot_for_hierarchy(
    cgroup_mount: &Path,
    group_path: &str,
    name_of_limit_file: &str,
    name_of_usage_file: &str,
    source: SourceOfJvmMemoryLimit,
) -> Option<SnapshotOfCgroupMemory> {
    let mut directory = cgroup_mount.join(group_path.trim_start_matches('/'));
    let mut most_restrictive_snapshot: Option<SnapshotOfCgroupMemory> = None;

    loop {
        // An explicitly unlimited ancestor does not impose a memory bound. Any
        // unreadable limit or finite-limit usage sample makes the whole reading
        // unknown rather than allowing a less restrictive partial hierarchy.
        let limit_contents = fs::read_to_string(directory.join(name_of_limit_file)).ok()?;
        if let Some(limit_bytes) = parse_finite_cgroup_limit(&limit_contents) {
            let current_usage_bytes = fs::read_to_string(directory.join(name_of_usage_file))
                .ok()?
                .trim()
                .parse::<u64>()
                .ok()?;
            let snapshot = SnapshotOfCgroupMemory {
                source,
                limit_bytes,
                available_bytes: limit_bytes.saturating_sub(current_usage_bytes),
            };
            most_restrictive_snapshot = Some(match most_restrictive_snapshot {
                Some(previous) => SnapshotOfCgroupMemory {
                    source,
                    limit_bytes: previous.limit_bytes.min(snapshot.limit_bytes),
                    available_bytes: previous.available_bytes.min(snapshot.available_bytes),
                },
                None => snapshot,
            });
        }

        if directory == cgroup_mount || !directory.pop() {
            break;
        }
    }

    most_restrictive_snapshot
}

#[cfg(target_os = "linux")]
fn read_cgroup_memory_snapshot(
    directory: &Path,
    name_of_memory_limit_file: &str,
    name_of_current_usage_file: &str,
    source: SourceOfJvmMemoryLimit,
) -> Option<SnapshotOfCgroupMemory> {
    let limit_contents = fs::read_to_string(directory.join(name_of_memory_limit_file)).ok()?;
    let limit_bytes = parse_finite_cgroup_limit(&limit_contents)?;
    let current_usage_bytes = fs::read_to_string(directory.join(name_of_current_usage_file))
        .ok()
        .and_then(|contents| contents.trim().parse::<u64>().ok())
        .unwrap_or(limit_bytes);

    Some(SnapshotOfCgroupMemory {
        source,
        limit_bytes,
        available_bytes: limit_bytes.saturating_sub(current_usage_bytes),
    })
}

#[cfg(any(target_os = "linux", test))]
fn parse_finite_cgroup_limit(contents: &str) -> Option<u64> {
    let value = contents.trim();
    if value.is_empty() || value == "max" {
        return None;
    }
    let limit_bytes = value.parse::<u64>().ok()?;
    // cgroup v1 represents an unlimited limit with a very large sentinel value.
    (limit_bytes > 0 && limit_bytes < (1_u64 << 60)).then_some(limit_bytes)
}

#[cfg(any(target_os = "linux", test))]
fn path_of_cgroup_v2(contents: &str) -> Option<&str> {
    contents.lines().find_map(|line| {
        let (hierarchy, group_path) = line.split_once("::")?;
        (hierarchy == "0").then_some(group_path)
    })
}

#[cfg(any(target_os = "linux", test))]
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
        maximum_process_count: usize,
    ) -> PlanOfJvmMemoryAdmission {
        PlanOfJvmMemoryAdmission {
            maximum_heap_bytes: 1_536 * BYTES_PER_MEBIBYTE,
            native_overhead_bytes: 768 * BYTES_PER_MEBIBYTE,
            reservation_per_process_bytes: 2_304 * BYTES_PER_MEBIBYTE,
            source_of_heap_configuration: SourceOfJvmHeapConfiguration::Default,
            source_of_memory_limit: SourceOfJvmMemoryLimit::HostAvailableMemory,
            effective_memory_limit_bytes: Some(16 * BYTES_PER_GIBIBYTE),
            available_memory_at_start_bytes: Some(12 * BYTES_PER_GIBIBYTE),
            system_application_reserve_bytes: Some(2 * BYTES_PER_GIBIBYTE),
            usable_memory_budget_bytes,
            maximum_process_count,
        }
    }

    #[test]
    fn runtime_memory_sampling_uses_the_startup_memory_source() {
        let mut host_plan = plan_for_capacity(2_304 * BYTES_PER_MEBIBYTE, 1);
        host_plan.source_of_memory_limit = SourceOfJvmMemoryLimit::HostAvailableMemory;
        let host_admission = AdmissionOfJvmProcesses {
            inner: Arc::new(InnerOfJvmProcessAdmission {
                plan: host_plan,
                active_process_count: AtomicUsize::new(0),
            }),
        };
        assert_eq!(
            host_admission.current_available_memory_bytes(Some(123)),
            Some(123)
        );

        let mut fallback_plan = plan_for_capacity(2_304 * BYTES_PER_MEBIBYTE, 1);
        fallback_plan.source_of_memory_limit = SourceOfJvmMemoryLimit::ConservativeFallback;
        let fallback_admission = AdmissionOfJvmProcesses {
            inner: Arc::new(InnerOfJvmProcessAdmission {
                plan: fallback_plan,
                active_process_count: AtomicUsize::new(0),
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
    fn process_count_is_the_integer_number_of_full_reservations_that_fit() {
        let process_reservation_bytes = 2_304 * BYTES_PER_MEBIBYTE;

        assert_eq!(
            process_count_admitted_by_budget(
                process_reservation_bytes * 2,
                process_reservation_bytes,
            ),
            2
        );
        assert_eq!(
            process_count_admitted_by_budget(
                process_reservation_bytes - 1,
                process_reservation_bytes,
            ),
            0
        );
    }

    #[test]
    fn native_overhead_is_at_least_half_the_heap_or_512_mib() {
        let small_heap = 512 * BYTES_PER_MEBIBYTE;
        let large_heap = 2_048 * BYTES_PER_MEBIBYTE;

        assert_eq!(
            (small_heap / NATIVE_OVERHEAD_DIVISOR).max(MINIMUM_NATIVE_OVERHEAD_BYTES),
            MINIMUM_NATIVE_OVERHEAD_BYTES
        );
        assert_eq!(
            (large_heap / NATIVE_OVERHEAD_DIVISOR).max(MINIMUM_NATIVE_OVERHEAD_BYTES),
            1_024 * BYTES_PER_MEBIBYTE
        );
    }

    #[test]
    fn system_reserve_is_the_greater_of_1536_mib_or_five_percent() {
        assert_eq!(
            reserve_for_system_and_application(16 * BYTES_PER_GIBIBYTE),
            MINIMUM_SYSTEM_APPLICATION_RESERVE_BYTES
        );
        assert_eq!(
            reserve_for_system_and_application(64 * BYTES_PER_GIBIBYTE),
            (64 * BYTES_PER_GIBIBYTE) / 20
        );
    }

    #[test]
    fn cgroup_limit_parsing_rejects_unlimited_and_malformed_values() {
        assert_eq!(
            parse_finite_cgroup_limit("1073741824\n"),
            Some(BYTES_PER_GIBIBYTE)
        );
        assert_eq!(parse_finite_cgroup_limit("max"), None);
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
    fn an_unknown_memory_limit_uses_a_one_process_budget() {
        let fallback = PlanOfJvmMemoryAdmission {
            maximum_heap_bytes: DEFAULT_JVM_MAX_HEAP_MEBIBYTES * BYTES_PER_MEBIBYTE,
            native_overhead_bytes: (DEFAULT_JVM_MAX_HEAP_MEBIBYTES * BYTES_PER_MEBIBYTE
                / NATIVE_OVERHEAD_DIVISOR)
                .max(MINIMUM_NATIVE_OVERHEAD_BYTES),
            reservation_per_process_bytes: DEFAULT_JVM_MAX_HEAP_MEBIBYTES * BYTES_PER_MEBIBYTE
                + (DEFAULT_JVM_MAX_HEAP_MEBIBYTES * BYTES_PER_MEBIBYTE / NATIVE_OVERHEAD_DIVISOR)
                    .max(MINIMUM_NATIVE_OVERHEAD_BYTES),
            source_of_heap_configuration: SourceOfJvmHeapConfiguration::Default,
            source_of_memory_limit: SourceOfJvmMemoryLimit::ConservativeFallback,
            effective_memory_limit_bytes: None,
            available_memory_at_start_bytes: None,
            system_application_reserve_bytes: None,
            usable_memory_budget_bytes: DEFAULT_JVM_MAX_HEAP_MEBIBYTES * BYTES_PER_MEBIBYTE
                + (DEFAULT_JVM_MAX_HEAP_MEBIBYTES * BYTES_PER_MEBIBYTE / NATIVE_OVERHEAD_DIVISOR)
                    .max(MINIMUM_NATIVE_OVERHEAD_BYTES),
            maximum_process_count: UNKNOWN_MEMORY_LIMIT_PROCESS_CAPACITY,
        };

        let admission = AdmissionOfJvmProcesses {
            inner: Arc::new(InnerOfJvmProcessAdmission {
                plan: fallback.clone(),
                active_process_count: AtomicUsize::new(0),
            }),
        };

        assert_eq!(fallback.maximum_process_count, 1);
        assert_eq!(admission.maximum_simulation_worker_process_count(), 0);
        assert_eq!(
            fallback.source_of_memory_limit.as_str(),
            "conservative_fallback"
        );
    }

    #[test]
    fn reservations_never_exceed_the_global_budget_and_are_released_on_drop() {
        let admission = AdmissionOfJvmProcesses {
            inner: Arc::new(InnerOfJvmProcessAdmission {
                plan: plan_for_capacity(2_304 * BYTES_PER_MEBIBYTE, 1),
                active_process_count: AtomicUsize::new(0),
            }),
        };

        let reservation = admission.try_reserve("test_worker").unwrap();
        assert_eq!(admission.active_process_count(), 1);
        assert!(admission.try_reserve("test_sidecar").is_err());
        drop(reservation);
        assert_eq!(admission.active_process_count(), 0);
        assert!(admission.try_reserve("test_sidecar").is_ok());
    }

    #[test]
    fn concurrent_reservations_never_exceed_the_global_process_limit() {
        use std::sync::Barrier;

        let admission = Arc::new(AdmissionOfJvmProcesses {
            inner: Arc::new(InnerOfJvmProcessAdmission {
                plan: plan_for_capacity(2_304 * BYTES_PER_MEBIBYTE, 1),
                active_process_count: AtomicUsize::new(0),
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
                    let reservation = admission.try_reserve("test_worker").ok();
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
        assert_eq!(admission.active_process_count(), 0);
    }

    #[test]
    fn a_zero_process_budget_rejects_every_jvm_startup() {
        let admission = AdmissionOfJvmProcesses {
            inner: Arc::new(InnerOfJvmProcessAdmission {
                plan: plan_for_capacity(0, 0),
                active_process_count: AtomicUsize::new(0),
            }),
        };

        assert_eq!(admission.maximum_simulation_worker_process_count(), 0);
        assert!(admission.try_reserve("test_worker").is_err());
        assert_eq!(admission.active_process_count(), 0);
    }
}
