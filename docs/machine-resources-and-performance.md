# Machine resources and performance settings

**Status:** Implemented in this source snapshot. Rust and frontend tests are present; this document does not claim that the full toolchain or packaged acceptance procedure has been run.
**Scope:** Local machine capability detection, simulation-worker preferences, worker-pool startup configuration, and the Settings/Usage interfaces.

This document is an implementation record for the code that exists in the repository, not a list of proposed project areas. The general system boundaries and simulation scheduling rules remain in the [Architecture guide](architecture.md). Toolchain and acceptance commands are in the [Development guide](development.md). Measured execution results and the proposed memory-budget work are kept separately in the [backend execution baseline](backend-execution-baseline.md) and [redesign RFC](backend-execution-redesign.md).

## 1. Current behavior

Volvelle exposes one machine-wide setting: the maximum number of concurrent simulation-worker processes.

- **All available workers** is the default for an empty or unreadable settings store.
- **Custom limit** stores a positive worker count no greater than the process-available parallelism reported for the current application session.
- A saved custom limit is clamped to current available parallelism when the application starts, in case the process's resource restrictions have changed.
- The preference is saved immediately, but the current worker pool is not resized. A restart applies the new capacity.
- CPU and memory values are read-only measurements. Volvelle does not expose CPU, RAM, JVM heap, thread-count, or CPU-affinity controls.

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

The effective worker capacity is:

\[
W_{effective} =
\begin{cases}
W_{available}, & \text{for all available mode} \\
\min(W_{configured}, W_{available}), & \text{for custom mode}
\end{cases}
\]

`W_available` is process-available parallelism from `std::thread::available_parallelism()`, with a fallback of one. `W_configured` is the saved positive custom limit. The worker pool therefore has a minimum capacity of one and no product-defined maximum; available process parallelism is the effective upper bound.

At startup, Tauri opens the Store, detects the machine-capability snapshot, loads the preference, resolves the effective capacity, and passes that capacity to `CoordinatorOfSimulations` before starting the scheduler. An unavailable Store, unsupported settings version, malformed preference, or invalid saved limit falls back to all available workers and does not prevent application startup. Saving a new preference validates it against the startup capability snapshot and updates the Store; it does not resize the running coordinator.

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

The capability snapshot is held in Tauri application state for the session and is not persisted. Available parallelism is an estimate of process-available execution capacity; it is not a physical-core count or a guarantee of CPU throughput.

`MonitorOfMachineResources` maintains the `sysinfo::System` sampling state. Tauri primes the CPU counters during setup and then emits `machine-resource-usage` every two seconds. The first sample establishes the CPU baseline and is not sent as a measurement. Subsequent samples contain system-wide CPU utilization and memory measurements. The monitor reuses the startup total-memory value so the Settings and Usage totals remain consistent during the session.

The event payload uses `cpuUsagePercent` as a number and represents `usedMemoryBytes`, `totalMemoryBytes`, and `availableMemoryBytes` as decimal strings. Settings command responses use the same decimal-string representation for 64-bit memory quantities. This avoids losing byte precision when values cross the Rust/TypeScript boundary. The frontend validates event payloads with Zod and formats memory using integer arithmetic in GiB (1 GiB = 1,073,741,824 bytes).

The Usage section combines the live resource event with queue status. It displays system CPU, system memory, and active simulation workers versus the current pool capacity. Queue status refreshes every two seconds to keep worker occupancy current. Other Simulation queries are reconciled by committed-change invalidation and focus/reconnect behavior rather than a recurring polling interval.

## 4. Implementation map

| Existing path | Responsibility |
| --- | --- |
| `client/src-tauri/src/app/setup.rs` | Opens the local Store, detects capabilities, resolves worker capacity, initializes the coordinator, and publishes resource measurements |
| `client/src-tauri/src/infrastructure/machine_settings.rs` | Versioned worker preference, Store loading/saving, validation, fallback, and effective-capacity calculation |
| `client/src-tauri/src/infrastructure/machine_resources.rs` | Process parallelism, startup capability snapshot, resource sampling, and event payload serialization |
| `client/src-tauri/src/features/machine/commands.rs` | `get_machine_settings` and `update_simulation_worker_preference` Tauri commands |
| `client/src-tauri/src/features/machine/dto.rs` | TypeScript-safe machine-settings projection and response tests |
| `client/src-tauri/src/features/machine/errors.rs` | Machine-settings command errors |
| `client/src-tauri/src/features/simulations/coordinator.rs` | Receives the resolved worker capacity |
| `client/src-tauri/src/features/simulations/worker_pool.rs` | Owns the reusable JVM worker pool at the supplied capacity |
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
- the current pool capacity;
- the capacity that will apply after restart;
- CPU model, physical/logical processor counts, process-available parallelism, total/available RAM, operating-system version, and architecture as read-only information.

The Usage section is intentionally separate. It reports live measurements and worker activity; it is not another settings surface. Both sections avoid implying that Volvelle can enforce CPU or RAM utilization limits.

## 6. Test coverage and remaining validation

The source contains focused coverage for the implemented feature:

| Area | Test coverage location |
| --- | --- |
| Parallelism detection and resource measurements | Unit tests in `client/src-tauri/src/infrastructure/machine_resources.rs` |
| Preference defaults, validation, clamping, persistence fallback, and serialization | Unit tests in `client/src-tauri/src/infrastructure/machine_settings.rs` |
| Settings response projection and wide-value conversion | Tests in `client/src-tauri/src/features/machine/dto.rs` |
| Resource-event schema | `client/src/features/machine/data-access/schemas-of-machine-resources.test.ts` |
| Machine-settings schema | `client/src/features/machine/data-access/schemas-of-machine-settings.test.ts` |
| Performance section interactions | `client/src/routes/settings/-sections/section-of-performance.test.tsx` |
| Usage subscription, rendering, retry, and cleanup | `client/src/routes/simulations/-sections/section-of-usage.test.tsx` |

The existence of these tests does not imply that they have been executed in a particular environment. Use the frontend, Rust, and Kotlin checks in the [Development guide](development.md#checks-and-tests). The [packaged simulation acceptance procedure](development.md#packaged-simulation-acceptance) also covers multi-window and two-process behavior; that procedure is distinct from unit and integration tests.

The repeatable baseline harness is implemented in the `:diagnostics` module. A five-repetition saturation campaign has measured nine workloads at 1/2/4 JVMs on one AMD Ryzen 5 5600G host; the [baseline results](backend-execution-baseline.md#9-completed-saturation-campaign-2026-12-13) show workload-dependent throughput, higher p95 latency at four workers, and significant memory pressure for Hex workloads. Fixed-work comparisons, diagnostic profiling, other host profiles, and shared-JVM tests remain outstanding. Concurrency tests establish overlap and scheduler correctness; they are not evidence of performance speedup.

## 7. Explicit limits of the implementation

The current feature does not provide:

- CPU-utilization limits;
- RAM-utilization limits or memory-based worker throttling;
- configurable JVM heap size;
- CPU affinity or core pinning;
- control over JVM, Ludii, or operating-system internal thread scheduling;
- dynamic worker-pool resizing while Volvelle is running;
- per-Simulation worker settings;
- process-tree or per-JVM memory accounting;
- telemetry or remote reporting of machine capabilities and resource measurements.

These limits reflect what the application currently controls: the number of concurrent simulation-worker processes. They should not be described as operating-system resource limits. The baseline found that each worker JVM independently reported a 7.66 GiB maximum heap without an explicit heap setting; that is a maximum heap ceiling, not measured heap use or RSS. The current worker preference is CPU-derived and does not prevent aggregate JVM heap ceilings or native memory from exceeding available host headroom. Explicit per-JVM heap settings and Rust-owned machine-wide memory admission are planned prerequisites before production concurrency is increased; they are not implemented in this source snapshot. See [Phase 0.5 of the redesign](backend-execution-redesign.md#phase-05-jvm-and-aggregate-memory-guardrails-required-before-production-concurrency-increases).
