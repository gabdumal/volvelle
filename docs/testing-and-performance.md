# Testing and performance

This document is the single reference for validation requirements, workload certification, benchmark artifacts, machine-resource policy, profiling, and performance acceptance. Volvelle uses one Ludii JVM with bounded Trial slots. The Kotlin runtime serves inspection, compilation, agent discovery, and Trial execution through one application and one admission gate. Rust owns one lazy runtime supervisor, one child-process generation at a time, one RPC peer, and one global Trial-slot allocator. Persistence, traces, and campaign artifacts use `runtimeInstanceId` and `slotIndex`; every campaign point declares `runtimeProcessCount: 1`. The implementation is present, but the complete acceptance checks and a suitable benchmark environment are still required before a performance campaign can run.

The campaign, per-Trial CSV, validation-report, and analysis-report artifacts use **`schemaVersion: 1`** during active development. The label is descriptive only: readers validate the fields and invariants they consume and do not gate acceptance on the version label. The same v1 label is used by the application SQLite schema and Tauri command contracts.

The single-runtime provenance contract remains `runtimeInstanceId` plus `slotIndex`, with `runtimeProcessCount: 1` per campaign point. Reset disposable pre-release data when its shape changes. The validator enforces the current single-runtime and per-Trial seed invariants directly; `schemaVersion` is not a compatibility switch.

## 1. Validation requirements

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

The canonical workload catalogue is a declarative benchmark matrix, not a list of independently handwritten game-specific tests. It contains eight profiles: Tic-Tac-Toe and Connect Four, each with the four ordered player assignments Random/Random, Random/UCT, UCT/Random, and UCT/UCT. Each profile pins the source fingerprint, selected Option–Item values, turn limit, exact registered agent names, UCT limits where applicable, Ludii JAR fingerprint, and agent-randomness caveats. The checked-in catalogue marks all eight profiles `status=verified` for bounded same-JVM correctness admission. This profile status is not a throughput or scaling approval: the Rust coordinator applies each profile's declared `maximumConcurrentTrials`. The benchmark ladder is configured independently as 1, 2, 4, and 8 slots; matrix expansion omits points above a profile's verified ceiling. Any source, option, turn-limit, Ludii-version, player mapping, agent-name, or agent-configuration mismatch fails closed to exclusive execution.

### Two-game workload matrix: Tic-Tac-Toe and Connect Four

**Connect Four configuration is fixed to `Modelisation/1D`.** Every Connect Four profile explicitly selects `{ "nameOfOption": "Modelisation", "nameOfItem": "1D" }`. Do not substitute the two-dimensional representation. The source fixture is `ludii-service/modules/test-fixtures/src/main/resources/games/Connect Four.lud`, byte-identical to the Ludii 1.3.14 distribution member `lud/board/space/line/Connect Four.lud`, with SHA-256 `669e3f30ad650e5e60b8d7008f73c5f4f9200f77f176de9ab67d281104af2d72`. It allows 21 turns per player. Tic-Tac-Toe uses the pinned source hash `1f830055ae5e7b15205c10a8224202046c2b7c9c7a69023cf7bfc18e2cac30ab`, a five-turn per-player limit, and a ten-step playout bound. The extra step accounts for Ludii's forced Pass when a full Tic-Tac-Toe board has no winning line; this bounded outcome is recorded as `truncated` rather than incorrectly treated as a completed draw. Both game fixtures are deterministic; the persisted Trial seed is applied to the initial Ludii Context RNG, not to private agent randomness.

The catalogue uses the exact Ludii registered names `Random` and `UCT`. Each Random assignment uses inspected defaults (1.0 seconds, unlimited iterations/depth, zero leniency) by leaving optional overrides unset. UCT uses one internal MCTS thread, UCB1 with exploration constant √2, `RandomPlayout(200)`, `MonteCarloBackprop`, `RobustChild`, and tree reuse. Its per-move budgets are 64 iterations / 2.0 seconds for Tic-Tac-Toe and 128 iterations / 5.0 seconds for Connect Four; the first reached stop condition ends search. Both registered agents use randomness outside the persisted Context RNG (`ThreadLocalRandom` for Random and MCTS playout), so agent decision replay is not guaranteed.

**One catalogue drives all acceptance permutations.** The canonical source is `scripts/backend-validation/workload-catalogue.json`, packaged as a Kotlin service resource and consumed by the Rust admission gate and Python campaign runner. `ProfilesOfLudiiWorkloads` parses that catalogue; it does not maintain another copy of game hashes, Option selections, turn bounds, UCT limits, or agent assignments. Kotlin production-executor tests iterate all eight exact profiles for one-slot correctness and two-Trial same-JVM overlap. They assert valid completed or turn-limit-truncated outcomes, outcome/turn/move/decision metrics, distinct mutable Game/Context/Trial/RNG instances, separate MCTS instances and search roots, one internal thread per MCTS, and executor termination after cleanup. Drift tests reject changed source bytes, a Connect Four `Modelisation/2D` selection, changed turn limits, noncanonical player-slot mapping, and noncanonical UCT limits. Rust independently applies the same source-hash, Option–Item, turn-limit, player/slot mapping, agent-name, and agent-configuration gate before dispatching a Simulation with more than one effective slot.

The production-path suite also runs two concurrent copies of every profile with an injected post-decision failure in one Trial and requires the sibling to remain non-failed (naturally completed or validly turn-limit-truncated) without sharing state or leaking MCTS executors. A separate eight-way Tic-Tac-Toe Random/Random test verifies independent Game, Context, Trial, RNG, agent and execution-thread state inside one JVM. Cancellation isolation is exercised for every UCT-containing matchup across both games: one Trial is cancelled while its sibling must remain non-failed, and all acquired MCTS executors must terminate. Generic simulation-service tests remain as separate scheduler/lifecycle coverage. The Kotlin runtime accepts the Rust-resolved positive slot count. Rust resolves the machine-wide pool from preference, CPU and memory, then applies an exact verified workload-profile ceiling: eight for Tic-Tac-Toe Random/Random and two for each of the other seven profiles. The campaign runner now supports the configured 1/2/4/8 ladder and emits only points within each profile's declared ceiling. Each benchmark point still uses one JVM; UCT's internal MCTS thread count remains a separate parallelism dimension and stays at one for this campaign.

**Four- and eight-slot performance is not yet approved.** The benchmark driver and matrix now accept the 1/2/4/8 ladder, but matrix expansion respects each workload's verified ceiling: only Tic-Tac-Toe Random/Random currently produces four- and eight-slot points; the other seven profiles remain capped at two. Correctness admission is not throughput evidence. The complete Kotlin `ktlintCheck`, `detekt`, and `test` suite on JDK 25, Rust and frontend checks, runtime-integration and packaged-acceptance checks, plus controlled resource/performance runs are still required before making scaling claims. Do not raise a profile's concurrency ceiling based only on available CPU count.

## 3. Per-Trial seed contract

Every logical Trial receives a fresh signed 64-bit seed from the operating system's cryptographically secure random source. The seed is not derived from a Simulation master seed, Trial number, ID, game source, runtime instance, slot, thread, coroutine, clock, or execution order.

Persist the seed before dispatch, enforce uniqueness within one Simulation, and prohibit updates after insertion. The same numeric seed may appear in a different Simulation. The Kotlin runtime must apply the exact persisted seed to the initial Ludii Context RNG and emit evidence of the applied value.

This contract seeds the game Context RNG; it does not promise deterministic replay or seed every agent's private random source. For example, Ludii's built-in Random agent uses `ThreadLocalRandom`, which is not controlled by Volvelle's Trial seed. Record such limitations explicitly.

For fixed-work comparisons, the harness creates a fresh CSPRNG seed plan and reuses the same Trial seed list across the compared slot counts within a workload/repetition. Store the seed plan in the manifest so safe resume reuses it. A new campaign gets new seeds. Pairing benchmark inputs does not imply identical outcomes from agents whose randomness is not controllable.

## 4. Single-JVM campaign design

The campaign matrix uses **one runtime process per point** and varies the number of logical Trial slots.

The benchmark slot ladder is configured as 1, 2, 4, and 8. The campaign runner filters this ladder against each workload's verified `maximumConcurrentTrials`: Tic-Tac-Toe Random/Random can be measured through eight slots, while the other seven profiles currently produce one- and two-slot points only. The Rust backend-validation driver accepts any positive slot count but also checks that the requested count does not exceed the profile ceiling carried in its run configuration; the production coordinator independently enforces the embedded canonical workload profile. All points still use one JVM. An unknown, unverified, or mismatched workload stays exclusive in the same JVM, which means one active Trial, not another process.

### Fixed-work

Every slot count executes the same number of Trial IDs with the same per-Trial seeds, game source/configuration hash, agent settings and execution limits. Use this mode for completion-time comparisons. Report:

- measurement-window completion time and throughput;
- full end-to-end time including runtime startup and preparation;
- paired speedup relative to the one-slot baseline;
- p50/p95/p99 Trial execution latency;
- warm-up and setup duration separately.

### Saturation

Each slot count receives a fixed amount of work per slot, so total work increases with slot count. Use this mode for sustained throughput, queueing, resource pressure, GC, slot occupancy and scaling efficiency. Report throughput multipliers and scaling efficiency relative to the one-slot baseline. Do not label saturation throughput ratios as fixed-work speedups.

Use at least five repetitions for screening. Increase repetitions when the observed performance difference is close to run-to-run variation. Keep each workload/configuration separate. Do not combine profiled and unprofiled samples. The runner validates the complete canonical workload catalogue before applying `--workloads` filters; a campaign may therefore contain a selected subset for screening. Its persisted configuration is fingerprint-checked and validated against that selected scope, and the analysis report must retain the corresponding workload-scope limitation.

## 5. Campaign artifacts and v1 label

Campaign output is immutable. Use a new output directory for a new experiment; never overwrite or delete previous attempts. Repository-local output must be covered by `.gitignore`. Manifests and report files are written atomically. A resumed point may be skipped only when the full configuration fingerprint and every required artifact validate.

The canonical campaign and result artifacts emit `schemaVersion: 1`. The required gameplay and agent-cost columns are defined below. The per-Trial seed plan is part of the campaign manifest. During active development, validators check these required fields directly and do not reject files based on the schema label.

Each campaign point records runtime events in one trace file:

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
    snapshots/<runtime-generation>-<sample>.json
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
| Agent identity | `agent1Name`, `agent2Name` | Exact registered agent assigned to player 1 and player 2; the validator checks these names against the workload profile. |
| Outcome | `terminationReason`, `winnerPlayer`, `endType`, `player1Rank`, `player2Rank` | Terminal condition, winning player when unique, Ludii end type, and per-player rank. Winner/rank values may be empty for draws, truncated games, or results without a ranking. |
| Game progression | `countOfSetupMoves`, `countOfPlayoutMoves`, `player1Turns`, `player2Turns` | Separates setup work from actual playout and captures turns per player. The validator checks playout moves and each player's turns against the workload's declared bounds. |
| Agent decision cost | `agent1DecisionCount`, `agent2DecisionCount`, `agent1ThinkingTimeMilliseconds`, `agent2ThinkingTimeMilliseconds`, plus totals | Per-player agent decisions and cumulative time spent inside the agent selection calls. These are agent-side costs, not end-to-end Trial latency. Analysis attributes wins, ranks, decision counts and thinking time to agent names. Win-rate appearances and ranks include only naturally ended games; truncated executions are excluded from outcome denominators but remain included in decision-cost summaries. Failed attempts are excluded from both game outcomes and completed-execution decision-cost summaries. |
| GC pauses | `gcPauseDurationNanoseconds` or an explicitly named unit | Parsed from the raw JVM GC log with locale-tolerant decimal handling; cross-check against JVM GC counter deltas |

The JVM runtime trace is authoritative for Trial execution duration and same-JVM overlap. Rust coordinator events are authoritative for global slot/lease occupancy and persistence ordering. Do not infer concurrency from 50 ms resource samples: short Trials can occur entirely between samples. Compute maximum overlap from event intervals and mean occupancy as active-Trial nanoseconds divided by measurement-window nanoseconds.

Resource snapshots record process roles (`simulation-runtime`, `build-tool`, `validation-harness`, `other`), per-process RSS/CPU, process-tree totals, cgroup memory/CPU counters, JVM heap/non-heap/pool/GC/class/thread data, and sample completeness. Build/compiler/linker processes must not be attributed to the Ludii runtime. Process-tree RSS/CPU peaks use only complete samples; keep counts of complete and incomplete samples and preserve cgroup observations separately.

A Trial CSV row must contain a positive runtime execution duration for every completed Trial, including warm-up Trials. Warm-up and measured Trial CSVs may live in separate folders, but both must derive durations from the same runtime event-trace root if they share a runtime. The validator must verify each persisted duration against the matching authoritative runtime event interval.

## 7. Machine settings and resource policy

The existing machine-settings feature exposes one persisted global Trial-slot preference (`all_available` or a positive `limited` value), a startup capability snapshot, and live Usage information. Preferences live in Tauri Store, not SQLite. The Performance section is for desired/effective slot capacity and read-only machine facts; the Usage section is for live resource and slot activity. Do not imply that the slot preference enforces CPU percentage, CPU affinity, or an OS memory limit.

The current Tauri machine API exposes `get_machine_settings` and `update_trial_slot_preference`. Runtime `CapabilitiesOfMachine` is not exported directly: `CapabilitiesOfMachineForSettings` projects counts as `u32` and memory byte totals as decimal strings, preserving exact values across the frontend boundary. `MemoryAdmissionForMachineSettings` likewise serializes every byte count as a decimal string and includes the memory source, heap source, heap/native envelope, per-additional-slot estimate, system/application reserve, usable budget, and memory-supported slot capacity. The frontend validates the complete command response with its Zod schema. The Tauri Store persists the `trialSlots` preference in `machine-settings.json`; SQLite remains the source of durable Simulation/Trial data. The current Performance section lives at `client/src/routes/settings/-sections/section-of-performance.tsx`, and live Usage at `client/src/routes/simulations/-sections/section-of-usage.tsx`. The machine commands and projections live under `client/src-tauri/src/features/machine/`; the resource detector and JVM admission code live under `client/src-tauri/src/infrastructure/`.

The single-runtime memory plan includes one configured JVM heap plus a native/JVM allowance and OS/application headroom. It computes a memory-supported Trial-slot ceiling as one runtime envelope plus the marginal budget for each additional slot. The current marginal estimate is deliberately one full runtime envelope per additional slot until workload profiling establishes a smaller safe value. Campaign preflight applies the same conservative model: one base JVM envelope, one marginal envelope for each additional Trial slot, then the application reserve and minimum free-memory requirement. The global startup capacity is clamped by the saved preference, process-available CPU parallelism, memory-supported capacity, and Kotlin's signed capacity representation. The campaign separately requires its configured minimum CPU parallelism before launching any comparison. Exact verified workload limits are applied separately by the Simulation dispatcher and never expand this resource-backed pool. Unknown memory sources use the conservative one-slot fallback. Adaptive admission preserves the OS/application reserve in live samples and applies the per-slot budget only to additional Trials because the running JVM's baseline use is already reflected in free memory. It reduces new dispatch after confirmed pressure and restores one slot only after a healthy hysteresis window. It does not preempt in-flight Trials. The Settings Performance section makes the estimate and its source visible. This is an application admission policy, not an OS-enforced RSS limit; cgroups remain the kernel containment boundary. Do not set `-Xmx` equal to `memory.max`.

### Benchmark environment

The recommended environment for the initial benchmark campaigns is:

- cgroup hard memory limit: **24 GiB**;
- `memory.high`: **21 GiB**;
- **8 available CPU cores**, enforced by the campaign's configurable `resources.minimumCpuParallelismCores` preflight;
- CPU quota no greater than **800%** when a quota is used;
- configured benchmark ladder: **1, 2, 4, and 8** Trial slots, filtered by each workload's verified concurrency ceiling; the 4- and 8-slot points currently apply only to Tic-Tac-Toe Random/Random.

A CPU quota of 800% caps aggregate CPU time but does not pin the process to eight distinct cores. The campaign requires the configured minimum CPU parallelism and estimates it from process affinity and the visible cgroup CPU quota; manually verify parent cgroup quotas and the effective cpuset because a leaf estimate cannot prove that no ancestor imposes a tighter limit. Use a cpuset when exact core selection is required. Record `memory.max`, `memory.high`, `memory.current`, `memory.peak`, `memory.events`, `cpu.max`, `cpu.stat`, effective CPUs, kernel/systemd/JDK versions, Ludii JAR hash, JVM arguments, and cgroup path.

Do not choose the final JVM heap in advance of the Connect Four UCT memory profile. Reserve space for Rust/Tauri, metaspace, code cache, thread stacks, direct buffers, GC/native structures and filesystem cache. Use an RSS abort threshold materially below `memory.max` and a separate CPU-throttling delta threshold. Stop dispatch, drain when safe, preserve artifacts and record the abort reason when a threshold is breached; never depend on the OOM killer as the normal stop mechanism.

For the user's Fedora fish shell, a bounded transient scope can be created with fish-native syntax (verify the cgroup files from inside the scope before running a campaign):

```fish
set -l unit (string join '' 'volvelle-benchmark-' (date +%s) '.scope')
systemd-run --user --scope \
    --unit="$unit" \
    -p MemoryHigh=21G \
    -p MemoryMax=24G \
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

## 9. Benchmark go/no-go

Do not launch a fixed-work or saturation campaign until every condition below is satisfied:

- The frontend checks (`pnpm check`, `pnpm test`, `pnpm build`) pass.
- The Rust checks (`cargo fmt --check`, `cargo check`, Clippy with `-D warnings`, and `cargo test --all-features`) pass.
- The Kotlin `ktlintCheck`, `detekt`, and `test` tasks pass with JDK 25 or newer.
- The production coordinator-to-runtime integration and packaged lifecycle checks pass, including one-slot correctness, two-slot same-JVM isolation, failure/cancellation isolation, graceful shutdown, and restart behavior.
- Each of the eight catalogue profiles has a reviewed source/configuration fingerprint and is explicitly marked `verified` only after the checks above pass.
- The runtime benchmark driver uses one JVM per campaign point; requested slot counts are positive and cannot exceed the exact workload profile's verified `maximumConcurrentTrials` ceiling. The configured 1/2/4/8 ladder is filtered against that ceiling.
- The environment has sufficient memory and CPU headroom, a finite cgroup memory limit, and explicit non-zero RSS and CPU-throttling abort thresholds for saturation.
- The Ludii JAR hash matches the catalogue, and the run manifest captures the JDK, OS/kernel, cgroup settings, JVM arguments, source/configuration hashes, and per-Trial seed plan.

Start with unprofiled fixed-work and saturation runs for every matrix point admitted by the exact profile ceiling. Keep JFR/Native Memory Tracking diagnostics in separate campaigns. Review trace invariants, resource samples, memory admission, fault behavior, and per-workload regressions before describing a slot capacity as supported. Publish the campaign manifest, validation report, summary, and analysis with every benchmark conclusion.
