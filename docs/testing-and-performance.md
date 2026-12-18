# Testing and performance

This document describes benchmark tooling, workload metadata, campaign artifacts, profiling, and performance acceptance. It is intentionally separate from engine configuration and runtime admission. Volvelle's production engine uses generic Rust-owned resource defaults and live hardware memory safety; it does not load this document's workload catalogue, benchmark policy, or calibration artifacts. Benchmark campaigns invoke the production runtime through its public path and measure it, but do not configure it. Any change to an engine default requires a separate operator action through the engine's generic environment variables. Volvelle uses one Ludii JVM with bounded Trial slots. The Kotlin runtime serves inspection, compilation, agent discovery, and Trial execution through one application and one admission gate. Rust owns one lazy runtime supervisor, one child-process generation at a time, one RPC peer, and one global Trial-slot allocator. Persistence, traces, and campaign artifacts use `runtimeInstanceId` and `slotIndex`; every campaign point declares `runtimeProcessCount: 1`.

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
- one-slot correctness and multi-slot isolation evidence to document tested coverage and to support benchmark claims. These records do not gate normal application concurrency.

The canonical workload catalogue is a declarative benchmark matrix, not a list of independently handwritten game-specific tests. It contains eight profiles: Tic-Tac-Toe and Connect Four, each with the four ordered player assignments Random/Random, Random/UCT, UCT/Random, and UCT/UCT. Each profile pins the source fingerprint, selected Option–Item values, turn limit, exact registered agent names, UCT limits where applicable, Ludii JAR fingerprint, and agent-randomness caveats. The catalogue retains the tested eight-slot profile ceiling and separate 16-slot certification candidate as benchmark metadata. The matrix's candidate ladder is 1, 2, 4, 8, 12, and 16 slots. Fixed-work and sustained campaign points are filtered against the exact benchmark profile and search-profile metadata so results have explicit provenance. Promote benchmark claims only after the corresponding real-Trial evidence passes. A verified correctness profile is not throughput, memory-safety, or scaling approval. Any source, option, turn-limit, Ludii-version, player mapping, agent-name, or agent-configuration mismatch makes a campaign point ineligible for that profile. The two UCT/UCT workload records also expose `approvedUctSearchProfiles`, an empty-by-default allowlist of exact deeper time/iteration/depth settings for saturation experiments. All of these limits are enforced exclusively by the benchmark runner. They are neither linked into nor consulted by the production engine.

### Two-game workload matrix: Tic-Tac-Toe and Connect Four

**Connect Four configuration is fixed to `Modelisation/1D`.** Every Connect Four profile explicitly selects `{ "nameOfOption": "Modelisation", "nameOfItem": "1D" }`. Do not substitute the two-dimensional representation. The source fixture is `ludii-service/modules/test-fixtures/src/main/resources/games/Connect Four.lud`, byte-identical to the Ludii 1.3.14 distribution member `lud/board/space/line/Connect Four.lud`, with SHA-256 `669e3f30ad650e5e60b8d7008f73c5f4f9200f77f176de9ab67d281104af2d72`. It allows 21 turns per player. Tic-Tac-Toe uses the pinned source hash `1f830055ae5e7b15205c10a8224202046c2b7c9c7a69023cf7bfc18e2cac30ab`, a five-turn per-player limit, and a ten-step playout bound. The extra step accounts for Ludii's forced Pass when a full Tic-Tac-Toe board has no winning line; this bounded outcome is recorded as `truncated` rather than incorrectly treated as a completed draw. Both game fixtures are deterministic; the persisted Trial seed is applied to the initial Ludii Context RNG, not to private agent randomness.

The catalogue uses the exact Ludii registered names `Random` and `UCT`. Each Random assignment uses inspected defaults (1.0 seconds, unlimited iterations/depth, zero leniency) by leaving optional overrides unset. UCT uses one internal MCTS thread, UCB1 with exploration constant √2, `RandomPlayout(200)`, `MonteCarloBackprop`, `RobustChild`, and tree reuse. Its per-move budgets are 64 iterations / 2.0 seconds for Tic-Tac-Toe and 128 iterations / 5.0 seconds for Connect Four; the first reached stop condition ends search. Both registered agents use randomness outside the persisted Context RNG (`ThreadLocalRandom` for Random and MCTS playout), so agent decision replay is not guaranteed.

**One catalogue defines the benchmark matrix.** The canonical source is `scripts/backend-validation/workload-catalogue.json`. It is consumed by the Python campaign runner and loaded by Kotlin benchmark tests from the test classpath only. Gradle places it in `processTestResources`, not `processResources`; consequently the production service JAR and installed runtime distribution do not contain it. Rust references to the catalogue are confined to `#[cfg(test)]` test modules. The campaign runner hashes every installed runtime JAR as an opaque artifact to identify the build, without opening JARs to look for benchmark resources. Changing the catalogue therefore does not require rebuilding or restaging the production runtime. The Kotlin same-JVM certification matrix is benchmark test code over the exact fixture profiles. It asserts valid completed or turn-limit-truncated outcomes, outcome/turn/move/decision metrics, distinct mutable Game/Context/Trial/RNG instances, separate MCTS instances and search roots, one internal thread per MCTS, slot reuse, exactly-once release trace events, and executor termination after cleanup. The 16-slot value remains a candidate benchmark claim until those tests pass. Drift tests reject changed source bytes, a Connect Four `Modelisation/2D` selection, changed turn limits, noncanonical player-slot mapping, and noncanonical UCT limits when constructing campaign results. None of these benchmark checks, identities, or limits are linked into production runtime admission.

The production-path suite runs two concurrent copies of every profile with an injected post-decision failure in one Trial and requires the sibling to remain non-failed without sharing state or leaking MCTS executors. The generic 4/8/12/16 overlap matrix exercises every profile, independent Game/Context/Trial/RNG/agent/thread state, slot reuse, exactly-once release trace events, and one internal thread per UCT MCTS. Dedicated simultaneous-failure and recovery cases run at 8, 12, and 16 slots. Cancellation isolation runs at those same capacities for every UCT-containing matchup across both games; cancelling one request must not cancel its siblings, each request must release its slot exactly once, and every acquired MCTS executor must terminate. The simulation-service shutdown test drains 8, 12, and 16 accepted Trials before retiring the service. Kotlin runtime-admission FIFO tests and Rust supervisor allocator/shutdown tests also exercise 8/12/16. The Kotlin runtime accepts the Rust-resolved positive slot count. Rust resolves the machine-wide pool from hard memory admission and runtime representation only; detected CPU parallelism and CPU quota are diagnostic/performance information, not Trial-slot limits. There is no fixed four/eight-slot global policy cap. The normal application dispatcher is not capped by the exact verified workload profile; it uses the global resource-admitted pool. The benchmark matrix still limits points to the declared campaign profile ceiling until new evidence is recorded. Each benchmark point uses one JVM; UCT's internal MCTS thread count remains one for this campaign.

**Benchmark performance is not yet characterized.** The catalogue profiles are eligible for the declared correctness and benchmark matrix, but correctness coverage is not throughput or memory-safety evidence. This does not restrict normal desktop execution: the application uses the global resource-admitted pool regardless of whether a workload appears in the matrix. The production engine uses its own generic per-additional-Trial memory default (1 GiB unless explicitly configured by the operator), together with the shared JVM envelope, OS/application reserve, live memory headroom, and runtime representation limit. Benchmark calibration is external evidence for the benchmark workloads only; it does not alter the engine default or application capacity. CPU measurements and benchmark results remain advisory to application admission. The complete Kotlin `ktlintCheck`, `detekt`, and `test` suite on JDK 25, Rust and frontend checks, runtime-integration and packaged-acceptance checks, memory calibration, and controlled resource/performance runs are required before making benchmark scaling claims. These benchmark gates govern claims about performance, not whether a valid workload may run in the desktop application.

## 3. Per-Trial seed contract

Every logical Trial receives a fresh signed 64-bit seed from the operating system's cryptographically secure random source. The seed is not derived from a Simulation master seed, Trial number, ID, game source, runtime instance, slot, thread, coroutine, clock, or execution order.

Persist the seed as per-Trial input metadata before dispatch, enforce uniqueness within one Simulation, and prohibit updates after insertion. The same numeric seed may appear in a different Simulation. The runtime may record the seed it supplies to Ludii's initial Context RNG, but this is diagnostic provenance only. Campaign validation reports missing, unexpected, or differing seed events as warnings; none of these conditions blocks throughput/latency analysis.

Volvelle does **not** promise deterministic replay. A game Context seed does not control agent-private randomness, search implementation details, JVM scheduling, or concurrent interleavings. For example, Ludii's built-in Random agent uses `ThreadLocalRandom`, which is not controlled by Volvelle's Trial seed. Treat seeds as metadata describing an intended initial condition, not as a reproducibility contract or a prerequisite for accepting performance measurements.

For fixed-work comparisons, the harness can reuse the same Trial seed list across slot counts as a pairing aid. This reduces one source of input variation but does not make UCT/MCTS outcomes or execution paths identical. Campaign acceptance is based on successful Trial outcomes, measurement-window completion, remaining saturation backlog, valid runtime/resource telemetry, and absence of execution/resource safety violations—not exact seed replay.

## 4. Single-JVM campaign design

The campaign matrix uses **one runtime process per point** and varies the number of logical Trial slots.

The candidate benchmark Trial-slot ladder is **1, 2, 4, 8, 12, and 16**. Fixed-work and saturation campaigns are filtered by benchmark-profile ceilings and, for deeper UCT/UCT saturation, by exact search-profile provenance and Milestone C benchmark evidence. These campaign eligibility rules do not alter normal desktop runtime admission. Each benchmark point uses one JVM. The Python benchmark driver checks requested counts against the profile ceiling carried in the external campaign configuration; the production coordinator independently enforces its generic memory-safety plan and does not read the campaign catalogue. The application-wide pool is bounded by the engine-owned generic memory default, live memory headroom, the OS/application reserve, and Kotlin's runtime representation limit. An optional saved user preference can lower that maximum, but CPU parallelism, CPU quota, fixed four/eight-slot policies, and workload profiles cannot lower it automatically. Benchmark calibration and preflight use a separate benchmark-only resource model; no benchmark value is consumed by the application. A workload absent from the catalogue runs under the same engine-owned admission rules as every other workload.

### Fixed-work

Every slot count executes the same number of Trial IDs with the same per-Trial seeds, game source/configuration hash, agent settings and execution limits. Use this mode for completion-time comparisons. Report:

- measurement-window completion time and throughput;
- full end-to-end time including runtime startup and preparation;
- paired speedup relative to the one-slot baseline;
- p50/p95/p99 Trial execution latency;
- warm-up and setup duration separately.

### Sustained UCT/UCT saturation

Saturation is a duration-bounded, continuously backlogged experiment, not a finite `trialsPerSlot × slots` batch. The canonical campaign preloads 16,384 measured Trial records per requested slot (16,384 / 32,768 / 65,536 / 131,072 for 1 / 2 / 4 / 8 slots), performs five warm-up Trials, then targets a 180-second steady-state measurement window. Queue depth scales with slot count so a wider execution configuration is not given the same finite work budget as a narrower one. This sizing was increased after an 8,192-Trial one-slot point exhausted its queue after 117.6 seconds, before the required 180-second window. The queue is intentionally preloaded rather than replenished during measurement so Trial creation/persistence does not contaminate throughput; a point is valid only when the measurement ends with unattempted queued Trials remaining, proving the queue did not run dry. Each slot count in a workload/repetition uses the same persisted warm-up seed list and the same measured-seed list; seed pairing controls the Trial Context seeds but does not make Ludii MCTS decisions deterministic because `RandomPlayout` uses `ThreadLocalRandom`.

A real saturation run requires `--uct-search-profile` with the actual production Simulation search budgets for every selected UCT/UCT workload. The JSON profile uses `schemaVersion: 1`, a safe `profileId`, a source description identifying the production configuration, and a `settingsByWorkload` object keyed by catalogue workload ID. Each entry declares `maxSecondsPerMove`, `maxIterationsPerMove`, and `maxSearchDepthPerMove` (use `null` when the real configuration has no explicit depth cap); time and iteration budgets must be at least the reviewed catalogue baseline and at least one must be higher. The source file name and SHA-256 are recorded in the campaign manifest and architecture report. Each workload's `approvedUctSearchProfiles` catalogue entry must contain the same `profileId` and exact settings; an external profile that is not registered identically is rejected before launch. After reviewing real production settings, add the profile to the UCT/UCT entries in `scripts/backend-validation/workload-catalogue.json`, update only the external benchmark catalogue and the benchmark test fixtures; no production runtime rebuild is required for catalogue or profile changes, and supply the external profile file. The checked-in allowlists are intentionally empty because this repository snapshot does not contain confirmed production search budgets. Do not fabricate a deep-search profile by picking arbitrary iteration/time values. Select the real intended production Simulation configuration and use `--workloads` to limit the campaign to workloads for which those settings are known. The other currently pinned MCTS characteristics (one internal thread, UCB1, √2 exploration, RandomPlayout, 200 playout moves, Monte Carlo backpropagation, RobustChild, and tree reuse) remain fingerprinted by the catalogue; update and review the catalogue first if production differs in one of these dimensions.

The runner observes the coordinator's `measurement_started` event, waits for the configured window, then writes `measurement-stop.requested`. The Rust driver records the `measurement_completed` boundary, closes admission and gracefully drains already-running Trials. It leaves unconsumed queued Trials in the paused Simulation. The exact measured duration is taken at the boundary, before drain. Throughput counts only Trials whose `slot_released` event falls inside that measured interval; Trials completed during drain contribute to total completed count but not measured throughput or measured-window execution-latency percentiles. Queue wait is measured from the `measurement_started` barrier to each Trial's `request_dispatched` event; Trials already admitted at the barrier have zero measured queue wait, and Trials first dispatched during drain are excluded. Per-repetition and aggregate reports include queue-wait p50/p95/p99 as well as runtime execution p50/p95/p99. The report separately shows total completed Trials, completed during measurement, remaining unattempted queued Trials, target/actual duration, active concurrency, runtime RSS, heap, cgroup memory and memory-pressure avg10, cgroup OOM-event deltas, host swap-in/swap-out byte deltas, CPU throttling, GC, queue wait and execution latency. Swap traffic counters are host-wide `/proc/vmstat` observations and are not attributed to the simulation process or cgroup; interpret them as system pressure context. Saturation throughput ratios are throughput multipliers and scaling efficiency relative to the one-slot baseline, not fixed-work speedups.

Any campaign that includes saturation deliberately ignores `VOLVELLE_BENCHMARK_TRIAL_SLOT_MEMORY_MIB` and charges each additional Trial the conservative full-runtime envelope. The 214 MiB calibration came from the earlier short-search workload and must not be reused as a deep-tree estimate. This may refuse a high-slot saturation point until a safe amount of memory is available; do not bypass that refusal by reusing the old calibration. The campaign preflight requires a readable finite cgroup/container memory limit, a positive complete-process-tree RSS abort threshold, a positive CPU-throttling delta threshold, and enough headroom for the threshold plus reserve. The catalogue currently sets a 4 GiB aggregate RSS abort threshold and a 60,000,000 μs cumulative throttling delta; review these values against the actual cgroup before running. An early queue exhaustion, an abort, an incomplete duration window, or an empty measured completion interval invalidates a saturation point.

A representative single-workload command (after creating a profile file from the actual production settings) is:

```sh
python3 scripts/run_backend_validation.py run \
    --config scripts/backend-validation/workload-catalogue.json \
    --workloads connect-four-1d-uct-uct \
    --uct-search-profile /path/to/approved-production-uct-profile.json \
    --slots 1,2,4,8 \
    --modes saturation \
    --repetitions 5
```

The profile's `settingsByWorkload` contains one entry for `connect-four-1d-uct-uct`, with numeric `maxSecondsPerMove` and integer `maxIterationsPerMove` values copied from the real production Simulation configuration. Do not copy an illustrative or invented budget. Once Milestone C's 12/16 evidence is executed and reviewed, update the benchmark catalogue's certification record; only then can the command request `--slots 1,2,4,8,12,16`. The catalogue is external benchmark input. Changing it does not require a production runtime rebuild.

Keep each workload/configuration separate. Do not combine profiled and unprofiled samples. The runner validates the complete canonical workload catalogue before applying `--workloads` filters; a campaign may therefore contain a selected subset for screening. Its persisted configuration and external search-profile fingerprint are validated on resume, and the analysis report must retain the corresponding workload-scope limitation.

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

Runtime trace slot accounting is append-order-sensitive. Current runtimes record `slot_released` while holding the admission lock and before making the slot reusable. For traces from older builds, a release audit event can appear after a subsequent admission because the old implementation wrote the event after dropping that lock. The validator reconciles this historical ordering only if the prior request's terminal execution event is already present before the next admission, and still requires the delayed release exactly once. A next admission before the prior terminal event remains a hard overlap error.

Resource snapshots record process roles (`simulation-runtime`, `build-tool`, `validation-harness`, `other`), per-process RSS/CPU, process-tree totals, cgroup memory/CPU counters and quota, host swap totals/free bytes, PSI memory pressure, JVM heap/non-heap/pool/GC/class/thread data, and sample completeness. Build/compiler/linker processes must not be attributed to the Ludii runtime. Process-tree RSS/CPU peaks use only complete samples; keep counts of complete and incomplete samples and preserve cgroup observations separately. When backend tracing is enabled, the Kotlin runtime samples JVM heap/non-heap, memory pools, garbage collectors, class loading, and thread metrics every 100 ms, as well as at runtime start and close. This cadence keeps short fixed-work measurement windows observable; the sampler is not created when tracing is disabled, so normal runtime execution does not pay the diagnostic sampling cost.

A Trial CSV row must contain a positive runtime execution duration for every completed Trial, including warm-up Trials. Warm-up and measured Trial CSVs may live in separate folders, but both must derive durations from the same runtime event-trace root if they share a runtime. The validator must verify each persisted duration against the matching authoritative runtime event interval.

## 7. Machine settings and resource policy
The machine-settings feature reports the startup machine-capabilities snapshot, current memory-safe Trial admission, hard memory-admitted startup capacity, saved user preference, and memory-admission estimate. The user can choose all memory-admitted capacity or a lower custom global Trial-slot ceiling. The custom ceiling is persisted locally and applies at the next launch. It is validated only against hard memory/runtime capacity; CPU utilization, throughput, latency, and benchmark data never force it lower. The Usage section shows live resource and slot activity.
The Tauri machine API exposes `get_machine_settings` and `update_trial_slot_preference`. Runtime `CapabilitiesOfMachine` is not exported directly: `CapabilitiesOfMachineForSettings` projects counts as `u32` and memory byte totals as decimal strings, preserving exact values across the frontend boundary. `MemoryAdmissionForMachineSettings` includes the memory source, heap source, heap/native envelope, per-additional-slot estimate, system/application reserve, usable budget, and memory-supported slot capacity. The frontend validates the complete command response with its Zod schema. The optional user-selected Trial-slot preference is persisted as `machine-settings.json` in the application data directory; hardware measurements and detected limits are recalculated at startup rather than persisted. SQLite remains the source of durable Simulation/Trial data. The machine command and projection live under `client/src-tauri/src/features/machine/`; the resource detector, memory admission, and preference storage live under `client/src-tauri/src/infrastructure/`.
The production engine owns generic memory defaults independently in `client/src-tauri/src/infrastructure/jvm_memory.rs`: a 1,536 MiB maximum heap, a 1,024 MiB marginal budget per additional Trial, and a minimum 1,536 MiB system/application reserve (with proportional reserve logic). Operators can explicitly configure these general-purpose defaults through `VOLVELLE_JVM_MAX_HEAP_MIB` and `VOLVELLE_TRIAL_SLOT_MEMORY_BUDGET_MIB`. These variables are not read from the benchmark tooling, and they do not encode a game, agent, workload class, or profile. The saved user preference may further lower the machine-wide ceiling. The runtime's hard admission uses effective host/cgroup memory limits, available headroom, the shared JVM envelope, the reserve, and Kotlin's signed 32-bit capacity representation. CPU parallelism, affinity, CPU quota, CPU throttling, throughput, execution latency, and all benchmark outcomes are diagnostics only; none is an application slot-count restriction. Live memory pressure can temporarily lower admission of new Trials; active Trials are never preempted for performance reasons.

Benchmark-only resource configuration lives in `scripts/backend-validation/benchmark-resource-policy.json` and is loaded exclusively by `scripts/run_backend_validation.py`. It defines benchmark preflight, memory-envelope assumptions, workload-class calibration, and campaign safeguards. The benchmark-only override is `VOLVELLE_BENCHMARK_TRIAL_SLOT_MEMORY_MIB`; the engine never reads it. The memory calibration report contains benchmark measurements only. It has no engine-default suggestion or configuration write path; an operator independently reviews the evidence and makes any desired generic engine-default change directly. Benchmark configuration, workload catalogue entries, game names, and agent identities are not imported by the production Rust or Kotlin engines.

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
- The production coordinator-to-runtime integration and packaged lifecycle checks pass, including one-slot correctness, generic 4/8/12/16 same-JVM isolation for every workload, simultaneous failure/cancellation isolation at 8/12/16, exactly-once release, graceful shutdown, restart, and recovery. The candidate 12/16 tests must pass before promoting any profile's production ceiling.
- Each benchmark profile has a reviewed source/configuration fingerprint. Its `maximumConcurrentTrials` and `certificationMaximumConcurrentTrials` values filter benchmark points only; they never configure the production engine. The workload catalogue is available to tests, not packaged in the production service JAR. The campaign runner fingerprints installed runtime JARs without requiring benchmark catalogue resources inside them.
- The runtime benchmark driver uses one JVM per campaign point; requested slot counts are positive and cannot exceed the exact workload profile's verified `maximumConcurrentTrials` ceiling. Fixed-work controls use the approved 1/2/4/8 range; sustained UCT/UCT candidates use the 1/2/4/8/12/16 ladder, with 12/16 blocked until explicit Milestone C evidence is recorded.
- The environment has sufficient memory and CPU headroom, a finite cgroup memory limit, and explicit non-zero RSS and CPU-throttling abort thresholds for saturation.
- The Ludii JAR hash matches the catalogue, and the run manifest captures the JDK, OS/kernel, cgroup settings, JVM arguments, source/configuration hashes, and per-Trial seed plan.

First complete the unprofiled 1/2/4 fixed-work memory calibration and review `memory-calibration.json`. Benchmark preflight uses its own full-runtime-per-slot fallback unless an operator-reviewed benchmark-only override is supplied. The resulting memory report contains benchmark-only measurements and estimates; it neither names nor configures engine defaults. Benchmark results never flow automatically into the application. Benchmark points are filtered by the campaign catalogue's per-profile ceilings only within the benchmark runner. Then run fixed-work controls across the declared workload profiles and sustained UCT/UCT saturation against the external search-profile file. Do not run 12/16 benchmark saturation until Milestone C evidence is recorded in the benchmark catalogue. The saturation campaign measures 180 seconds after warm-up and preloads 16,384 Trials per requested slot; it is distinct from the fixed-work matrix. Keep JFR/Native Memory Tracking diagnostics in separate campaigns. Review trace invariants, the precise measurement interval, queue drain, resource samples, memory curve, memory admission, fault behavior, and per-workload regressions before publishing conclusions. Every report describes benchmark observations only; changing an engine default remains a separate operator decision.

A campaign with a small number of invalid points can still be inspected without rerunning every successful point: `analyze --allow-partial --campaign <directory>` generates a clearly marked partial diagnostic report using only points that independently pass all point-level checks. Invalid points are listed and excluded; this option does not relax execution, slot-overlap, Trial-failure, measurement-window, or resource-safety checks. A partial report is not campaign certification and must not approve production capacity.

When actual production UCT settings are unavailable, an explicitly `experimental` search profile may be used for a screening saturation campaign only. The report must label it experimental and state that it is not evidence of deployed production settings. The repository's `experimental-uct-saturation-profile.json` is such a profile: 8 seconds or 256 iterations per move, whichever comes first, with no explicit maximum depth, for both UCT/UCT workloads. The 8s/256 candidate is registered under `candidateUctSearchProfiles` for the two UCT/UCT workloads and is present in `IntegrationTestOfLudiiWorkloadMatrix.kt` for Connect Four; it is deliberately absent from `approvedUctSearchProfiles`, so benchmark-only profile matching does not treat it as production-approved. Applying it to Tic-Tac-Toe is a declared benchmark choice, not an observed production setting. Experimental campaign results do not approve a production search profile, concurrency ceiling, memory budget, or default scheduler target.
