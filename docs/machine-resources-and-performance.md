# Machine resources and performance settings

**Status:** Phase 5's adaptive Trial-admission policy and its machine-resource diagnostics are implemented in source; focused Rust/frontend validation and the architecture freeze commit remain pending. Phase 0.5 capped-heap and packaged resource certification remain deferred to Phase 6.
**Scope:** Local machine capability detection, the global Trial-slot preference, JVM heap configuration and process-memory admission, JVM shard/slot startup configuration, and the Settings/Usage interfaces.

This document records the implementation that exists in the repository and distinguishes admission estimates from operating-system enforcement. The general system boundaries and simulation scheduling rules remain in the [Architecture guide](architecture.md). Toolchain and acceptance commands are in the [Development guide](development.md). Historical measurements and remaining Phase 0.5 evidence are kept separately in the [backend execution baseline](backend-execution-baseline.md) and [redesign RFC](backend-execution-redesign.md). The comprehensive replacement test and benchmark system is deferred until Phase 6, after the execution architecture is frozen.

## 1. Current behavior

Volvelle exposes one machine-wide setting: the maximum number of concurrently executing Trials. It is a global Trial-slot ceiling, not a JVM process count.

- **All available Trial slots** is the default for an empty or unreadable settings store.
- **Custom limit** stores a positive Trial-slot count no greater than the process-available parallelism reported for the current application session.
- A saved custom limit is clamped to current available parallelism and to the capacity supported by the memory-admitted JVM process budget when the application starts.
- The preference is saved immediately, but the current scheduler/pool is not resized. A restart applies the new capacity.
- JVM process count is calculated separately from Trial-slot capacity. A process can expose one slot by default or two slots when the experimental setting is enabled.
- `VOLVELLE_EXPERIMENTAL_TRIAL_SLOTS` defaults to `1`. Setting it to `2` opts into two coroutine slots per JVM. This remains experimental and production-disabled by default pending Phase 6 certification.
- Two Trials may share a JVM only when both Rust and Kotlin independently accept the request under the same narrow allowlist: the exact reviewed default Tic-Tac-Toe source, no Option–Item selections, and Random agents assigned to players 1 and 2. Every other workload uses an exclusive process lease and remains the only active Trial in its JVM.
- The JVM maximum heap is configured separately through `VOLVELLE_JVM_MAX_HEAP_MIB`; the default is 1,536 MiB. The variable accepts a whole-number MiB value from 512 through 65,536.
- CPU measurements remain informational. Runtime memory headroom additionally gates new Trial admissions: two consecutive samples below the safety threshold reduce the effective slot ceiling by one, severe pressure can close new admission, and three healthy samples above the recovery threshold restore one slot. Running Trials are never preempted.
- CPU utilization, thread-count, and CPU-affinity controls are not exposed. CPU available parallelism is a startup ceiling; the Phase 5 runtime controller adapts to memory pressure, not transient CPU utilization.

Exactly one Simulation can own the global execution lease at a time. Its Trials are claimed and dispatched by Rust up to the global Trial-slot ceiling. Rust's pool separates the number of JVM processes from the number of logical Trial slots: an allowlisted Simulation may use multiple slots in a JVM, while an unverified Simulation requires a separate otherwise-idle JVM for each active Trial. A Simulation uses one immutable configuration, so all its Trials follow the same classification.

## 2. Trial-slot preference and persistence

The Rust preference type is `PreferenceOfSimulationWorkers`, defined in `client/src-tauri/src/infrastructure/machine_settings.rs`. Its serialized modes are retained for storage compatibility:

```json
{"mode":"all_available"}
```

```json
{"mode":"limited","limit":4}
```

The versioned Tauri Store file is `machine-settings.json`. It stores a top-level `version` and `simulationWorkers` key; the preference examples above show the value of `simulationWorkers`.

```json
{
  "version": 1,
  "simulationWorkers": {
    "mode": "limited",
    "limit": 4
  }
}
```

This is machine-local application configuration, not domain data. The existing `simulationWorkers` storage key and `PreferenceOfSimulationWorkers` type name are retained to avoid an unnecessary storage migration; their values now mean the maximum number of concurrent Trial slots, not JVM processes. The preference is persisted through `tauri-plugin-store` outside SQLite and does not add a database table or migration.

Let `S_requested` be the requested Trial-slot ceiling, `P_memory` be the maximum number of JVM processes admitted for simulation workers after reserving one process for the lazy inspection/compilation sidecar, and `N` be the configured slots per JVM process (`1` by default, `2` experimentally). The startup capacities are:

\[
S_{requested} =
\begin{cases}
P_{available}, & \text{for all-available mode} \\
\min(S_{configured}, P_{available}), & \text{for custom mode}
\end{cases}
\]

\[
P_{process} = \min(S_{requested}, P_{memory})
\]

\[
S_{effective} = \min(S_{requested}, P_{process} \times N)
\]

`P_available` is process-available parallelism from `std::thread::available_parallelism()`, with a fallback of one. `S_configured` is the saved positive custom limit. `P_process` is the maximum number of concurrently admitted simulation JVM shards; it deliberately can reach one process per requested Trial so a workload that is not eligible for same-JVM sharing can still run exclusively. `S_effective` is the global Trial-slot ceiling enforced by Rust. Both process and slot capacities can be zero when the detected memory budget cannot admit a simulation JVM; the capacity is not forced to one.

At startup, Tauri opens the Store, detects machine capabilities, creates one shared `AdmissionOfJvmProcesses`, loads the preference and `VOLVELLE_EXPERIMENTAL_TRIAL_SLOTS`, and calculates the process and Trial-slot capacities. The same atomic admission controller is passed to the lazy inspection sidecar and simulation-worker factory. Every JVM start reserves against this shared process counter before Java is spawned. One admitted process slot is kept available for the sidecar, whether or not the sidecar has started yet. An unavailable Store, unsupported settings version, malformed preference, or invalid saved limit falls back to all available Trial slots and does not prevent application startup. Saving a new preference validates it against the startup capability snapshot and updates the Store; it does not resize the running coordinator.

## 3. Machine capabilities and live resource usage

`CapabilitiesOfMachine::detect()` in `client/src-tauri/src/infrastructure/machine_resources.rs` captures a startup snapshot containing:

| Property | Source/use |
| --- | --- |
| CPU model | `sysinfo` processor information; shown in Settings |
| Physical core count | `System::physical_core_count()`; shown in Settings |
| Logical processor count | Number of logical CPUs reported by `sysinfo`; shown in Settings |
| Available parallelism | `std::thread::available_parallelism()`; shown in Settings and used for the requested Trial-slot ceiling |
| Total and available memory | `sysinfo`; shown in Settings |
| Operating-system version | `sysinfo`, with the platform name as fallback; shown in Settings |
| Architecture | Rust's compile-time target architecture; shown in Settings |

The capability snapshot is held in Tauri application state for the session and is not persisted. Available parallelism is an estimate of process-available execution capacity; it is not a physical-core count or a guarantee of CPU throughput. The startup memory snapshot constructs the immutable JVM process-admission maximum. Current host/cgroup memory is sampled separately to downshift or restore the effective Trial-admission ceiling within that maximum; process capacity itself is not resized during the session.

`MonitorOfMachineResources` maintains the `sysinfo::System` sampling state. Tauri primes the CPU counters during setup and then emits `machine-resource-usage` every two seconds. The first sample establishes the CPU baseline and is not sent as a measurement. Subsequent samples contain system-wide CPU utilization and memory measurements. The monitor reuses the startup total-memory value so the Settings and Usage totals remain consistent during the session.

The event payload uses `cpuUsagePercent`, `effectiveTrialSlotCapacity`, and `maximumTrialSlotCapacity` as numbers and represents `usedMemoryBytes`, `totalMemoryBytes`, and `availableMemoryBytes` as decimal strings. Settings command responses use the same decimal-string representation for 64-bit memory quantities. This avoids losing byte precision when values cross the Rust/TypeScript boundary. The frontend validates event payloads with Zod and formats memory using integer arithmetic in GiB (1 GiB = 1,073,741,824 bytes).

The Usage section combines the live resource event with queue status. It displays system CPU, system memory, the effective-versus-maximum admission limit when memory pressure reduces capacity, and active Trial-slot leases versus the configured global Trial-slot capacity. Queue status refreshes every two seconds to keep slot occupancy current. Other Simulation queries are reconciled by committed-change invalidation and focus/reconnect behavior rather than a recurring polling interval.

## 4. Adaptive runtime Trial admission

The startup topology remains fixed for the application session. Its effective Trial capacity is the upper bound supplied by the machine preference, process-available parallelism, configured slots per JVM, and memory-admitted process capacity. Phase 5 adds a runtime memory gate below that ceiling; it does not resize the worker pool or terminate healthy JVMs while a Simulation is running.

The minimum safe headroom threshold is:

```text
minimum available memory = OS/application reserve + one estimated JVM-process reservation
recovery threshold = minimum available memory + max(25% of minimum, 256 MiB)
```

The policy uses current measurements from the same source selected by the startup memory-admission plan. Host-based admission uses current host-available memory. Cgroup v1/v2 admission rereads the selected cgroup hierarchy and uses its current available bytes, bounded by host-available memory when that independent measurement is available. If the selected cgroup measurement fails, the sample is unknown; host RAM is not substituted. When no reliable dynamic source exists, the startup capacity remains unchanged and the existing conservative one-process fallback still applies.

| Observation | Admission action |
| --- | --- |
| Two consecutive samples below the minimum threshold | Reduce the effective Trial ceiling by one |
| Two consecutive pressure samples, with at least one below half the minimum threshold | Set the effective ceiling to zero |
| Three consecutive samples at or above the recovery threshold | Restore one slot, up to the startup maximum |
| Sample in the hysteresis band | Reset both sample streaks; do not change capacity |
| Missing/invalid sample | Preserve current capacity, break both streaks, and do not infer recovery |

The existing two-second machine-resource sampling interval feeds the controller. A capacity reduction only blocks **new** Trial claims. Already-running Trials complete and persist normally. If all active Trials have drained while the effective ceiling is zero, the coordinator waits without holding a Trial/process slot and wakes on a later capacity change or Simulation lifecycle directive. The Simulation retains its place in the FIFO execution lease, so a temporary resource pause does not reorder experiments. The event `machine-resource-usage` reports both `effectiveTrialSlotCapacity` and `maximumTrialSlotCapacity`; the Usage section explains when the effective ceiling is lower. Structured logs record each downshift and recovery.

This conservative controller is a safety/admission mechanism, not proof of a safe heap/RSS envelope or a throughput optimum. Phase 6 must measure aggregate RSS, cgroup behavior, Trial-specific allocation, GC, and useful throughput before any broader same-JVM concurrency default is enabled.

## 5. Implementation map

| Existing path | Responsibility |
| --- | --- |
| `client/src-tauri/src/app/setup.rs` | Opens the local Store, detects capabilities, reads the per-JVM slot setting, resolves process/slot capacities, initializes the coordinator, and publishes resource measurements |
| `client/src-tauri/src/infrastructure/execution_topology.rs` | Parses `VOLVELLE_EXPERIMENTAL_TRIAL_SLOTS` and computes the process and global Trial-slot capacities independently |
| `client/src-tauri/src/features/simulations/adaptive_admission.rs` | Applies memory-pressure downshift and hysteretic slot recovery without preempting active Trials |
| `client/src-tauri/src/infrastructure/machine_settings.rs` | Versioned Trial-slot preference (retaining the historical worker naming), Store loading/saving, validation, fallback, and requested-capacity calculation |
| `client/src-tauri/src/infrastructure/machine_resources.rs` | Process parallelism, startup capability snapshot, resource sampling, adaptive-capacity diagnostics, and event payload serialization |
| `client/src-tauri/src/infrastructure/jvm_memory.rs` | Explicit heap configuration, cgroup/host memory detection, JVM process admission budget, current memory-source sampling, reservations, and diagnostics |
| `client/src-tauri/src/features/machine/commands.rs` | `get_machine_settings` and `update_simulation_worker_preference` Tauri commands |
| `client/src-tauri/src/features/machine/dto.rs` | TypeScript-safe machine-settings projection; existing `activeWorkerCapacity` and `workerCapacityAfterRestart` wire names now carry Trial-slot counts |
| `client/src-tauri/src/features/machine/errors.rs` | Machine-settings command errors |
| `client/src-tauri/src/features/simulations/coordinator.rs` and `coordinator/dispatch.rs` | Global Simulation scheduling, Trial claiming/persistence, workload classification, adaptive admission wake-up, and dispatch over logical slots |
| `client/src-tauri/src/features/simulations/worker_pool.rs` | Owns reusable JVM process shards, per-process slot semaphores, global Trial-slot admission, exclusive leases, retirement, and process-permit lifetime |
| `client/src-tauri/src/integrations/ludii.rs` | Starts and supervises one JSON-RPC peer per JVM process shard |
| `client/src-tauri/src/integrations/ludii_simulation.rs` | Rust-facing Trial RPC contract and blocking execution bridge |
| `client/src/features/machine/data-access/` | Generated-command API calls and runtime schemas for machine settings/resources |
| `client/src/features/simulations/data-access/` | Runtime validation for queue status; historical `countOfLeasedWorkers` and `workerPoolCapacity` wire names carry Trial-slot counts |
| `client/src/routes/settings/-sections/section-of-performance.tsx` | Trial-slot preference controls and read-only capability details |
| `client/src/routes/simulations/-sections/section-of-usage.tsx` | Resource-event subscription and Trial-slot usage indicators |

The Rust command/DTO declarations are authoritative. After changing a machine command or exported type, regenerate the bindings with the exporter described in the [Development guide](development.md#tauri-api-contracts-and-generated-bindings); do not hand-edit `client/src/shared/api/generated/machine/`.

## 6. API and presentation boundaries

The machine feature exposes two Tauri commands:

- `get_machine_settings` returns the startup capability snapshot, saved Trial-slot preference, current global Trial-slot capacity, and capacity that would apply after restart.
- `update_simulation_worker_preference` validates and saves a new preference, then returns the same settings projection. It does not resize the active scheduler or worker pool.

Runtime `CapabilitiesOfMachine` contains platform-sized counts and `u64` byte values and is not a Specta-exported type. `CapabilitiesOfMachineForSettings` is the API-safe projection: counts use `u32`, and memory byte quantities use decimal strings. The frontend aliases the generated serialized contracts and checks its Zod schemas against those types.

The Performance section shows:

- all-available or custom Trial-slot mode;
- a custom Trial-slot limit bounded by the session's available parallelism;
- the current global Trial-slot capacity after the memory-budget clamp;
- the Trial-slot capacity that will apply after restart, also clamped to the memory budget after reserving a process for the sidecar and applying the per-JVM slot setting;
- CPU model, physical/logical processor counts, process-available parallelism, total/available RAM, operating-system version, and architecture as read-only information.

The detailed memory assumptions are emitted through backend diagnostics at application startup and when a JVM process reservation is admitted or rejected. They include the heap value and its source, memory-limit source, effective limit, available memory at startup, system/application reserve, native-overhead estimate, per-process reservation, usable budget, and maximum JVM process count. The settings contract intentionally exposes one global Trial-slot preference, not a partially editable JVM-process or per-process-resource surface.

The Usage section is intentionally separate. It reports live measurements and Trial-slot activity; it is not another settings surface. Both sections avoid implying that Volvelle can enforce CPU or RAM utilization limits.

## 7. Test coverage and remaining validation

The source contains focused coverage for the implemented feature:

| Area | Test coverage location |
| --- | --- |
| Execution topology parsing and independent process/slot capacity | `client/src-tauri/src/infrastructure/execution_topology.rs` |
| Parallelism detection, resource measurements, and lossless adaptive-capacity diagnostics | Unit tests in `client/src-tauri/src/infrastructure/machine_resources.rs` |
| Memory-pressure confirmation, severe-pressure stop, hysteretic recovery, and policy notifications | Unit tests in `client/src-tauri/src/features/simulations/adaptive_admission.rs` |
| Same-source host/cgroup runtime memory sampling | Unit tests in `client/src-tauri/src/infrastructure/jvm_memory.rs` |
| JVM heap parsing, cgroup/host budgeting, ancestor limits, and atomic process reservations | Unit tests in `client/src-tauri/src/infrastructure/jvm_memory.rs` |
| Trial-slot preference defaults, validation, clamping, persistence fallback, and serialization | Unit tests in `client/src-tauri/src/infrastructure/machine_settings.rs` |
| Settings response projection and Trial-slot capacity after restart | Tests in `client/src-tauri/src/features/machine/dto.rs` |
| Global/local slot bounds, isolated fallback, process-retirement reservation lifetime, and process reuse | Tests in `client/src-tauri/src/features/simulations/worker_pool.rs` |
| Strict allowlist classification and assignment validation | Tests in `client/src-tauri/src/features/simulations/coordinator/dispatch.rs` |
| Two Trial requests sharing one JVM shard, with persistence before slot reuse; zero-admission pause and memory-recovery wake-up | Coordinator tests in `client/src-tauri/src/features/simulations/coordinator/tests.rs` |
| Resource-event and machine-settings schemas | Tests under `client/src/features/machine/data-access/` |
| Performance section interactions | `client/src/routes/settings/-sections/section-of-performance.test.tsx` |
| Usage subscription, rendering, retry, and cleanup | `client/src/routes/simulations/-sections/section-of-usage.test.tsx` |
| Local shared/exclusive admission and shutdown | `ludii-service/modules/service/src/test/` |
| Request-ID correlation for out-of-order responses | `ludii-service/modules/transport/src/test/` |
| Two concurrent requests through a real worker process/one RPC stream | `ludii-service/modules/simulation-worker/src/test/` |

The existence of these tests does not imply that they have been executed in a particular environment. Use the frontend, Rust, and Kotlin checks in the [Development guide](development.md#checks-and-tests). Phase 3 source tests are intended to verify process/slot ownership, strict dual-side eligibility, RPC multiplexing, persistence ordering, and retirement semantics. The full replacement testing and performance campaign—including target-topology throughput, seed contract, event tracing, resource timelines, stress/fault controls, and artifact analysis—is deferred until Phase 6, after the architecture is frozen. Historical process-per-worker results are retained as reference evidence only and do not certify same-JVM sharing or the current Rust/Kotlin process/slot topology.

## 8. Explicit limits of the implementation

The current feature does not provide:

- CPU-utilization limits;
- a kernel-enforced RSS or per-process memory limit;
- dynamic worker-pool resizing or memory-budget recomputation while Volvelle is running;
- per-Simulation worker/slot settings;
- per-JVM RSS accounting or prediction of actual future heap/native allocations;
- CPU affinity or core pinning;
- control over JVM, Ludii, or operating-system internal thread scheduling;
- telemetry or remote reporting of machine capabilities and resource measurements.

The JVM admission model is deliberately an estimate, not an operating-system resource limit. The default `-Xmx1536m` applies to both the sidecar and simulation-worker JVM processes unless `VOLVELLE_JVM_MAX_HEAP_MIB` overrides it. The estimated native/JVM allowance is `max(512 MiB, 50% of Xmx)` per process. The system/application reserve is `max(1536 MiB, 5% of the effective memory limit)`. Linux uses a finite cgroup v2/v1 limit and current usage when available; other cases use host available memory and physical memory. If neither source is trustworthy, the plan admits at most one JVM process, which is reserved for the sidecar and leaves no simulation process slot. One total process slot is always kept out of the simulation pool for the sidecar. A successful process reservation is released when the last Rust state reference for that JVM shard is dropped, including outstanding Trial leases.

The startup plan does not dynamically account for other applications changing memory use, actual per-process RSS, memory-pressure changes after startup, or allocation bursts beyond the configured heap and estimated native allowance. The OS remains the final containment boundary. The default heap is configurable but has not yet been validated by capped-heap benchmark runs; Phase 0.5's benchmark and stress exit criteria remain open and are deferred to Phase 6. The historical baseline's 7.66 GiB maximum heap is an observation from before the explicit heap arguments, not the current launch configuration.

The two-slot topology is still experimental. The narrow Tic-Tac-Toe/Random allowlist is not a general certification that Ludii or arbitrary agents are thread-safe. In particular, the audited `RandomAI` uses `ThreadLocalRandom`, so Volvelle's Trial game seed does not guarantee reproducible agent move choices. Unverified workloads must continue to use exclusive JVM leases. Do not raise the per-JVM slot default or expand the allowlist before the Phase 6 correctness, resource, and performance certification passes.
