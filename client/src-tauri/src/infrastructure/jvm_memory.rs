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
        Arc, OnceLock,
        atomic::{AtomicBool, Ordering},
    },
};

use serde::Deserialize;

#[cfg(target_os = "linux")]
use std::{fs, path::Path};

use crate::infrastructure::machine_resources::CapabilitiesOfMachine;

#[cfg(test)]
use std::sync::atomic::AtomicUsize;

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
const UNKNOWN_MEMORY_LIMIT_TRIAL_SLOT_CAPACITY: usize = 1;
const RESOURCE_ADMISSION_POLICY_JSON: &str = include_str!(concat!(
    env!("CARGO_MANIFEST_DIR"),
    "/../../scripts/backend-validation/resource-policy.json"
));
static RESOURCE_ADMISSION_POLICY: OnceLock<Option<ResourceAdmissionPolicy>> = OnceLock::new();

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct ResourceAdmissionPolicy {
    schema_version: u32,
    trial_slot_admission: TrialSlotAdmissionPolicy,
    memory_envelope: MemoryEnvelopePolicy,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct TrialSlotAdmissionPolicy {
    maximum_uncalibrated_slot_capacity: usize,
    maximum_calibrated_slot_capacity: usize,
    calibrated_memory_budget_environment_variable: String,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct MemoryEnvelopePolicy {
    native_overhead_divisor: u64,
    #[serde(rename = "minimumNativeOverheadMiB")]
    minimum_native_overhead_mib: u64,
    system_application_reserve_divisor: u64,
    #[serde(rename = "minimumSystemApplicationReserveMiB")]
    minimum_system_application_reserve_mib: u64,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum SourceOfTrialSlotMemoryBudget {
    ConservativeRuntimeEnvelope,
    CampaignCalibration,
    ResourcePolicyUnavailable,
}

impl SourceOfTrialSlotMemoryBudget {
    pub fn as_str(self) -> &'static str {
        match self {
            Self::ConservativeRuntimeEnvelope => "conservative_runtime_envelope",
            Self::CampaignCalibration => "campaign_calibration",
            Self::ResourcePolicyUnavailable => "resource_policy_unavailable",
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
    /// Marginal memory estimate assigned to each additional Trial slot.
    /// This is the full runtime envelope until an operator opts into a reviewed calibration.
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
                "{} bytes native/JVM overhead). The per-additional-Trial-slot estimate is ",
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
    /// memory budget for one lazy Ludii runtime and its bounded Trial slots.
    pub fn detect(capabilities: &CapabilitiesOfMachine) -> Self {
        let (maximum_heap_mebibytes, source_of_heap_configuration) =
            resolve_maximum_heap_configuration(env::var(ENV_OF_JVM_MAX_HEAP_MEBIBYTES).ok());
        let maximum_heap_bytes = maximum_heap_mebibytes.saturating_mul(BYTES_PER_MEBIBYTE);
        let policy = resource_admission_policy();
        let memory_envelope = policy.as_ref().map(|policy| &policy.memory_envelope);
        let native_overhead_bytes = native_overhead_for_heap(maximum_heap_bytes, memory_envelope);
        let estimated_jvm_memory_bytes = maximum_heap_bytes.saturating_add(native_overhead_bytes);
        let calibrated_budget_value = policy.as_ref().and_then(|policy| {
            let environment_variable = &policy
                .trial_slot_admission
                .calibrated_memory_budget_environment_variable;
            env::var(environment_variable).ok()
        });
        let (
            per_trial_slot_memory_budget_bytes,
            source_of_trial_slot_memory_budget,
            maximum_slot_capacity_by_policy,
        ) = resolve_trial_slot_memory_budget(
            estimated_jvm_memory_bytes,
            policy.as_ref().map(|policy| &policy.trial_slot_admission),
            calibrated_budget_value.as_deref(),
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
                let reserve_bytes =
                    reserve_for_system_and_application(memory_limit_bytes, memory_envelope);
                let usable_bytes = available_memory_bytes.saturating_sub(reserve_bytes);
                let trial_slot_capacity = trial_slot_capacity_admitted_by_budget(
                    usable_bytes,
                    estimated_jvm_memory_bytes,
                    per_trial_slot_memory_budget_bytes,
                )
                .min(maximum_slot_capacity_by_policy);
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
                // Without a trustworthy host/cgroup sample, do not infer additional
                // capacity. Keep the existing conservative one-runtime/one-slot fallback.
                (
                    SourceOfJvmMemoryLimit::ConservativeFallback,
                    None,
                    None,
                    None,
                    estimated_jvm_memory_bytes,
                    UNKNOWN_MEMORY_LIMIT_TRIAL_SLOT_CAPACITY,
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
            maximum_slot_capacity_by_policy,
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

    /// Whether the one runtime and at least one conservative Trial-slot budget fit.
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

fn resource_admission_policy() -> Option<&'static ResourceAdmissionPolicy> {
    RESOURCE_ADMISSION_POLICY
        .get_or_init(|| {
            let policy = serde_json::from_str::<ResourceAdmissionPolicy>(
                RESOURCE_ADMISSION_POLICY_JSON,
            )
            .map_err(|error| {
                tracing::error!(%error, "The shared resource-admission policy is invalid");
            })
            .ok()?;
            let admission = &policy.trial_slot_admission;
            let memory_envelope = &policy.memory_envelope;
            if policy.schema_version != 1
                || admission.maximum_uncalibrated_slot_capacity == 0
                || admission.maximum_calibrated_slot_capacity
                    < admission.maximum_uncalibrated_slot_capacity
                || !is_valid_environment_variable_name(
                    &admission.calibrated_memory_budget_environment_variable,
                )
                || memory_envelope.native_overhead_divisor == 0
                || memory_envelope.minimum_native_overhead_mib == 0
                || memory_envelope
                    .minimum_native_overhead_mib
                    .checked_mul(BYTES_PER_MEBIBYTE)
                    .is_none()
                || memory_envelope.system_application_reserve_divisor == 0
                || memory_envelope.minimum_system_application_reserve_mib == 0
                || memory_envelope
                    .minimum_system_application_reserve_mib
                    .checked_mul(BYTES_PER_MEBIBYTE)
                    .is_none()
            {
                tracing::error!(
                    "The shared resource-admission policy has invalid capacity or environment settings"
                );
                return None;
            }
            Some(policy)
        })
        .as_ref()
}

fn is_valid_environment_variable_name(value: &str) -> bool {
    let mut characters = value.chars();
    matches!(characters.next(), Some('A'..='Z' | '_'))
        && characters.all(|character| matches!(character, 'A'..='Z' | '0'..='9' | '_'))
}

/// Parses the operator-reviewed marginal budget using the same strict decimal contract as
/// the Python campaign preflight. Invalid values must never enable calibrated capacity.
fn parse_calibrated_budget_mebibytes(value: &str) -> Option<u64> {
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
    conservative_runtime_budget_bytes: u64,
    policy: Option<&TrialSlotAdmissionPolicy>,
    calibrated_budget_mebibytes: Option<&str>,
) -> (u64, SourceOfTrialSlotMemoryBudget, usize) {
    let Some(policy) = policy else {
        return (
            conservative_runtime_budget_bytes,
            SourceOfTrialSlotMemoryBudget::ResourcePolicyUnavailable,
            UNKNOWN_MEMORY_LIMIT_TRIAL_SLOT_CAPACITY,
        );
    };

    let calibrated_budget_bytes =
        calibrated_budget_mebibytes.and_then(parse_calibrated_budget_mebibytes);

    match calibrated_budget_bytes {
        Some(budget_bytes) => (
            budget_bytes,
            SourceOfTrialSlotMemoryBudget::CampaignCalibration,
            policy.maximum_calibrated_slot_capacity,
        ),
        None => (
            conservative_runtime_budget_bytes,
            SourceOfTrialSlotMemoryBudget::ConservativeRuntimeEnvelope,
            policy.maximum_uncalibrated_slot_capacity,
        ),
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

fn native_overhead_for_heap(maximum_heap_bytes: u64, policy: Option<&MemoryEnvelopePolicy>) -> u64 {
    let divisor = policy.map_or(NATIVE_OVERHEAD_DIVISOR, |policy| {
        policy.native_overhead_divisor
    });
    let minimum_overhead = policy.map_or(MINIMUM_NATIVE_OVERHEAD_BYTES, |policy| {
        policy.minimum_native_overhead_mib * BYTES_PER_MEBIBYTE
    });
    (maximum_heap_bytes / divisor).max(minimum_overhead)
}

fn reserve_for_system_and_application(
    memory_limit_bytes: u64,
    policy: Option<&MemoryEnvelopePolicy>,
) -> u64 {
    let divisor = policy.map_or(20, |policy| policy.system_application_reserve_divisor);
    let minimum_reserve = policy.map_or(MINIMUM_SYSTEM_APPLICATION_RESERVE_BYTES, |policy| {
        policy.minimum_system_application_reserve_mib * BYTES_PER_MEBIBYTE
    });
    let proportional_reserve = memory_limit_bytes / divisor;
    minimum_reserve.max(proportional_reserve)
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
        maximum_trial_slot_capacity_by_memory: usize,
    ) -> PlanOfLudiiRuntimeMemory {
        PlanOfLudiiRuntimeMemory {
            maximum_heap_bytes: 1_536 * BYTES_PER_MEBIBYTE,
            native_overhead_bytes: 768 * BYTES_PER_MEBIBYTE,
            estimated_jvm_memory_bytes: 2_304 * BYTES_PER_MEBIBYTE,
            per_trial_slot_memory_budget_bytes: 2_304 * BYTES_PER_MEBIBYTE,
            source_of_trial_slot_memory_budget:
                SourceOfTrialSlotMemoryBudget::ConservativeRuntimeEnvelope,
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
    fn memory_slot_admission_uses_shared_uncalibrated_and_calibrated_limits() {
        let resource_policy = resource_admission_policy()
            .expect("The embedded resource-admission policy must be valid.");
        let policy = &resource_policy.trial_slot_admission;
        let conservative_budget = 2_304 * BYTES_PER_MEBIBYTE;

        assert_eq!(policy.maximum_uncalibrated_slot_capacity, 4);
        assert_eq!(policy.maximum_calibrated_slot_capacity, 8);
        let envelope = &resource_policy.memory_envelope;
        assert_eq!(envelope.native_overhead_divisor, NATIVE_OVERHEAD_DIVISOR);
        assert_eq!(envelope.minimum_native_overhead_mib, 512);
        assert_eq!(envelope.system_application_reserve_divisor, 20);
        assert_eq!(envelope.minimum_system_application_reserve_mib, 1_536);
        assert_eq!(
            native_overhead_for_heap(1_536 * BYTES_PER_MEBIBYTE, Some(envelope)),
            768 * BYTES_PER_MEBIBYTE,
        );
        assert_eq!(
            reserve_for_system_and_application(16 * BYTES_PER_GIBIBYTE, Some(envelope)),
            1_536 * BYTES_PER_MEBIBYTE,
        );
        assert_eq!(
            resolve_trial_slot_memory_budget(conservative_budget, Some(policy), None),
            (
                conservative_budget,
                SourceOfTrialSlotMemoryBudget::ConservativeRuntimeEnvelope,
                policy.maximum_uncalibrated_slot_capacity,
            )
        );
        assert_eq!(
            resolve_trial_slot_memory_budget(conservative_budget, Some(policy), Some("128")),
            (
                128 * BYTES_PER_MEBIBYTE,
                SourceOfTrialSlotMemoryBudget::CampaignCalibration,
                policy.maximum_calibrated_slot_capacity,
            )
        );
        assert_eq!(
            resolve_trial_slot_memory_budget(conservative_budget, Some(policy), Some("0")),
            (
                conservative_budget,
                SourceOfTrialSlotMemoryBudget::ConservativeRuntimeEnvelope,
                policy.maximum_uncalibrated_slot_capacity,
            )
        );
        for invalid_value in ["", " 128", "128 ", "+128", "128MiB", "-128"] {
            assert_eq!(
                resolve_trial_slot_memory_budget(
                    conservative_budget,
                    Some(policy),
                    Some(invalid_value),
                ),
                (
                    conservative_budget,
                    SourceOfTrialSlotMemoryBudget::ConservativeRuntimeEnvelope,
                    policy.maximum_uncalibrated_slot_capacity,
                ),
                "invalid calibration value {invalid_value:?} must not unlock calibrated capacity",
            );
        }
        assert_eq!(
            resolve_trial_slot_memory_budget(
                conservative_budget,
                Some(policy),
                Some("18446744073709551615"),
            ),
            (
                conservative_budget,
                SourceOfTrialSlotMemoryBudget::ConservativeRuntimeEnvelope,
                policy.maximum_uncalibrated_slot_capacity,
            )
        );
        assert!(is_valid_environment_variable_name(
            "VOLVELLE_TRIAL_SLOT_MEMORY_MIB"
        ));
        assert!(is_valid_environment_variable_name(
            "_VOLVELLE_TRIAL_SLOT_MEMORY_MIB"
        ));
        assert!(!is_valid_environment_variable_name(
            "volvelle_trial_slot_memory_mib"
        ));
        assert!(!is_valid_environment_variable_name(
            "VOLVELLE-TRIAL-SLOT-MEMORY"
        ));
        assert_eq!(
            resolve_trial_slot_memory_budget(conservative_budget, None, Some("128")),
            (
                conservative_budget,
                SourceOfTrialSlotMemoryBudget::ResourcePolicyUnavailable,
                UNKNOWN_MEMORY_LIMIT_TRIAL_SLOT_CAPACITY,
            )
        );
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
            reserve_for_system_and_application(16 * BYTES_PER_GIBIBYTE, None),
            MINIMUM_SYSTEM_APPLICATION_RESERVE_BYTES
        );
        assert_eq!(
            reserve_for_system_and_application(64 * BYTES_PER_GIBIBYTE, None),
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
    fn an_unknown_memory_limit_uses_a_one_slot_runtime_fallback() {
        let fallback = PlanOfLudiiRuntimeMemory {
            maximum_heap_bytes: DEFAULT_JVM_MAX_HEAP_MEBIBYTES * BYTES_PER_MEBIBYTE,
            native_overhead_bytes: (DEFAULT_JVM_MAX_HEAP_MEBIBYTES * BYTES_PER_MEBIBYTE
                / NATIVE_OVERHEAD_DIVISOR)
                .max(MINIMUM_NATIVE_OVERHEAD_BYTES),
            estimated_jvm_memory_bytes: DEFAULT_JVM_MAX_HEAP_MEBIBYTES * BYTES_PER_MEBIBYTE
                + (DEFAULT_JVM_MAX_HEAP_MEBIBYTES * BYTES_PER_MEBIBYTE / NATIVE_OVERHEAD_DIVISOR)
                    .max(MINIMUM_NATIVE_OVERHEAD_BYTES),
            per_trial_slot_memory_budget_bytes: DEFAULT_JVM_MAX_HEAP_MEBIBYTES * BYTES_PER_MEBIBYTE
                + (DEFAULT_JVM_MAX_HEAP_MEBIBYTES * BYTES_PER_MEBIBYTE / NATIVE_OVERHEAD_DIVISOR)
                    .max(MINIMUM_NATIVE_OVERHEAD_BYTES),
            source_of_trial_slot_memory_budget:
                SourceOfTrialSlotMemoryBudget::ConservativeRuntimeEnvelope,
            source_of_heap_configuration: SourceOfJvmHeapConfiguration::Default,
            source_of_memory_limit: SourceOfJvmMemoryLimit::ConservativeFallback,
            effective_memory_limit_bytes: None,
            available_memory_at_start_bytes: None,
            system_application_reserve_bytes: None,
            usable_memory_budget_bytes: DEFAULT_JVM_MAX_HEAP_MEBIBYTES * BYTES_PER_MEBIBYTE
                + (DEFAULT_JVM_MAX_HEAP_MEBIBYTES * BYTES_PER_MEBIBYTE / NATIVE_OVERHEAD_DIVISOR)
                    .max(MINIMUM_NATIVE_OVERHEAD_BYTES),
            maximum_trial_slot_capacity_by_memory: UNKNOWN_MEMORY_LIMIT_TRIAL_SLOT_CAPACITY,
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
