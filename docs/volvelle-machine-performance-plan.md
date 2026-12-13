# Volvelle Machine Resources and Performance Settings

**Status:** Approved plan; Phases 1–6 implemented in the current source revision (toolchain validation pending)
**Scope:** Hardware capability detection, machine-local performance preferences, simulation worker allocation, and resource-usage presentation.

## Implementation tracking

| Phase | Status | Implementation notes |
| --- | --- | --- |
| 1 — Remove fixed worker limits | Implemented | The coordinator no longer reads a fixed default, maximum, or environment-variable override. Worker capacity is supplied by application startup; the pool retains only its safety floor of one worker. |
| 2 — Hardware detection and monitoring | Implemented | `infrastructure::machine_resources` detects processor, memory, OS, architecture, and process-available parallelism, and provides system-wide CPU/memory samples. Physical core count is queried from the initialized `System` instance, as required by `sysinfo` 0.33. |
| 3 — Local machine preferences | Implemented | `tauri-plugin-store` persists a versioned `machine-settings.json` outside SQLite. Rust loads, validates, and saves the all-available/custom worker mode. |
| 4 — Worker allocation integration | Implemented | Startup resolves the saved preference against current available parallelism and passes the effective capacity to the coordinator before scheduler startup. |
| 5 — Usage interface | Implemented | Renamed Worker-pool to Usage; Rust publishes system CPU/RAM measurements every two seconds, and the queue-status query refreshes worker occupancy at the same cadence. The compact Usage section validates event payloads and displays three progress indicators. |
| 6 — Settings interface | Implemented | Added the Performance section beside Appearance, with local worker-mode configuration, a validated custom worker count, and read-only processor, memory, OS, and architecture details. Rust commands expose the combined machine-settings projection and persist changes through the existing Tauri Store state. The page always distinguishes the active pool capacity from the saved capacity for the next launch. The Specta response projection uses fixed-width `u32` counts and decimal-string byte quantities instead of platform-sized or 64-bit integers. |
| 7 — Tests and documentation | In progress | Added Rust response-projection tests, Specta binding-export assertions, frontend machine-settings schema tests, and Settings-section interaction tests. Updated architecture, development, and this plan for Phase 6. Fixed the Specta BigInt export failure by keeping platform-sized runtime counts internal, projecting API counts as `u32`, projecting 64-bit memory byte values as decimal strings, and changing the persisted custom worker limit contract to `u32`. Addressed the next `pnpm check:fix` report by replacing string-length magic numbers with a named constant, adding Unicode regex flags, naming the expected capacity count, removing an unnecessary async test mock, and replacing a nested conditional expression with explicit branches. Most importantly, the machine API now uses Specta-generated `commands` and contract types instead of raw string-based `invoke<unknown>` calls; generated command return types flow through the validated executor so the Settings query has a concrete, non-null machine-settings type. Rust formatting, compilation, Clippy, and tests plus frontend checks remain pending until run in the project toolchain environment. |

## 1. Objective

Make Volvelle adapt its simulation concurrency to the computer on which it runs, while giving users a simple way to reduce parallel execution when they prefer to do so.

The design separates three concerns:

1. **Machine capabilities:** information detected from the computer and the environment available to the Volvelle process.
2. **Application-controlled configuration:** settings that Volvelle can actually enforce, principally the maximum number of concurrent simulation workers.
3. **Resource monitoring:** read-only measurements of CPU and memory usage, which are outcomes of the application, JVM, and operating system working together.

Machine-specific preferences must be stored locally and must not be added to the SQLite application database.

## 2. Design principles

- Use all available parallelism by default.
- Do not impose an arbitrary application-level maximum worker count.
- Allow the user to choose a lower maximum number of concurrent simulation workers.
- Expose only controls for behavior Volvelle actually controls.
- Treat CPU and RAM utilization as informational measurements, not configurable limits.
- Do not present worker count as CPU-core affinity or as a strict cap on JVM/operating-system threads.
- Keep the Usage area compact and focused on current activity.
- Put detailed machine information and worker configuration in Settings.
- Keep machine-specific preferences outside SQLite and local to the computer.

## 3. Machine capability detection

Hardware and execution-environment information should be collected in Rust, rather than inferred from browser APIs in the frontend.

### 3.1 Information to detect

The machine-capabilities snapshot should include:

| Property | Purpose | Presentation |
| --- | --- | --- |
| CPU model | Identify the installed processor | Settings |
| CPU architecture | Identify the execution architecture, such as `x86_64` or ARM64 | Settings |
| Physical core count | Describe the processor hardware | Settings |
| Logical processor count | Describe the processor's logical execution units | Settings |
| Available parallelism | Determine the parallelism available to the Volvelle process | Settings; used for worker allocation |
| Total RAM | Describe installed system memory | Settings |
| Available RAM | Show current system memory availability | Settings |
| Operating system and version | Identify the execution environment | Settings |

`std::thread::available_parallelism()` should be the primary source for the effective available-parallelism value. This value represents an estimate of the parallelism available to the process and may account for restrictions imposed by its environment. It must not be described as a guaranteed number of physical cores.

Use the Rust `sysinfo` crate for processor details, memory information, and live system resource measurements.

Hardware capabilities are detected once when the application starts and remain the Settings snapshot for that session; they are not persisted as machine preferences. Live resource measurements are refreshed independently, while reusing the startup total-memory baseline so the Settings and Usage totals stay aligned.

### 3.2 Privacy

Hardware detection is local. Do not collect or transmit serial numbers, MAC addresses, hostnames, usernames, or other identifying information. Do not introduce telemetry or network requests for this feature.

## 4. Simulation worker configuration

### 4.1 Meaning of the setting

The user-facing setting controls the **maximum number of concurrent simulation workers**. Each worker represents an independent simulation execution process in the existing Rust-managed worker pool, backed by a Ludii JVM process.

It does not control:

- CPU utilization percentage;
- RAM utilization or memory allocation;
- JVM heap size;
- CPU affinity or core reservation;
- the number of internal threads created by the JVM, Ludii, or the operating system.

A worker can create or use additional internal threads. Therefore, worker count must not be described as a strict limit on total CPU threads.

### 4.2 Default behavior

On first launch, Volvelle should select **All available workers** and initialize the worker pool using the full available parallelism reported for the process.

There must be no arbitrary fixed default or application-level maximum such as the previous default of two workers or maximum of eight workers.

### 4.3 User-selected limit

The user may choose **Custom limit** and specify a lower maximum number of concurrent workers.

The effective capacity is:

\[
W_{effective} =
\begin{cases}
W_{available}, & \text{when mode is all available} \\
\min(W_{configured}, W_{available}), & \text{when mode is limited}
\end{cases}
\]

Where:

- `W_available` is the available parallelism detected for the Volvelle process;
- `W_configured` is the user-selected worker limit;
- `W_effective` is the capacity passed to the worker pool.

The custom value must be a positive integer. The UI should not allow a value greater than the currently detected available parallelism. The backend must validate the value independently and clamp the effective capacity if available parallelism has changed since the preference was saved. The Specta command contract represents worker counts as `u32`; this is a fixed-width transport representation, not a product-defined worker cap. The runtime still resolves capacity using `usize` and current process-available parallelism.

No product-defined upper bound is imposed. Available parallelism is the operational upper bound; `u32` is only the fixed-width representation used at the Tauri boundary.

### 4.4 Persistence model

Persist the preference as a mode, rather than always persisting a fixed number. This allows automatic mode to adapt when the available parallelism changes between launches.

Automatic mode:

```json
{
  "version": 1,
  "simulationWorkers": {
    "mode": "all_available"
  }
}
```

Custom mode:

```json
{
  "version": 1,
  "simulationWorkers": {
    "mode": "limited",
    "limit": 4
  }
}
```

The examples illustrate the schema; the custom value is user-selected and is not a recommended fixed default.

### 4.5 When changes take effect

For the initial implementation, load and apply the worker preference during application startup, before the simulation coordinator begins dispatching work. Changes made in Settings are saved immediately but take effect after restarting Volvelle.

The UI must communicate that a restart is required. Dynamic resizing of the existing worker pool is explicitly outside the initial scope and may be considered separately later.

### 4.6 Failure handling

Failure to read a preference must not prevent the application from starting. In that case, use the automatic all-available mode.

If available parallelism cannot be determined, use a safe fallback that permits the application to start, and make the fallback behavior explicit in the implementation and tests. Do not silently reintroduce an arbitrary normal-operation maximum.

## 5. Local persistence technology

Use the official Tauri `tauri-plugin-store` for machine-specific preferences.

The settings should be stored in a local JSON file in the application's Tauri-managed local data/configuration area. The exact filename may be `machine-settings.json`.

The Rust application layer owns Store access. The frontend calls the machine feature commands and validates their response schemas; it never manipulates the file directly or depends on its filesystem path.

Suggested separation:

| Data | Storage |
| --- | --- |
| Projects, prototypes, variants, simulations, and other application records | Existing SQLite database |
| Appearance/theme preference | Existing appearance preference mechanism |
| Machine hardware information | Detected at runtime; not persisted as a preference |
| Simulation worker mode and optional custom limit | Local Tauri Store JSON file |
| Live CPU/RAM measurements | Sampled at runtime; not persisted |

No SQLite schema change or database migration is required for machine preferences.

## 6. Resource monitoring and Usage section

Rename the existing **Worker-pool** section to **Usage**. This area should be a compact, live overview rather than a second Settings page.

### 6.1 Indicators

Display only these primary indicators:

1. **CPU utilization:** current overall system CPU utilization.
2. **Memory usage:** current system memory usage relative to total system memory.
3. **Simulation workers:** active Volvelle simulation workers relative to the effective configured worker capacity.

Use compact progress bars with clear numerical values. For example:

- CPU: `42%`
- Memory: `18.4 / 32.0 GiB`
- Simulation workers: `6 / 16`

These numbers are illustrative only.

### 6.2 Meaning and labeling

CPU and memory indicators describe system-wide resource usage. They do not represent limits enforced by Volvelle. All memory quantities shown by Volvelle use binary GiB, where 1 GiB is exactly 1,073,741,824 bytes; do not label binary quantities as GB. Settings shows the startup capability snapshot, including its available-memory measurement. Usage derives used memory as total minus currently available memory; this is system-wide memory accounting, not Volvelle's process RSS or a JVM heap measurement. It uses the same total-memory baseline captured at startup, so its total cannot drift from the Settings total during one application session.

The simulation-worker indicator describes Volvelle's own activity and capacity. Its numerator is the number of currently active workers; its denominator is the effective worker capacity.

The UI must not imply that CPU or RAM usage can be directly limited through these indicators or through Settings.

### 6.3 Monitoring implementation

Use `sysinfo` to sample system CPU and memory usage periodically. Refresh CPU measurements using the appropriate `sysinfo` refresh lifecycle before presenting percentages.

Obtain active and configured worker counts from the simulation subsystem, not by estimating them from system CPU usage.

As a diagnostic enhancement, consider measuring memory consumed by the Volvelle process and its child JVM processes. This is separate from system-wide memory usage and should not be presented as an adjustable memory limit. Process-tree measurement must account for child JVM processes; measuring only the main Tauri process is insufficient.

## 7. Settings page

Keep the existing **Appearance** section and add a **Performance** section.

### 7.1 Performance section contents

The Performance section should contain two subsections:

**Simulation configuration**

- Mode selector: `All available workers` or `Custom limit`.
- When custom mode is selected, a numeric input or slider for the maximum concurrent simulation workers.
- The currently detected available parallelism, to explain the current maximum selectable value.
- A clear note that a changed worker configuration takes effect after restarting Volvelle.

**Machine information**

Show detailed, read-only information:

- CPU model;
- CPU architecture;
- physical cores;
- logical processors;
- available parallelism;
- total RAM;
- available RAM;
- operating system and version.

Only simulation worker configuration is interactive. Do not add controls for CPU utilization, RAM utilization, JVM memory, thread scheduling, or CPU affinity.

### 7.2 Separation from Usage

Usage is a compact live status area. Settings is the place for worker configuration and detailed hardware specifications.

Do not duplicate the full hardware information table in Usage. Do not turn Usage into a settings dashboard.

## 8. Proposed Rust/frontend integration

The implementation should follow the project's existing Tauri command, feature-module, and typed frontend data-access conventions.

Implemented machine command responsibilities:

| Command | Responsibility |
| --- | --- |
| `get_machine_settings` | Return the application-start machine-capabilities snapshot, the saved worker preference, the active worker-pool capacity, and the capacity that would apply after restart. |
| `update_simulation_worker_preference` | Validate and persist the requested worker preference in the local Tauri Store; do not resize the running pool. |

The Usage section continues to receive live CPU/RAM measurements through the `machine-resource-usage` Tauri event and active/maximum worker counts through the simulation queue-status projection.

The simulation coordinator and worker pool remain responsible for executing and reporting worker activity. The Settings UI must not become the source of truth for runtime worker capacity.

### 8.1 Startup sequence

1. Initialize the Tauri Store.
2. Detect machine capabilities, including available parallelism.
3. Load the saved machine preference.
4. Validate the preference and calculate effective worker capacity.
5. Initialize the Rust-managed simulation worker pool with that capacity.
6. Initialize the simulation coordinator and scheduler.
7. Start resource monitoring for the Usage area.
8. Expose machine information and saved configuration to Settings.

This ordering ensures that the worker pool receives its capacity before simulation work is dispatched.

## 9. Suggested project areas

Adapt the exact paths to the current repository structure and established module boundaries.

| Project area | Responsibility |
| --- | --- |
| `client/src-tauri/Cargo.toml` | Add `tauri-plugin-store` and `sysinfo` dependencies |
| `client/src-tauri/src/app/setup.rs` | Initialize Store, detect capabilities, and configure startup |
| `client/src-tauri/src/infrastructure/machine_settings.rs` | Versioned local worker preference model, persistence, validation, and effective-capacity calculation |
| `client/src-tauri/src/features/` | Add or extend a machine/performance feature and typed commands |
| `client/src-tauri/src/features/simulations/worker_pool.rs` | Accept configured worker capacity; remove fixed defaults and maximums |
| `client/src-tauri/src/features/simulations/coordinator.rs` | Use the configured pool capacity and expose worker activity |
| `client/src/routes/settings/route.tsx` | Add the Performance section |
| `client/src/features/` | Add frontend data-access hooks and schemas, following existing conventions |
| `client/src/shared/api/generated/` | Regenerate typed command bindings if required by the existing exporter |
| `docs/architecture.md` | Document machine-local preferences and runtime worker configuration |
| `docs/development.md` | Document defaults, restart behavior, and development/testing guidance |

## 10. Implementation phases

### Phase 1 — Remove fixed worker limits

- Remove the previous fixed default worker count.
- Remove the previous fixed maximum worker count.
- Ensure the worker pool can be initialized with the detected effective capacity.
- Keep the worker-pool implementation independent of UI defaults.

### Phase 2 — Hardware detection and monitoring

- Add `sysinfo` and implement a Rust machine-capabilities provider.
- Query physical core count from the initialized `System` instance (`sysinfo` 0.33 API).
- Use `std::thread::available_parallelism()` for process-available parallelism.
- Implement system CPU and memory sampling for Usage.
- Keep hardware specifications separate from live usage measurements.

### Phase 3 — Local machine preferences

- [x] Add and initialize `tauri-plugin-store`.
- [x] Implement the versioned `machine-settings.json` schema.
- [x] Implement Rust loading, validation, and saving of automatic/custom worker mode.
- [x] Keep the Store out of the SQLite data model.
- [x] Add typed Rust Tauri machine command contracts and frontend data-access integration with response-schema validation.

### Phase 4 — Worker allocation integration

- [x] Calculate effective worker capacity during startup.
- [x] Initialize the worker pool before the coordinator dispatches simulations.
- [x] Ensure automatic mode uses all available parallelism.
- [x] Ensure custom mode uses the lower of the saved limit and currently available parallelism.
- [x] Ensure a preference-loading failure falls back to automatic mode.

### Phase 5 — Usage interface

- [x] Rename Worker-pool to Usage.
- [x] Publish system CPU and memory measurements through a periodic Tauri event.
- [x] Add compact CPU, system-memory, and simulation-worker progress indicators.
- [x] Display numerical values and unambiguous labels.
- [x] Validate incoming resource-event payloads before rendering.
- [x] Keep resource readings informational and avoid implying that Volvelle controls CPU or RAM utilization.
- [x] Refresh queue status every two seconds so active worker occupancy remains current.

**Implementation notes:** `MonitorOfMachineResources` is initialized during Tauri setup and sampled every two seconds. The first sample establishes the CPU baseline; subsequent samples are emitted as `machine-resource-usage`. The Usage section subscribes while mounted, validates payloads with Zod, formats system memory in GiB, and displays active workers against the worker-pool capacity from queue status. Queue-status recurring refresh is limited to this query; other simulation queries retain their focus/reconnect reconciliation behavior.

**Frontend lint/type-check follow-up:** The worker-usage refresh test now references the named refresh-interval constant; the resource schema uses Zod 4 number validation without the deprecated `finite()` method and names the CPU percentage bounds; the Usage fixture names its memory-size constants; and the custom progress value uses Base UI's render-function contract. These changes address the lint and TypeScript diagnostics reported while running `pnpm check:fix`.

**Specta BigInt export follow-up:** Specta rejects Rust `usize`/`u64` fields in exported contracts. `CapabilitiesOfMachine` is now an internal runtime type without `specta::Type`; `CapabilitiesOfMachineForSettings` is the TypeScript-safe settings projection. Counts cross the command boundary as `u32`, worker capacities and the custom limit are `u32`, and memory byte totals cross both command and event boundaries as decimal strings to preserve all `u64` precision. The frontend schemas validate decimal strings; the shared formatter uses integer arithmetic and never converts memory byte counts to JavaScript numbers.

**Settings mutation test follow-up:** The worker-preference save test asserts the preference passed as the first mutation-function argument and does not compare React Query’s second `MutationFunctionContext` argument. TanStack Query supplies that context when invoking a mutation function; it is execution metadata, not part of the machine-preference API payload.

**Settings frontend type/lint follow-up:** The `machine` API adapter now calls the generated `getMachineSettings` and `updateSimulationWorkerPreference` bindings. The read command's direct response is wrapped in the validated executor's standard success result, while the update command preserves its generated typed-error result. Settings and worker-preference model aliases now reference generated Specta types, and the Zod schemas use `satisfies z.ZodType<...>` to check the wire contract without redeclaring it. This resolves the untyped `{}`/nullable inference cascade in `SectionOfPerformance`. Machine text minimum lengths and test expectation counts use named constants, decimal-string regular expressions are Unicode-aware, the test mutation mock is synchronous, and preference construction uses explicit conditional branches rather than a nested ternary.

### Phase 6 — Settings interface

- [x] Keep the existing Appearance section unchanged.
- [x] Add the Performance section.
- [x] Add the all-available/custom worker mode control.
- [x] Add the custom worker count input, bounded by currently available parallelism.
- [x] Persist changes through a Rust Tauri command and the existing local Store state.
- [x] Display processor model, physical/logical processor counts, available parallelism, RAM, OS, and architecture as read-only information.
- [x] Show active worker capacity separately from the capacity that will apply after restart.
- [x] Explain that worker configuration changes require an application restart.

### Phase 7 — Tests and documentation

- [x] Add/retain tests for capability detection and resource measurements.
- [x] Add tests for preference serialization, validation, and persistence.
- [x] Add tests for effective worker-capacity calculations.
- [x] Add frontend schema tests for resource-event payloads.
- [x] Test Usage event subscription, rendering, and listener cleanup.
- [x] Test the recurring queue-status refresh interval for worker activity.
- [x] Update architecture, development, and this plan for Phases 5–6.
- [ ] Run Rust formatting, compilation, Clippy, and tests in a Rust-enabled environment.
- [ ] Run frontend formatting, linting, type-checking, tests, and build in a pnpm-enabled environment.

## 11. Acceptance criteria

The feature is complete when all of the following are true:

- [ ] On a fresh installation, Volvelle selects all-available worker mode.
- [ ] The default worker-pool capacity equals the detected available parallelism, subject only to a documented safe fallback if detection fails.
- [ ] No arbitrary fixed worker default or application-level worker maximum remains.
- [ ] Users can select a lower custom maximum worker count.
- [ ] A saved custom limit is safely clamped to current available parallelism at startup if machine conditions have changed.
- [ ] Automatic mode adapts to available parallelism detected on subsequent launches.
- [ ] Worker preferences persist across restarts in a local Tauri Store file.
- [ ] Machine preferences are not saved to SQLite and require no SQLite migration.
- [x] Worker settings changes are clearly identified as requiring a restart.
- [x] The existing Worker-pool area is renamed Usage.
- [x] Usage displays system CPU utilization, system memory usage, and active workers versus effective worker capacity.
- [x] Usage does not expose CPU or RAM limit controls or imply that Volvelle can enforce such limits.
- [x] Settings contains Appearance and Performance sections.
- [x] Performance displays detailed, read-only hardware information and the worker configuration control.
- [ ] Hardware detection and resource monitoring operate locally without transmitting identifying machine information.
- [ ] Failure to load machine preferences does not prevent Volvelle from starting.
- [ ] Tests cover normal operation, invalid preferences, changed machine capacity, and capability-detection failure.

## 12. Explicit non-goals

The initial implementation does not include:

- CPU utilization limits;
- RAM utilization limits;
- user-configurable JVM heap size;
- CPU affinity or core pinning;
- control over JVM or operating-system internal thread scheduling;
- automatic memory-based worker throttling;
- dynamic worker-pool resizing while Volvelle is running;
- telemetry or remote hardware reporting;
- persistence of hardware specifications or resource measurements.

These exclusions keep the feature aligned with the behavior Volvelle directly controls: the number of concurrent simulation workers.
