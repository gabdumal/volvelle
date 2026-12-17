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

#[cfg(all(target_os = "linux", test))]
use std::{fs, path::Path};

use crate::infrastructure::machine_resources::CapabilitiesOfMachine;
#[cfg(target_os = "linux")]
use crate::infrastructure::resource_probe::detect_diagnostics_of_machine_resources;

#[cfg(test)]
use std::sync::atomic::AtomicUsize;

pub const ENV_OF_JVM_MAX_HEAP_MEBIBYTES: &str = "VOLVELLE_JVM_MAX_HEAP_MIB";
pub const DEFAULT_JVM_MAX_HEAP_MEBIBYTES: u64 = 1_536;
const MINIMUM_JVM_MAX_HEAP_MEBIBYTES: u64 = 512;
const MAXIMUM_JVM_MAX_HEAP_MEBIBYTES: u64 = 65_536;
const BYTES_PER_MEBIBYTE: u64 = 1_048_576;
#[cfg(test)]
const BYTES_PER_GIBIBYTE: u64 = 1_073_741_824;
const RESOURCE_ADMISSION_POLICY_JSON: &str = include_str!(concat!(
    env!("CARGO_MANIFEST_DIR"),
    "/../../scripts/backend-validation/resource-policy.json"
));
static RESOURCE_ADMISSION_POLICY: OnceLock<Option<ResourceAdmissionPolicy>> = OnceLock::new();

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct ResourceAdmissionPolicy {
    schema_version: u32,
    capacity_model: CapacityModelPolicy,
    trial_slot_admission: TrialSlotAdmissionPolicy,
    memory_envelope: MemoryEnvelopePolicy,
    memory_calibration: MemoryCalibrationPolicy,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct CapacityModelPolicy {
    optimization_workload: String,
    capacity_operation: String,
    constraints: Vec<String>,
    cpu: CpuCapacityPolicy,
    memory: MemoryCapacityPolicy,
    diagnostics: ResourceDiagnosticsPolicy,
    workload_correctness_ceiling: String,
    operator_preference: String,
    runtime_representation: RuntimeRepresentationPolicy,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct CpuCapacityPolicy {
    current_parallelism_source: String,
    effective_limit_source: String,
    online_logical_count_source: String,
    physical_core_count_source: String,
    process_affinity_source: String,
    cgroup_quota_source: String,
    effective_slot_capacity_rule: String,
    physical_core_role: String,
    oversubscription_policy: String,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct ResourceDiagnosticsPolicy {
    memory_pressure_source: String,
    swap_source: String,
    memory_events_source: String,
    cpu_throttling_source: String,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct MemoryCapacityPolicy {
    effective_limit_source: String,
    available_headroom_source: String,
    shared_runtime_cost: String,
    uncalibrated_marginal_slot_cost: String,
    calibrated_marginal_slot_cost: String,
    marginal_slots_start_at: usize,
    total_capacity_formula: String,
    live_admission_accounting: String,
    capacity_conformance_cases: Vec<MemoryCapacityConformanceCase>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct MemoryCapacityConformanceCase {
    name: String,
    usable_memory_bytes: u64,
    shared_runtime_bytes: u64,
    marginal_additional_slot_bytes: u64,
    expected_capacity: usize,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct RuntimeRepresentationPolicy {
    maximum_slot_capacity: usize,
    representation: String,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct TrialSlotAdmissionPolicy {
    unknown_memory_limit_fallback_capacity: usize,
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

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct MemoryCalibrationPolicy {
    mode: String,
    profiling_mode: String,
    slot_counts: Vec<usize>,
    required_slot_counts: Vec<usize>,
    minimum_repetitions: usize,
    percentile: f64,
    percentile_method: String,
    comparison_aggregation: String,
    safety_factor: f64,
    required_workload_kinds: Vec<String>,
    agent_kind_map: std::collections::HashMap<String, String>,
    workload_kind_precedence: Vec<String>,
    evidence: MemoryCalibrationEvidence,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct MemoryCalibrationEvidence {
    review_status: String,
    campaign_id: String,
    source_resource_policy_sha256: String,
    campaign_configuration_fingerprint: String,
    campaign_validation: CampaignValidationEvidence,
    profiling_mode: String,
    runtime_process_count: usize,
    workload_class_estimates: Vec<WorkloadClassMemoryEvidence>,
    percentile: f64,
    percentile_method: String,
    safety_factor: f64,
    recommended_per_additional_slot_budget_bytes: u64,
    #[serde(rename = "recommendedPerAdditionalSlotBudgetMiB")]
    recommended_per_additional_slot_budget_mib: u64,
    runtime_identity: MemoryCalibrationRuntimeIdentity,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct CampaignValidationEvidence {
    expected_point_count: usize,
    completed_point_count: usize,
    validated_point_count: usize,
    validation_error_count: usize,
    missing_artifact_count: usize,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct WorkloadClassMemoryEvidence {
    workload_kind: String,
    worst_workload_id: String,
    marginal_p95_bytes_per_additional_slot: u64,
    independent_repetition_sample_count: usize,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct MemoryCalibrationRuntimeIdentity {
    java_version: String,
    ludii_version: String,
    ludii_jar_sha256: String,
    service_artifact_sha256: String,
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
pub struct WorkloadMemoryCapacityEstimate {
    pub workload_kind: String,
    pub worst_workload_id: String,
    pub marginal_slot_memory_budget_bytes: u64,
    /// Evidence-derived capacity only; it is not an admission limit until reviewed and opted in.
    pub candidate_maximum_trial_slot_capacity: usize,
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
    pub workload_memory_capacity_estimates: Vec<WorkloadMemoryCapacityEstimate>,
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
        let Some(policy) = resource_admission_policy() else {
            tracing::error!(
                "The shared resource-admission policy is unavailable; refusing runtime admission"
            );
            let plan = PlanOfLudiiRuntimeMemory {
                maximum_heap_bytes,
                native_overhead_bytes: 0,
                estimated_jvm_memory_bytes: maximum_heap_bytes,
                per_trial_slot_memory_budget_bytes: maximum_heap_bytes,
                source_of_trial_slot_memory_budget:
                    SourceOfTrialSlotMemoryBudget::ResourcePolicyUnavailable,
                source_of_heap_configuration,
                source_of_memory_limit: SourceOfJvmMemoryLimit::ConservativeFallback,
                effective_memory_limit_bytes: None,
                available_memory_at_start_bytes: None,
                system_application_reserve_bytes: None,
                usable_memory_budget_bytes: 0,
                maximum_trial_slot_capacity_by_memory: 0,
                workload_memory_capacity_estimates: Vec::new(),
            };
            return Self {
                inner: Arc::new(InnerOfLudiiRuntimeAdmission {
                    plan,
                    is_runtime_reserved: AtomicBool::new(false),
                }),
            };
        };

        let memory_envelope = &policy.memory_envelope;
        let native_overhead_bytes = native_overhead_for_heap(maximum_heap_bytes, memory_envelope);
        let estimated_jvm_memory_bytes = maximum_heap_bytes.saturating_add(native_overhead_bytes);
        let calibrated_budget_value = env::var(
            &policy
                .trial_slot_admission
                .calibrated_memory_budget_environment_variable,
        )
        .ok();
        let (per_trial_slot_memory_budget_bytes, source_of_trial_slot_memory_budget) =
            resolve_trial_slot_memory_budget(
                estimated_jvm_memory_bytes,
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
                .min(
                    policy
                        .capacity_model
                        .runtime_representation
                        .maximum_slot_capacity,
                );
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
                // Without a trustworthy host/cgroup sample, use the policy's explicit
                // conservative fallback rather than inferring additional capacity.
                (
                    SourceOfJvmMemoryLimit::ConservativeFallback,
                    None,
                    None,
                    None,
                    estimated_jvm_memory_bytes,
                    policy
                        .trial_slot_admission
                        .unknown_memory_limit_fallback_capacity,
                )
            }
        };

        let workload_memory_capacity_estimates = workload_memory_capacity_estimates(
            &policy.memory_calibration,
            usable_memory_budget_bytes,
            estimated_jvm_memory_bytes,
            policy
                .capacity_model
                .runtime_representation
                .maximum_slot_capacity,
        );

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
            workload_memory_capacity_estimates,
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

        for estimate in &plan.workload_memory_capacity_estimates {
            tracing::info!(
                workload_kind = %estimate.workload_kind,
                worst_workload_id = %estimate.worst_workload_id,
                marginal_slot_memory_budget_bytes = estimate.marginal_slot_memory_budget_bytes,
                candidate_maximum_trial_slot_capacity = estimate.candidate_maximum_trial_slot_capacity,
                evidence_review_status = %policy.memory_calibration.evidence.review_status,
                "Calculated diagnostic workload-class memory capacity from calibration evidence"
            );
        }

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
            let policy =
                serde_json::from_str::<ResourceAdmissionPolicy>(RESOURCE_ADMISSION_POLICY_JSON)
                    .map_err(|error| {
                        tracing::error!(%error, "The shared resource-admission policy is invalid");
                    })
                    .ok()?;
            if !is_valid_resource_admission_policy(&policy) {
                tracing::error!(
                    "The shared resource-admission policy has invalid capacity or evidence settings"
                );
                return None;
            }
            Some(policy)
        })
        .as_ref()
}

fn is_valid_resource_admission_policy(policy: &ResourceAdmissionPolicy) -> bool {
    let capacity_model = &policy.capacity_model;
    let cpu = &capacity_model.cpu;
    let memory = &capacity_model.memory;
    let runtime_representation = &capacity_model.runtime_representation;
    let admission = &policy.trial_slot_admission;
    let envelope = &policy.memory_envelope;
    let calibration = &policy.memory_calibration;
    let evidence = &calibration.evidence;
    let validation = &evidence.campaign_validation;
    let runtime_identity = &evidence.runtime_identity;

    let expected_constraints = [
        "cpu-capacity",
        "memory-capacity",
        "operator-preference-ceiling",
        "runtime-representation-limit",
    ];
    let expected_workload_kinds = ["random-only", "uct-containing"];
    let has_complete_workload_class_evidence = evidence.workload_class_estimates.len()
        == expected_workload_kinds.len()
        && expected_workload_kinds.iter().all(|kind| {
            evidence.workload_class_estimates.iter().any(|estimate| {
                estimate.workload_kind == *kind
                    && !estimate.worst_workload_id.trim().is_empty()
                    && estimate.marginal_p95_bytes_per_additional_slot > 0
                    && estimate.independent_repetition_sample_count
                        == calibration.minimum_repetitions
            })
        });
    let has_valid_capacity_conformance_cases = memory.capacity_conformance_cases.len() >= 4
        && memory
            .capacity_conformance_cases
            .iter()
            .enumerate()
            .all(|(index, case)| {
                !case.name.trim().is_empty()
                    && !memory.capacity_conformance_cases[..index]
                        .iter()
                        .any(|previous| previous.name == case.name)
                    && trial_slot_capacity_admitted_by_budget(
                        case.usable_memory_bytes,
                        case.shared_runtime_bytes,
                        case.marginal_additional_slot_bytes,
                    ) == case.expected_capacity
            });
    let maximum_class_marginal = evidence
        .workload_class_estimates
        .iter()
        .map(|estimate| estimate.marginal_p95_bytes_per_additional_slot)
        .max()
        .unwrap_or(0);
    let expected_recommended_bytes =
        ((maximum_class_marginal as f64) * calibration.safety_factor).ceil();
    let expected_recommended_mib = (expected_recommended_bytes / BYTES_PER_MEBIBYTE as f64).ceil();

    policy.schema_version == 1
        && capacity_model.optimization_workload == "uct-uct"
        && capacity_model.capacity_operation
            == "minimum-of-resource-and-operator-policy-constraints"
        && capacity_model
            .constraints
            .iter()
            .map(String::as_str)
            .eq(expected_constraints)
        && cpu.current_parallelism_source
            == "strictest-of-process-parallelism-affinity-online-logical-count-and-finite-cgroup-quota"
        && cpu.effective_slot_capacity_rule
            == "floor-finite-quota-to-whole-slots;positive-subcore-quota-admits-one-throttled-slot"
        && cpu.effective_limit_source
            == "minimum-of-process-affinity-online-logical-cpus-and-finite-cgroup-quota"
        && cpu.online_logical_count_source
            == "linux-sysfs-online;sysinfo-online-cpu-topology-fallback"
        && cpu.physical_core_count_source
            == "sysinfo-topology-rust;proc-cpuinfo-socket-core-pairs-python;unknown-when-not-exposed"
        && cpu.process_affinity_source
            == "linux-proc-self-status-cpus_allowed_list;python-sched_getaffinity"
        && cpu.cgroup_quota_source
            == "strictest-finite-v1-v2-cpu-quota-across-process-cgroup-ancestors"
        && cpu.physical_core_role
            == "record-when-detectable; do-not-substitute-for-logical-parallelism"
        && cpu.oversubscription_policy == "requires-sustained-benchmark-evidence"
        && capacity_model.diagnostics.memory_pressure_source
            == "host-and-cgroup-psi-memory-some-avg10"
        && capacity_model.diagnostics.swap_source == "host-proc-meminfo-swap-total-and-swap-free"
        && capacity_model.diagnostics.memory_events_source
            == "cgroup-memory-events-high-max-oom-oom_kill;v1-failcnt-and-oom-control"
        && capacity_model.diagnostics.cpu_throttling_source
            == "cgroup-cpu-stat-nr_throttled-and-throttled_usec;v1-throttled_time-normalized-to-microseconds"
        && memory.effective_limit_source == "minimum-of-host-visible-total-and-finite-cgroup-limit"
        && memory.available_headroom_source
            == "minimum-of-host-available-and-finite-cgroup-headroom"
        && memory.shared_runtime_cost == "configured-maximum-heap-plus-native-jvm-overhead"
        && memory.uncalibrated_marginal_slot_cost == "shared-runtime-cost"
        && memory.calibrated_marginal_slot_cost == "operator-reviewed-workload-class-calibration"
        && memory.marginal_slots_start_at == 2
        && memory.total_capacity_formula
            == "1+floor((usable-memory-shared-runtime-cost)/marginal-additional-slot-cost)"
        && memory.live_admission_accounting
            == concat!(
                "live-free-headroom-already-includes-shared-runtime; ",
                "subtract-reserve-and-marginal-cost-for-new-slots-only"
            )
        && has_valid_capacity_conformance_cases
        && capacity_model.workload_correctness_ceiling
            == "benchmark-catalogue-only-not-applied-to-application-runtime-admission"
        && capacity_model.operator_preference == "saved-global-trial-slot-preference-is-a-ceiling"
        && runtime_representation.maximum_slot_capacity == i32::MAX as usize
        && runtime_representation.representation == "signed-32-bit"
        && admission.unknown_memory_limit_fallback_capacity > 0
        && admission.unknown_memory_limit_fallback_capacity
            <= runtime_representation.maximum_slot_capacity
        && is_valid_environment_variable_name(
            &admission.calibrated_memory_budget_environment_variable,
        )
        && envelope.native_overhead_divisor > 0
        && envelope.minimum_native_overhead_mib > 0
        && envelope
            .minimum_native_overhead_mib
            .checked_mul(BYTES_PER_MEBIBYTE)
            .is_some()
        && envelope.system_application_reserve_divisor > 0
        && envelope.minimum_system_application_reserve_mib > 0
        && envelope
            .minimum_system_application_reserve_mib
            .checked_mul(BYTES_PER_MEBIBYTE)
            .is_some()
        && calibration.mode == "fixed-work"
        && calibration.profiling_mode == "unprofiled"
        && calibration.slot_counts.len() >= 2
        && calibration.slot_counts.first() == Some(&1)
        && calibration
            .slot_counts
            .windows(2)
            .all(|pair| pair[0] < pair[1])
        && calibration.required_slot_counts == calibration.slot_counts
        && calibration.minimum_repetitions >= 2
        && calibration.percentile.is_finite()
        && calibration.percentile > 0.0
        && calibration.percentile <= 1.0
        && calibration.percentile_method == "nearest-rank"
        && calibration.comparison_aggregation == "maximum-per-repetition"
        && calibration.safety_factor.is_finite()
        && calibration.safety_factor >= 1.0
        && calibration
            .required_workload_kinds
            .iter()
            .map(String::as_str)
            .eq(expected_workload_kinds)
        && calibration.agent_kind_map.len() == 2
        && calibration.agent_kind_map.get("Random").map(String::as_str) == Some("random-only")
        && calibration.agent_kind_map.get("UCT").map(String::as_str) == Some("uct-containing")
        && calibration
            .workload_kind_precedence
            .iter()
            .map(String::as_str)
            .eq(["uct-containing", "random-only"])
        && evidence.review_status == "ready_for_operator_review_not_automatically_approved"
        && !evidence.campaign_id.trim().is_empty()
        && is_sha256(&evidence.source_resource_policy_sha256)
        && is_sha256(&evidence.campaign_configuration_fingerprint)
        && validation.expected_point_count > 0
        && validation.completed_point_count == validation.expected_point_count
        && validation.validated_point_count == validation.expected_point_count
        && validation.validation_error_count == 0
        && validation.missing_artifact_count == 0
        && evidence.profiling_mode == "unprofiled"
        && evidence.runtime_process_count == 1
        && has_complete_workload_class_evidence
        && evidence.percentile == calibration.percentile
        && evidence.percentile_method == calibration.percentile_method
        && evidence.safety_factor == calibration.safety_factor
        && maximum_class_marginal > 0
        && expected_recommended_bytes.is_finite()
        && expected_recommended_bytes <= u64::MAX as f64
        && evidence.recommended_per_additional_slot_budget_bytes
            == expected_recommended_bytes as u64
        && evidence.recommended_per_additional_slot_budget_mib == expected_recommended_mib as u64
        && !runtime_identity.java_version.trim().is_empty()
        && runtime_identity.ludii_version == "1.3.14"
        && is_sha256(&runtime_identity.ludii_jar_sha256)
        && is_sha256(&runtime_identity.service_artifact_sha256)
}

fn is_sha256(value: &str) -> bool {
    value.len() == 64
        && value
            .bytes()
            .all(|character| character.is_ascii_digit() || (b'a'..=b'f').contains(&character))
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
    calibrated_budget_mebibytes: Option<&str>,
) -> (u64, SourceOfTrialSlotMemoryBudget) {
    let calibrated_budget_bytes =
        calibrated_budget_mebibytes.and_then(parse_calibrated_budget_mebibytes);

    match calibrated_budget_bytes {
        Some(budget_bytes) => (
            budget_bytes,
            SourceOfTrialSlotMemoryBudget::CampaignCalibration,
        ),
        None => (
            conservative_runtime_budget_bytes,
            SourceOfTrialSlotMemoryBudget::ConservativeRuntimeEnvelope,
        ),
    }
}

fn workload_memory_capacity_estimates(
    calibration: &MemoryCalibrationPolicy,
    usable_memory_budget_bytes: u64,
    estimated_jvm_memory_bytes: u64,
    maximum_slot_capacity: usize,
) -> Vec<WorkloadMemoryCapacityEstimate> {
    calibration
        .evidence
        .workload_class_estimates
        .iter()
        .filter_map(|estimate| {
            let budget = (estimate.marginal_p95_bytes_per_additional_slot as f64
                * calibration.safety_factor)
                .ceil();
            if !budget.is_finite() || budget <= 0.0 || budget > u64::MAX as f64 {
                return None;
            }
            let marginal_slot_memory_budget_bytes = budget as u64;
            let candidate_maximum_trial_slot_capacity = trial_slot_capacity_admitted_by_budget(
                usable_memory_budget_bytes,
                estimated_jvm_memory_bytes,
                marginal_slot_memory_budget_bytes,
            )
            .min(maximum_slot_capacity);
            Some(WorkloadMemoryCapacityEstimate {
                workload_kind: estimate.workload_kind.clone(),
                worst_workload_id: estimate.worst_workload_id.clone(),
                marginal_slot_memory_budget_bytes,
                candidate_maximum_trial_slot_capacity,
            })
        })
        .collect()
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

fn native_overhead_for_heap(maximum_heap_bytes: u64, policy: &MemoryEnvelopePolicy) -> u64 {
    let minimum_overhead = policy.minimum_native_overhead_mib * BYTES_PER_MEBIBYTE;
    (maximum_heap_bytes / policy.native_overhead_divisor).max(minimum_overhead)
}

fn reserve_for_system_and_application(
    memory_limit_bytes: u64,
    policy: &MemoryEnvelopePolicy,
) -> u64 {
    let minimum_reserve = policy.minimum_system_application_reserve_mib * BYTES_PER_MEBIBYTE;
    let proportional_reserve = memory_limit_bytes / policy.system_application_reserve_divisor;
    minimum_reserve.max(proportional_reserve)
}

fn detect_available_memory(
    capabilities: &CapabilitiesOfMachine,
) -> Option<(SourceOfJvmMemoryLimit, u64, u64)> {
    let diagnostics = &capabilities.resource_diagnostics;
    if let Some(cgroup_limit_bytes) = diagnostics.cgroup_memory_limit_bytes {
        // A finite cgroup limit with an unavailable usage sample is not permission to
        // fall back to host RAM: doing so could admit more Trials than the container allows.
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
            workload_memory_capacity_estimates: Vec::new(),
        }
    }

    #[test]
    fn workload_capacity_estimates_use_distinct_calibrated_memory_budgets() {
        let policy = resource_admission_policy()
            .expect("The embedded resource-admission policy must be valid.");
        let estimates = workload_memory_capacity_estimates(
            &policy.memory_calibration,
            8 * BYTES_PER_GIBIBYTE,
            2 * BYTES_PER_GIBIBYTE,
            policy
                .capacity_model
                .runtime_representation
                .maximum_slot_capacity,
        );
        let random = estimates
            .iter()
            .find(|estimate| estimate.workload_kind == "random-only")
            .expect("the random workload calibration should be present");
        let uct = estimates
            .iter()
            .find(|estimate| estimate.workload_kind == "uct-containing")
            .expect("the UCT workload calibration should be present");

        assert_eq!(random.marginal_slot_memory_budget_bytes, 24_126_610);
        assert_eq!(uct.marginal_slot_memory_budget_bytes, 223_713_280);
        assert!(
            random.candidate_maximum_trial_slot_capacity
                > uct.candidate_maximum_trial_slot_capacity
        );
    }

    #[test]
    fn memory_capacity_is_bounded_by_runtime_representation_after_overflow_safe_calculation() {
        let policy = resource_admission_policy()
            .expect("The embedded resource-admission policy must be valid.");
        let capacity = trial_slot_capacity_admitted_by_budget(u64::MAX, 1, 1).min(
            policy
                .capacity_model
                .runtime_representation
                .maximum_slot_capacity,
        );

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
    fn shared_resource_policy_defines_the_capacity_model_and_calibration_evidence() {
        let resource_policy = resource_admission_policy()
            .expect("The embedded resource-admission policy must be valid.");
        let admission = &resource_policy.trial_slot_admission;
        let capacity_model = &resource_policy.capacity_model;
        let calibration = &resource_policy.memory_calibration;

        assert_eq!(capacity_model.optimization_workload, "uct-uct");
        assert_eq!(
            capacity_model.runtime_representation.maximum_slot_capacity,
            i32::MAX as usize
        );
        assert_eq!(admission.unknown_memory_limit_fallback_capacity, 1);
        assert_eq!(
            admission.calibrated_memory_budget_environment_variable,
            "VOLVELLE_TRIAL_SLOT_MEMORY_MIB"
        );
        assert!(is_valid_resource_admission_policy(resource_policy));
        assert!(capacity_model.memory.capacity_conformance_cases.len() >= 4);
        for case in &capacity_model.memory.capacity_conformance_cases {
            assert_eq!(
                trial_slot_capacity_admitted_by_budget(
                    case.usable_memory_bytes,
                    case.shared_runtime_bytes,
                    case.marginal_additional_slot_bytes,
                ),
                case.expected_capacity,
                "capacity formula diverged for {}",
                case.name,
            );
        }
        assert_eq!(calibration.slot_counts.as_slice(), &[1, 2, 4]);
        assert_eq!(calibration.minimum_repetitions, 5);
        assert_eq!(
            calibration
                .evidence
                .recommended_per_additional_slot_budget_bytes,
            223_713_280
        );
        assert_eq!(
            calibration
                .evidence
                .recommended_per_additional_slot_budget_mib,
            214
        );
        assert_eq!(
            calibration.evidence.review_status,
            "ready_for_operator_review_not_automatically_approved"
        );
    }

    #[test]
    fn memory_slot_budget_uses_the_shared_calibration_override_when_valid() {
        let conservative_budget = 2_304 * BYTES_PER_MEBIBYTE;
        let policy = resource_admission_policy()
            .expect("The embedded resource-admission policy must be valid.");
        let envelope = &policy.memory_envelope;

        assert_eq!(envelope.native_overhead_divisor, 2);
        assert_eq!(envelope.minimum_native_overhead_mib, 512);
        assert_eq!(envelope.system_application_reserve_divisor, 20);
        assert_eq!(envelope.minimum_system_application_reserve_mib, 1_536);
        assert_eq!(
            native_overhead_for_heap(1_536 * BYTES_PER_MEBIBYTE, envelope),
            768 * BYTES_PER_MEBIBYTE,
        );
        assert_eq!(
            reserve_for_system_and_application(16 * BYTES_PER_GIBIBYTE, envelope),
            1_536 * BYTES_PER_MEBIBYTE,
        );
        assert_eq!(
            resolve_trial_slot_memory_budget(conservative_budget, None),
            (
                conservative_budget,
                SourceOfTrialSlotMemoryBudget::ConservativeRuntimeEnvelope,
            )
        );
        assert_eq!(
            resolve_trial_slot_memory_budget(conservative_budget, Some("128")),
            (
                128 * BYTES_PER_MEBIBYTE,
                SourceOfTrialSlotMemoryBudget::CampaignCalibration,
            )
        );
        assert_eq!(
            resolve_trial_slot_memory_budget(conservative_budget, Some("0")),
            (
                conservative_budget,
                SourceOfTrialSlotMemoryBudget::ConservativeRuntimeEnvelope,
            )
        );
        for invalid_value in ["", " 128", "128 ", "+128", "128MiB", "-128"] {
            assert_eq!(
                resolve_trial_slot_memory_budget(conservative_budget, Some(invalid_value)),
                (
                    conservative_budget,
                    SourceOfTrialSlotMemoryBudget::ConservativeRuntimeEnvelope,
                ),
                "invalid calibration value {invalid_value:?} must not enable calibrated budgeting",
            );
        }
        assert_eq!(
            resolve_trial_slot_memory_budget(conservative_budget, Some("18446744073709551615"),),
            (
                conservative_budget,
                SourceOfTrialSlotMemoryBudget::ConservativeRuntimeEnvelope,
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
    }

    #[test]
    fn resource_policy_rejects_unreviewed_or_mismatched_calibration_evidence() {
        let mut policy: serde_json::Value = serde_json::from_str(RESOURCE_ADMISSION_POLICY_JSON)
            .expect("the canonical policy should be JSON");
        policy["memoryCalibration"]["evidence"]["reviewStatus"] =
            serde_json::Value::String("approved".to_owned());
        let decoded: ResourceAdmissionPolicy =
            serde_json::from_value(policy).expect("the policy shape remains valid");
        assert!(!is_valid_resource_admission_policy(&decoded));

        let mut policy: serde_json::Value = serde_json::from_str(RESOURCE_ADMISSION_POLICY_JSON)
            .expect("the canonical policy should be JSON");
        policy["capacityModel"]["constraints"] = serde_json::json!(["memory-capacity"]);
        let decoded: ResourceAdmissionPolicy =
            serde_json::from_value(policy).expect("the policy shape remains valid");
        assert!(!is_valid_resource_admission_policy(&decoded));

        let mut policy: serde_json::Value = serde_json::from_str(RESOURCE_ADMISSION_POLICY_JSON)
            .expect("the canonical policy should be JSON");
        policy["capacityModel"]["memory"]["capacityConformanceCases"][2]["expectedCapacity"] =
            serde_json::json!(99);
        let decoded: ResourceAdmissionPolicy =
            serde_json::from_value(policy).expect("the policy shape remains valid");
        assert!(!is_valid_resource_admission_policy(&decoded));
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
    fn native_overhead_uses_the_shared_policy_divisor_and_minimum() {
        let policy = resource_admission_policy()
            .expect("The embedded resource-admission policy must be valid.");
        let envelope = &policy.memory_envelope;
        let small_heap = 512 * BYTES_PER_MEBIBYTE;
        let large_heap = 2_048 * BYTES_PER_MEBIBYTE;
        let minimum_overhead = envelope.minimum_native_overhead_mib * BYTES_PER_MEBIBYTE;

        assert_eq!(
            native_overhead_for_heap(small_heap, envelope),
            minimum_overhead
        );
        assert_eq!(
            native_overhead_for_heap(large_heap, envelope),
            large_heap / envelope.native_overhead_divisor
        );
    }

    #[test]
    fn system_reserve_uses_the_shared_policy_divisor_and_minimum() {
        let policy = resource_admission_policy()
            .expect("The embedded resource-admission policy must be valid.");
        let envelope = &policy.memory_envelope;
        let minimum_reserve = envelope.minimum_system_application_reserve_mib * BYTES_PER_MEBIBYTE;

        assert_eq!(
            reserve_for_system_and_application(16 * BYTES_PER_GIBIBYTE, envelope),
            minimum_reserve
        );
        assert_eq!(
            reserve_for_system_and_application(64 * BYTES_PER_GIBIBYTE, envelope),
            (64 * BYTES_PER_GIBIBYTE) / envelope.system_application_reserve_divisor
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
    fn an_unknown_memory_limit_uses_the_policy_fallback_capacity() {
        let policy = resource_admission_policy()
            .expect("The embedded resource-admission policy must be valid.");
        let maximum_heap_bytes = DEFAULT_JVM_MAX_HEAP_MEBIBYTES * BYTES_PER_MEBIBYTE;
        let native_overhead_bytes =
            native_overhead_for_heap(maximum_heap_bytes, &policy.memory_envelope);
        let estimated_runtime_bytes = maximum_heap_bytes + native_overhead_bytes;
        let fallback = PlanOfLudiiRuntimeMemory {
            maximum_heap_bytes,
            native_overhead_bytes,
            estimated_jvm_memory_bytes: estimated_runtime_bytes,
            per_trial_slot_memory_budget_bytes: estimated_runtime_bytes,
            source_of_trial_slot_memory_budget:
                SourceOfTrialSlotMemoryBudget::ConservativeRuntimeEnvelope,
            source_of_heap_configuration: SourceOfJvmHeapConfiguration::Default,
            source_of_memory_limit: SourceOfJvmMemoryLimit::ConservativeFallback,
            effective_memory_limit_bytes: None,
            available_memory_at_start_bytes: None,
            system_application_reserve_bytes: None,
            usable_memory_budget_bytes: estimated_runtime_bytes,
            maximum_trial_slot_capacity_by_memory: policy
                .trial_slot_admission
                .unknown_memory_limit_fallback_capacity,
            workload_memory_capacity_estimates: Vec::new(),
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
