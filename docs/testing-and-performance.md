# Testing and performance

This document is the single reference for validation layers, workload certification, Phase 6 campaign artifacts, machine-resource policy, profiling, and performance acceptance. The selected architecture is one Ludii JVM with bounded Trial slots. The Kotlin runtime composition exposes the former sidecar and worker RPC groups through one application and one admission gate. Rust shares one lazy runtime supervisor, one child-process generation at a time, one RPC peer, and one global Trial-slot allocator across inspection and Trial execution. Phase 4 is implemented: current persistence, traces, and campaign artifacts use `runtimeInstanceId` and `slotIndex`, and every campaign point declares `runtimeProcessCount: 1`. Complete the remaining modernization and certification gates before starting a new performance campaign.

All campaign and internal artifact contracts remain **schema v1**. The pre-release contract may change incompatibly while retaining the v1 label. Old development databases and campaign artifacts may be discarded; do not add v2 labels, compatibility readers, or migrations solely to preserve pre-release work.

Phase 4 made the v1 change directly: attempt provenance is `runtime_instance_id`, traces use `runtimeInstanceId` plus `slotIndex` and `runtime-<id>.jsonl`, and campaign points declare `runtimeProcessCount: 1` plus `trialSlotCount`. Before using this build, reset the pre-release development database and discard old in-progress campaign directories. The validator deliberately rejects old shard/worker identity fields; it does not upgrade or reinterpret them.

## 1. Validation order

Use the commands and tool prerequisites in [Development](development.md#checks-and-tests). Validate cheap and deterministic behavior before starting Ludii or running resource campaigns.

| Layer | Owns | Required evidence |
| --- | --- | --- |
| Frontend | Form/schema validation, API adaptation, query/cache behavior, route loading, hooks and visible interactions | `pnpm check`, `pnpm test`, `pnpm build` |
| Rust | Domain rules, SQLite invariants, FIFO, atomic Trial claims, slot admission/release, runtime supervisor, memory admission, lifecycle and recovery | `cargo fmt`, `cargo check`, Clippy with `-D warnings`, `cargo test --all-features` |
| Kotlin | Ludii loading/inspection, per-Trial object creation, JSON-RPC, bounded admission, UCT/agent cleanup, runtime gate, graceful shutdown | `ktlintCheck`, `detekt`, `test` |
| Unified runtime integration | All existing inspection/compile/agent/Trial RPC methods through one process and one connection; out-of-order response correlation; exclusive inspection gate; concurrent Trial slots | Real Kotlin runtime process and Rust-to-Kotlin integration tests |
| Packaged acceptance | Correct JDK/runtime distribution, one child JVM, shutdown/restart, cross-window notifications and database sharing | Packaged desktop test on supported local storage |

Concurrency tests prove overlapping requests and state isolation, not useful throughput. Benchmarks are required for performance claims. A real end-to-end benchmark must use the production Rust coordinator, SQLite persistence, JSON-RPC connection, Kotlin runtime and Ludii adapter.

## 2. Workload certification

A workload is not approved merely because Ludii can load its `.lud` source. Record and review:

- exact source bytes and SHA-256;
- complete Option–Item selection (including named ruleset where relevant);
- player count and player-to-agent assignments;
- exact registered agent names and inspected defaults;
- explicit time, iteration, depth, turn and other execution limits;
- Ludii JAR hash and runtime versions;
- known randomness sources and whether the supported public APIs control them;
- one-slot correctness and multi-slot isolation evidence before assigning more than one slot.

The current registry's verified low-cost control is `tic-tac-toe-random`. Other game/agent combinations remain blocked until their fixtures and execution settings are reviewed. Do not silently substitute an agent, Option, ruleset, limit, source, or search configuration.

### Connect Four with UCT

The supplied `Connect Four.lud` is a candidate fixture, not yet a verified benchmark workload. It defines a `Modelisation` Option with `1D` and `2D` Items. The intended conventional board is the `2D` configuration, which defines a 6×7 board and four-in-a-row win condition. The file's `(ai "Connect Four_ai")` metadata does **not** prove that this is the registered UCT agent or establish its parameters.

Before registering the workload:

1. Add the reviewed `.lud` file to the service test fixtures, preserve its exact bytes, and record its SHA-256.
2. Inspect the game through the unmodified Ludii 1.3.14 service path; verify the `Modelisation/2D` selection and compile the resulting game.
3. Discover the available agents for that compiled game through Ludii's agent registry. Select the actual UCT implementation by its registered name; inspect and record its default search settings rather than guessing an identifier or parameter names.
4. Create explicit, bounded UCT configurations. Start with one internal MCTS/UCT thread per Trial so Volvelle's Trial slots are the only parallelism dimension. Record iterations/time/depth and any random-source limitations.
5. Test UCT versus Random first, then UCT self-play. Verify independent Game, Context, Trial, root RNG, agent and search-tree state for two concurrent Trials in one JVM.
6. Keep the workload exclusive (one active Trial in the same JVM) until all multi-slot correctness and cleanup tests pass.

Do not begin the Connect Four performance campaign until the runtime consolidation is complete and this fixture passes one-slot correctness and multi-slot certification.

## 3. Per-Trial seed contract

Every logical Trial receives a fresh signed 64-bit seed from the operating system's cryptographically secure random source. The seed is not derived from a Simulation master seed, Trial number, ID, game source, runtime instance, slot, thread, coroutine, clock, or execution order.

Persist the seed before dispatch, enforce uniqueness within one Simulation, and prohibit updates after insertion. The same numeric seed may appear in a different Simulation. The Kotlin runtime must apply the exact persisted seed to the initial Ludii Context RNG and emit evidence of the applied value.

This contract seeds the game Context RNG; it does not promise deterministic replay or seed every agent's private random source. For example, Ludii's built-in Random agent uses `ThreadLocalRandom`, which is not controlled by Volvelle's Trial seed. Record such limitations explicitly.

For fixed-work comparisons, the harness creates a fresh CSPRNG seed plan and reuses the same Trial seed list across the compared slot counts within a workload/repetition. Store the seed plan in the manifest so safe resume reuses it. A new campaign gets new seeds. Pairing benchmark inputs does not imply identical outcomes from agents whose randomness is not controllable.

## 4. Single-JVM campaign design

After refactoring, the campaign matrix has **one runtime process per point**. Only the number of logical Trial slots varies. There is no sharded-JVM, per-process slot, process-per-worker, or isolated-process benchmark dimension.

The intended slot ladder is 1, 2, 4, and 8, but a slot count is included only after the runtime, host, workload and memory-admission policy support it. Begin with one slot for correctness; certify two slots; then test four and eight slots with the same safety and isolation gates. An uncertified workload stays exclusive in the same JVM, which means one active Trial, not another process.

### Fixed-work

Every slot count executes the same number of Trial IDs with the same per-Trial seeds, game source/configuration hash, agent settings and execution limits. Use this mode for completion-time comparisons. Report:

- measurement-window completion time and throughput;
- full end-to-end time including runtime startup and preparation;
- paired speedup relative to the one-slot baseline;
- p50/p95/p99 Trial execution latency;
- warm-up and setup duration separately.

### Saturation

Each slot count receives a fixed amount of work per slot, so total work increases with slot count. Use this mode for sustained throughput, queueing, resource pressure, GC, slot occupancy and scaling efficiency. Report throughput multipliers and scaling efficiency relative to the one-slot baseline. Do not label saturation throughput ratios as fixed-work speedups.

Use at least five repetitions for screening. Increase repetitions when the observed performance difference is close to run-to-run variation. Keep each workload/configuration separate. Do not combine profiled and unprofiled samples.

## 5. Campaign artifacts and v1 contract

Campaign output is immutable. Use a new output directory for a new experiment; never overwrite or delete previous attempts. Repository-local output must be covered by `.gitignore`. Manifests and report files are written atomically. A resumed point may be skipped only when the full configuration fingerprint and every required artifact validate.

The canonical internal format remains `schemaVersion: 1`. The per-Trial seed plan is part of the v1 contract. Old manifests that contain only a Simulation-level `masterSeed`, temporary schema-v2 artifacts, and older artifacts with ambiguous timing or resource fields are intentionally incompatible. Start a new campaign rather than upgrading them.

The target layout has one runtime trace, not per-process-shard files:

```text
backend-validation/<campaign-id>/
  campaign-manifest.json
  environment.json
  configuration.json
  validation.json
  summary.json
  summary.csv
  runs/<workload>/<slot-count>/<repetition>/
    run.json
    trials.csv
    warmup/trials.csv
    resources-50ms.csv
    events/runtime-<generation>.jsonl
    logs/coordinator.log
    logs/runtime.stdout.log
    logs/runtime.stderr.log
    logs/gc-runtime.log
    snapshots/<runtime-generation>-<phase>.json
    profiles/                       # separate diagnostic campaigns only
```

The campaign manifest records configuration/source/build hashes, expected points, per-point status and attempts, artifact paths/hashes, timestamps, and the random per-Trial seed plans. `validation.json` records invariants, counts, errors, missing/partial artifacts, trace validation, and `eligibleForAnalysis`. Incomplete campaigns are never success-labelled or eligible for analysis.

## 6. Timing, concurrency and resource metrics

All duration fields include their unit in the name. Do not mix Ludii playback time with end-to-end runtime execution time.

| Measurement | Canonical field/unit | Meaning |
| --- | --- | --- |
| Runtime execution | `runtimeExecutionDurationNanoseconds` | JVM monotonic interval from `execution_started` to the terminal execution event; excludes Rust admission and result persistence |
| Ludii playback | `playbackDurationMilliseconds` | Duration derived from the persisted Ludii Trial/playback result |
| Resource timeline | `elapsedNanoseconds` | Monotonic offset from the resource-sampling origin |
| Coordinator occupancy | `activeTrialNanoseconds` / `measurementDurationNanoseconds` | Derived from monotonic dispatch-to-slot-release intervals, clipped to the measurement window |
| GC pauses | `gcPauseDurationNanoseconds` or an explicitly named unit | Parsed from the raw JVM GC log with locale-tolerant decimal handling; cross-check against JVM GC counter deltas |

The JVM runtime trace is authoritative for Trial execution duration and same-JVM overlap. Rust coordinator events are authoritative for global slot/lease occupancy and persistence ordering. Do not infer concurrency from 50 ms resource samples: short Trials can occur entirely between samples. Compute maximum overlap from event intervals and mean occupancy as active-Trial nanoseconds divided by measurement-window nanoseconds.

Resource snapshots record process roles (`simulation-runtime`, `build-tool`, `validation-harness`, `other`), per-process RSS/CPU, process-tree totals, cgroup memory/CPU counters, JVM heap/non-heap/pool/GC/class/thread data, and sample completeness. Build/compiler/linker processes must not be attributed to the Ludii runtime. Process-tree RSS/CPU peaks use only complete samples; keep counts of complete and incomplete samples and preserve cgroup observations separately.

A Trial CSV row must contain a positive runtime execution duration for every completed Trial, including warm-up Trials. Warm-up and measured Trial CSVs may live in separate folders, but both must derive durations from the same runtime event-trace root if they share a runtime. The validator must verify each persisted duration against the matching authoritative runtime event interval.

## 7. Machine settings and resource policy

The existing machine-settings feature exposes one persisted global Trial-slot preference (`all_available` or a positive `limited` value), a startup capability snapshot, and live Usage information. Preferences live in Tauri Store, not SQLite. The Performance section is for desired/effective slot capacity and read-only machine facts; the Usage section is for live resource and slot activity. Do not imply that the slot preference enforces CPU percentage, CPU affinity, or an OS memory limit.

The current Tauri machine API exposes `get_machine_settings` and `update_trial_slot_preference`. Runtime `CapabilitiesOfMachine` is not exported directly: `CapabilitiesOfMachineForSettings` projects counts as `u32` and memory byte totals as decimal strings, preserving exact values across the frontend boundary. `MemoryAdmissionForMachineSettings` likewise serializes every byte count as a decimal string and includes the memory source, heap source, heap/native envelope, per-additional-slot estimate, system/application reserve, usable budget, and memory-supported slot capacity. The frontend validates the complete command response with its Zod schema. The Tauri Store persists the `trialSlots` preference in `machine-settings.json`; SQLite remains the source of durable Simulation/Trial data. The current Performance section lives at `client/src/routes/settings/-sections/section-of-performance.tsx`, and live Usage at `client/src/routes/simulations/-sections/section-of-usage.tsx`. The machine commands and projections live under `client/src-tauri/src/features/machine/`; the resource detector and JVM admission code live under `client/src-tauri/src/infrastructure/`.

The single-runtime memory plan includes one configured JVM heap plus a native/JVM allowance and OS/application headroom. It computes a memory-supported Trial-slot ceiling as one runtime envelope plus the marginal budget for each additional slot. The current marginal estimate is deliberately one full runtime envelope per additional slot until workload profiling establishes a smaller safe value. The final startup capacity is clamped by the saved preference, process-available CPU parallelism, memory-supported capacity, and workload certification; certification currently limits execution to one Trial slot. Unknown memory sources use the conservative one-slot fallback. Adaptive admission preserves the OS/application reserve in live samples and applies the per-slot budget only to additional Trials because the running JVM's baseline use is already reflected in free memory. It reduces new dispatch after confirmed pressure and restores one slot only after a healthy hysteresis window. It does not preempt in-flight Trials. The Settings Performance section makes the estimate and its source visible. This is an application admission policy, not an OS-enforced RSS limit; cgroups remain the kernel containment boundary. Do not set `-Xmx` equal to `memory.max`.

### Planned larger benchmark environment

The next final benchmark environment should target:

- cgroup hard memory limit: **16 GiB**;
- `memory.high`: **14 GiB**;
- **8 logical CPU cores** available to the campaign;
- CPU quota no greater than **800%** when a quota is used;
- slot ladder: 1, 2, 4, and 8 within the single JVM.

A CPU quota of 800% caps aggregate CPU time but does not pin the process to eight distinct cores. Record and verify the effective cpuset/available parallelism as well as `cpu.max`; use a cpuset when exact core selection is required. Record `memory.max`, `memory.high`, `memory.current`, `memory.peak`, `memory.events`, `cpu.max`, `cpu.stat`, effective CPUs, kernel/systemd/JDK versions, Ludii JAR hash, JVM arguments, and cgroup path.

Do not choose the final JVM heap in advance of the Connect Four UCT memory profile. Reserve space for Rust/Tauri, metaspace, code cache, thread stacks, direct buffers, GC/native structures and filesystem cache. Use an RSS abort threshold materially below `memory.max` and a separate CPU-throttling delta threshold. Stop dispatch, drain when safe, preserve artifacts and record the abort reason when a threshold is breached; never depend on the OOM killer as the normal stop mechanism.

For the user's Fedora fish shell, a bounded transient scope can be created with fish-native syntax (verify the cgroup files from inside the scope before running a campaign):

```fish
set -l unit (string join '' 'volvelle-benchmark-' (date +%s) '.scope')
systemd-run --user --scope \
    --unit="$unit" \
    -p MemoryHigh=14G \
    -p MemoryMax=16G \
    -p CPUQuota=800% \
    fish
```

`CPUQuota` is a limit, not a reservation. Do not set deprecated `CPUAccounting` solely to obtain `cpu.stat`; verify that the cgroup v2 CPU controller and `cpu.stat` are available. If the required controllers are not delegated, stop and fix the scope configuration rather than writing cgroup files manually or weakening campaign preflight.

## 8. Profiling, stress and fault acceptance

Run JFR, Native Memory Tracking, thread-allocation recording, and other intrusive profiles in separate campaigns. Record profiling mode in the manifest; never combine profiled observations with the unprofiled performance sample population.

Automate controlled tests for:

- success, Trial failure, cooperative cancellation, timeout, duplicate request IDs and slot over-capacity;
- persistence before slot release and exactly-once slot release;
- inspection/compile exclusive-gate acquisition, drain, admission closure and starvation prevention;
- runtime process exit during one or several in-flight requests, lost RPC connection, clean restart and no automatic Trial retry;
- pause, resume, shutdown, database recovery and packaged application termination;
- cgroup v1/v2, finite/unknown memory limits, ancestor limits, missing controller data, CPU throttling, incomplete process-tree samples and abort thresholds;
- UCT search-tree/agent cleanup, nested thread count, slot isolation, cancellation checkpoints and memory growth.

Use deterministic fault injection or a bounded test scope. Do not use uncontrolled host-wide OOM as a test technique.

## 9. Final acceptance order

No new performance or saturation campaigns should run until the planned architecture refactor is complete. The order is:

1. One Kotlin runtime process serves inspection, compilation, agent discovery and Trial execution through one JSON-RPC connection.
2. Rust owns one lazy runtime supervisor, one runtime generation, one memory reservation and one bounded slot allocator. All shard/process-capacity/isolated-process code and contracts are removed.
3. The exclusive inspection gate, Trial concurrency, persistence-before-release, crash handling, pause/drain, shutdown and recovery tests pass.
4. The Connect Four 2D fixture and exact UCT agent/configuration are reviewed and fingerprinted; one-slot correctness and multi-slot isolation tests pass.
5. The complete frontend, Rust, Kotlin and packaged acceptance suites pass with all contracts at v1.
6. Run unprofiled fixed-work and saturation campaigns for Tic-Tac-Toe control and Connect Four UCT at supported slot counts, first in the 16 GiB / 8-vCPU environment.
7. Run separate JFR/NMT diagnostics, then fault/lifecycle campaigns, and publish the final performance and runtime-certification report. The single-JVM topology decision is frozen in Phase 0; benchmark results qualify supported slot capacities and workload policies rather than reopening process topology.

The historical process-per-worker baseline is superseded. Preserve any existing campaign archives as external historical evidence, but do not keep separate legacy plan or baseline documents in this repository. The generated campaign artifacts and this document are the source for future benchmark conclusions.
