# Machine resources and performance settings

**Status:** Implemented in source; capped-heap performance and packaged stress validation remain outstanding. This document does not claim that the full toolchain or packaged acceptance procedure has been run.
**Scope:** Local machine capability detection, simulation-worker preferences, JVM heap configuration and memory admission, worker-pool startup configuration, and the Settings/Usage interfaces.

This document records the implementation that exists in the repository and distinguishes admission estimates from operating-system enforcement. The general system boundaries and simulation scheduling rules remain in the [Architecture guide](architecture.md). Toolchain and acceptance commands are in the [Development guide](development.md). Measured execution results and remaining Phase 0.5 evidence are kept separately in the [backend execution baseline](backend-execution-baseline.md) and [redesign RFC](backend-execution-redesign.md).

## 1. Current behavior

Volvelle exposes one machine-wide setting: the maximum number of concurrent simulation-worker processes.

- **All available workers** is the default for an empty or unreadable settings store.
- **Custom limit** stores a positive worker count no greater than the process-available parallelism reported for the current application session.
- A saved custom limit is clamped to current available parallelism and to the Rust-owned JVM process budget when the application starts.
- The preference is saved immediately, but the current worker pool is not resized. A restart applies the new capacity.
- The JVM maximum heap is configured separately through `VOLVELLE_JVM_MAX_HEAP_MIB`; the default is 1,536 MiB. The variable accepts a whole-number MiB value from 512 through 65,536.
- CPU and memory measurements remain read-only. Volvelle does not expose CPU-utilization, thread-count, or CPU-affinity controls.

Exactly one Simulation can own the global execution lease at a time. Its Trials can run concurrently in independent, reusable JVM workers up to the configured pool capacity. The worker setting does not change this scheduling model.

## 2. Worker preference and persistence

The Rust preference type is `PreferenceOfSimulationWorkers`, defined in `client/src-tauri/src/infrastructure/machine_settings.rs`. Its serialized modes are:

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

This is machine-local application configuration, not domain data. It is persisted through `tauri-plugin-store` outside SQLite and does not add a database table or migration.

The requested worker capacity is:

\[
W_{requested} =
\begin{cases}
W_{available}, & \text{for all available mode} \\
\min(W_{configured}, W_{available}), & \text{for custom mode}
\end{cases}
\]

The effective worker-pool capacity is `min(W_requested, max(P_memory - 1, 0))`, where `P_memory` is the maximum total JVM process count admitted by the startup memory plan. One admitted process slot is kept available for the lazy inspection/compilation sidecar. `W_available` is process-available parallelism from `std::thread::available_parallelism()`, with a fallback of one. `W_configured` is the saved positive custom limit. The effective pool capacity may be zero when the detected budget cannot admit a worker JVM; it is no longer forced to one.

At startup, Tauri opens the Store, detects machine capabilities, creates one shared `AdmissionOfJvmProcesses`, loads the preference, calculates the worker pool capacity, and passes the shared admission controller to both the lazy inspection sidecar and simulation-worker factory. Every JVM start must reserve against this same atomic admission counter before Java is spawned. The worker-pool capacity leaves one process slot available for the sidecar, whether or not the sidecar has started yet. An unavailable Store, unsupported settings version, malformed preference, or invalid saved limit falls back to all available workers and does not prevent application startup. Saving a new preference validates it against the startup capability snapshot and updates the Store; it does not resize the running coordinator.

## 3. Machine capabilities and live resource usage

`CapabilitiesOfMachine::detect()` in `client/src-tauri/src/infrastructure/machine_resources.rs` captures a startup snapshot containing:

| Property | Source/use |
| --- | --- |
| CPU model | `sysinfo` processor information; shown in Settings |
| Physical core count | `System::physical_core_count()`; shown in Settings |
| Logical processor count | Number of logical CPUs reported by `sysinfo`; shown in Settings |
| Available parallelism | `std::thread::available_parallelism()`; shown in Settings and used for worker allocation |
| Total and available memory | `sysinfo`; shown in Settings |
| Operating-system version | `sysinfo`, with the platform name as fallback; shown in Settings |
| Architecture | Rust's compile-time target architecture; shown in Settings |

The capability snapshot is held in Tauri application state for the session and is not persisted. Available parallelism is an estimate of process-available execution capacity; it is not a physical-core count or a guarantee of CPU throughput. The same startup memory snapshot is used to construct the JVM admission plan; it is not refreshed to rebalance worker capacity later in the session.

`MonitorOfMachineResources` maintains the `sysinfo::System` sampling state. Tauri primes the CPU counters during setup and then emits `machine-resource-usage` every two seconds. The first sample establishes the CPU baseline and is not sent as a measurement. Subsequent samples contain system-wide CPU utilization and memory measurements. The monitor reuses the startup total-memory value so the Settings and Usage totals remain consistent during the session.

The event payload uses `cpuUsagePercent` as a number and represents `usedMemoryBytes`, `totalMemoryBytes`, and `availableMemoryBytes` as decimal strings. Settings command responses use the same decimal-string representation for 64-bit memory quantities. This avoids losing byte precision when values cross the Rust/TypeScript boundary. The frontend validates event payloads with Zod and formats memory using integer arithmetic in GiB (1 GiB = 1,073,741,824 bytes).

The Usage section combines the live resource event with queue status. It displays system CPU, system memory, and active simulation workers versus the current pool capacity. Queue status refreshes every two seconds to keep worker occupancy current. Other Simulation queries are reconciled by committed-change invalidation and focus/reconnect behavior rather than a recurring polling interval.

## 4. Implementation map

| Existing path | Responsibility |
| --- | --- |
| `client/src-tauri/src/app/setup.rs` | Opens the local Store, detects capabilities, resolves worker capacity, initializes the coordinator, and publishes resource measurements |
| `client/src-tauri/src/infrastructure/machine_settings.rs` | Versioned worker preference, Store loading/saving, validation, fallback, and requested-capacity calculation |
| `client/src-tauri/src/infrastructure/machine_resources.rs` | Process parallelism, startup capability snapshot, resource sampling, and event payload serialization |
| `client/src-tauri/src/infrastructure/jvm_memory.rs` | Explicit heap configuration, cgroup/host memory detection, JVM admission budget, reservations, and diagnostics |
| `client/src-tauri/src/features/machine/commands.rs` | `get_machine_settings` and `update_simulation_worker_preference` Tauri commands |
| `client/src-tauri/src/features/machine/dto.rs` | TypeScript-safe machine-settings projection and response tests |
| `client/src-tauri/src/features/machine/errors.rs` | Machine-settings command errors |
| `client/src-tauri/src/features/simulations/coordinator.rs` | Receives the resolved worker capacity and shared admission controller |
| `client/src-tauri/src/features/simulations/worker_pool.rs` | Owns the reusable JVM worker pool at the supplied capacity, including zero |
| `client/src/features/machine/data-access/api-of-machine.ts` | Calls generated machine commands through the validated API executor |
| `client/src/features/machine/data-access/queries-of-machine.ts` | Machine-settings query and worker-preference mutation |
| `client/src/features/machine/data-access/schemas-of-machine-settings.ts` | Runtime validation for the generated machine-settings contract |
| `client/src/features/machine/data-access/schemas-of-machine-resources.ts` | Runtime validation for `machine-resource-usage` events |
| `client/src/shared/api/generated/machine/` | Specta-generated command and contract bindings |
| `client/src/routes/settings/route.tsx` | Settings route and Appearance/Performance composition |
| `client/src/routes/settings/-sections/section-of-performance.tsx` | Worker preference controls and read-only capability details |
| `client/src/routes/simulations/-sections/section-of-usage.tsx` | Resource-event subscription and Usage indicators |

The Rust command/DTO declarations are authoritative. After changing a machine command or exported type, regenerate the bindings with the exporter described in the [Development guide](development.md#tauri-api-contracts-and-generated-bindings); do not hand-edit `client/src/shared/api/generated/machine/`.

## 5. API and presentation boundaries

The machine feature exposes two Tauri commands:

- `get_machine_settings` returns the startup capability snapshot, saved preference, current worker-pool capacity, and capacity that would apply after restart.
- `update_simulation_worker_preference` validates and saves a new preference, then returns the same settings projection. It does not resize the active worker pool.

Runtime `CapabilitiesOfMachine` contains platform-sized counts and `u64` byte values and is not a Specta-exported type. `CapabilitiesOfMachineForSettings` is the API-safe projection: counts use `u32`, and memory byte quantities use decimal strings. The frontend aliases the generated serialized contracts and checks its Zod schemas against those types.

The Performance section shows:

- all-available or custom worker mode;
- a custom worker limit bounded by the session's available parallelism;
- the current pool capacity after the memory-budget clamp;
- the capacity that will apply after restart, also clamped to the memory budget after reserving a process for the sidecar;
- CPU model, physical/logical processor counts, process-available parallelism, total/available RAM, operating-system version, and architecture as read-only information.

The detailed memory assumptions are emitted through backend diagnostics at application startup and when a JVM reservation is admitted or rejected. They include the heap value and its source, memory-limit source, effective limit, available memory at startup, system/application reserve, native-overhead estimate, per-process reservation, usable budget, and maximum JVM process count. The settings contract intentionally remains a process-count preference rather than exposing a second, partially editable resource-control surface.

The Usage section is intentionally separate. It reports live measurements and worker activity; it is not another settings surface. Both sections avoid implying that Volvelle can enforce CPU or RAM utilization limits.

## 6. Test coverage and remaining validation

The source contains focused coverage for the implemented feature:

| Area | Test coverage location |
| --- | --- |
| Parallelism detection and resource measurements | Unit tests in `client/src-tauri/src/infrastructure/machine_resources.rs` |
| JVM heap parsing, cgroup/host budgeting, ancestor limits, and atomic reservations | Unit tests in `client/src-tauri/src/infrastructure/jvm_memory.rs` |
| Preference defaults, validation, clamping, persistence fallback, and serialization | Unit tests in `client/src-tauri/src/infrastructure/machine_settings.rs` |
| Settings response projection and wide-value conversion | Tests in `client/src-tauri/src/features/machine/dto.rs` |
| Zero-capacity admission and worker-pool acquisition | Tests in `client/src-tauri/src/features/simulations/worker_pool.rs` |
| Resource-event schema | `client/src/features/machine/data-access/schemas-of-machine-resources.test.ts` |
| Machine-settings schema | `client/src/features/machine/data-access/schemas-of-machine-settings.test.ts` |
| Performance section interactions | `client/src/routes/settings/-sections/section-of-performance.test.tsx` |
| Usage subscription, rendering, retry, and cleanup | `client/src/routes/simulations/-sections/section-of-usage.test.tsx` |

The existence of these tests does not imply that they have been executed in a particular environment. Use the frontend, Rust, and Kotlin checks in the [Development guide](development.md#checks-and-tests). The [packaged simulation acceptance procedure](development.md#packaged-simulation-acceptance) also covers multi-window and two-process behavior; that procedure is distinct from unit and integration tests.

The repeatable baseline harness is implemented in the `:diagnostics` module. A five-repetition saturation campaign has measured nine workloads at 1/2/4 JVMs on one AMD Ryzen 5 5600G host; the [baseline results](backend-execution-baseline.md#9-completed-saturation-campaign-2026-12-13) show workload-dependent throughput, higher p95 latency at four workers, and significant memory pressure for Hex workloads. The supplied campaign predates the explicit heap arguments and has no capped-heap run. Fixed-work comparisons, capped-heap GC/RSS/failure/tail-latency measurements, diagnostic profiling, other host profiles, and shared-JVM tests remain outstanding. Concurrency tests establish overlap and scheduler correctness; they are not evidence of performance speedup.

## 7. Explicit limits of the implementation

The current feature does not provide:

- CPU-utilization limits;
- a kernel-enforced RSS or per-process memory limit;
- dynamic worker-pool resizing or memory-budget recomputation while Volvelle is running;
- per-Simulation worker settings;
- per-JVM RSS accounting or prediction of actual future heap/native allocations;
- CPU affinity or core pinning;
- control over JVM, Ludii, or operating-system internal thread scheduling;
- telemetry or remote reporting of machine capabilities and resource measurements.

The JVM admission model is deliberately an estimate, not an operating-system resource limit. The default `-Xmx1536m` applies to both the sidecar and simulation workers unless `VOLVELLE_JVM_MAX_HEAP_MIB` overrides it. The estimated native/JVM allowance is `max(512 MiB, 50% of Xmx)` per process. The system/application reserve is `max(1536 MiB, 5% of the effective memory limit)`. Linux uses a finite cgroup v2/v1 limit and current usage when available; other cases use host available memory and physical memory. If neither source is trustworthy, the plan admits at most one JVM process, which is reserved for the sidecar and leaves no simulation worker slot. One total process slot is always kept out of the worker pool for the sidecar. A successful reservation is released when the last Rust state reference for that JVM is dropped.

The startup plan does not dynamically account for other applications changing memory use, actual per-process RSS, memory-pressure changes after startup, or allocation bursts beyond the configured heap and estimated native allowance. The OS remains the final containment boundary. The default heap is configurable but has not yet been validated by capped-heap benchmark runs; Phase 0.5's benchmark and stress exit criteria remain open. The baseline's 7.66 GiB maximum heap is a historical observation from before this implementation, not the current launch configuration. See [Phase 0.5 of the redesign](backend-execution-redesign.md#phase-05-jvm-and-aggregate-memory-guardrails-required-before-production-concurrency-increases).
