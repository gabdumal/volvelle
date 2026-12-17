# Testing and performance

This document is the single reference for validation requirements, benchmark workload metadata, campaign artifacts, machine-resource policy, profiling, and performance acceptance. Volvelle uses one Ludii JVM with bounded Trial slots. The Kotlin runtime serves inspection, compilation, agent discovery, and Trial execution through one application and one admission gate. Rust owns one lazy runtime supervisor, one child-process generation at a time, one RPC peer, and one global Trial-slot allocator. Persistence, traces, and campaign artifacts use `runtimeInstanceId` and `slotIndex`; every campaign point declares `runtimeProcessCount: 1`. The normal desktop runtime uses every slot admitted by the machine CPU/memory/preference limits; benchmark certification metadata is not an application execution gate. The 4/8/12/16 same-JVM suite remains useful correctness evidence for the covered fixtures, but a missing or unreviewed workload profile does not force a user's Simulation to one slot.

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

The canonical workload catalogue is a declarative benchmark matrix, not a list of independently handwritten game-specific tests. It contains eight profiles: Tic-Tac-Toe and Connect Four, each with the four ordered player assignments Random/Random, Random/UCT, UCT/Random, and UCT/UCT. Each profile pins the source fingerprint, selected Option–Item values, turn limit, exact registered agent names, UCT limits where applicable, Ludii JAR fingerprint, and agent-randomness caveats. The catalogue retains the tested eight-slot profile ceiling and separate 16-slot certification candidate as benchmark metadata. The matrix's candidate ladder is 1, 2, 4, 8, 12, and 16 slots. Fixed-work and sustained campaign points are still filtered against the exact benchmark profile and any registered search-profile metadata so results have explicit provenance. Promote benchmark claims only after the corresponding real-Trial evidence passes. A verified correctness profile is not throughput, memory-safety, or scaling approval. Any source, option, turn-limit, Ludii-version, player mapping, agent-name, or agent-configuration mismatch makes a campaign point ineligible for that profile. The two UCT/UCT workload records also expose `approvedUctSearchProfiles`, an empty-by-default allowlist of exact deeper time/iteration/depth settings for saturation experiments. These campaign rules do not apply to normal application execution: the Rust dispatcher and Kotlin runtime do not consult these profile allowlists when admitting a user's Simulation.

### Two-game workload matrix: Tic-Tac-Toe and Connect Four

**Connect Four configuration is fixed to `Modelisation/1D`.** Every Connect Four profile explicitly selects `{ "nameOfOption": "Modelisation", "nameOfItem": "1D" }`. Do not substitute the two-dimensional representation. The source fixture is `ludii-service/modules/test-fixtures/src/main/resources/games/Connect Four.lud`, byte-identical to the Ludii 1.3.14 distribution member `lud/board/space/line/Connect Four.lud`, with SHA-256 `669e3f30ad650e5e60b8d7008f73c5f4f9200f77f176de9ab67d281104af2d72`. It allows 21 turns per player. Tic-Tac-Toe uses the pinned source hash `1f830055ae5e7b15205c10a8224202046c2b7c9c7a69023cf7bfc18e2cac30ab`, a five-turn per-player limit, and a ten-step playout bound. The extra step accounts for Ludii's forced Pass when a full Tic-Tac-Toe board has no winning line; this bounded outcome is recorded as `truncated` rather than incorrectly treated as a completed draw. Both game fixtures are deterministic; the persisted Trial seed is applied to the initial Ludii Context RNG, not to private agent randomness.

The catalogue uses the exact Ludii registered names `Random` and `UCT`. Each Random assignment uses inspected defaults (1.0 seconds, unlimited iterations/depth, zero leniency) by leaving optional overrides unset. UCT uses one internal MCTS thread, UCB1 with exploration constant √2, `RandomPlayout(200)`, `MonteCarloBackprop`, `RobustChild`, and tree reuse. Its per-move budgets are 64 iterations / 2.0 seconds for Tic-Tac-Toe and 128 iterations / 5.0 seconds for Connect Four; the first reached stop condition ends search. Both registered agents use randomness outside the persisted Context RNG (`ThreadLocalRandom` for Random and MCTS playout), so agent decision replay is not guaranteed.

**One catalogue defines the benchmark matrix.** The canonical source is `scripts/backend-validation/workload-catalogue.json`, packaged as a Kotlin service resource for benchmark provenance and consumed by the Python campaign runner. Test fixtures parse that catalogue; normal Rust/Kotlin application admission does not load it or use it to restrict concurrency. Before a real campaign, the runner inspects every JAR on the configured runtime classpath and requires exactly one readable, byte-identical catalogue resource in each JAR that embeds it. Missing, unreadable, duplicate, or stale catalogue resources stop the campaign before any benchmark point launches. The campaign manifest records the canonical catalogue hash and hashes of the containing runtime JARs, and each run fingerprint includes the combined catalogue and containing runtime-JAR fingerprint. After changing the catalogue, rebuild and stage the Kotlin runtime with `./client/prepare-ludii-service.sh` before rerunning the campaign. The Kotlin production-executor certification matrix is generic over 4, 8, 12, and 16 concurrent Trials for every exact fixture profile. It asserts valid completed or turn-limit-truncated outcomes, outcome/turn/move/decision metrics, distinct mutable Game/Context/Trial/RNG instances, separate MCTS instances and search roots, one internal thread per MCTS, slot reuse, exactly-once release trace events, and executor termination after cleanup. The 16-slot value remains a candidate benchmark claim until those tests pass. Drift tests reject changed source bytes, a Connect Four `Modelisation/2D` selection, changed turn limits, noncanonical player-slot mapping, and noncanonical UCT limits when constructing campaign results. The normal application dispatcher does not apply these source-hash, Option–Item, turn-limit, player/slot mapping, agent-name, or agent-configuration checks as concurrency gates.

The production-path suite runs two concurrent copies of every profile with an injected post-decision failure in one Trial and requires the sibling to remain non-failed without sharing state or leaking MCTS executors. The generic 4/8/12/16 overlap matrix exercises every profile, independent Game/Context/Trial/RNG/agent/thread state, slot reuse, exactly-once release trace events, and one internal thread per UCT MCTS. Dedicated simultaneous-failure and recovery cases run at 8, 12, and 16 slots. Cancellation isolation runs at those same capacities for every UCT-containing matchup across both games; cancelling one request must not cancel its siblings, each request must release its slot exactly once, and every acquired MCTS executor must terminate. The simulation-service shutdown test drains 8, 12, and 16 accepted Trials before retiring the service. Kotlin runtime-admission FIFO tests and Rust supervisor allocator/shutdown tests also exercise 8/12/16. The Kotlin runtime accepts the Rust-resolved positive slot count. Rust resolves the machine-wide pool from the shared resource envelope, detected CPU parallelism, saved preference, and runtime representation; there is no fixed four/eight-slot global policy cap. The normal application dispatcher is not capped by the exact verified workload profile; it uses the global resource-admitted pool. The benchmark matrix still limits points to the declared campaign profile ceiling until new evidence is recorded. Each benchmark point uses one JVM; UCT's internal MCTS thread count remains one for this campaign.

**Benchmark performance is not yet characterized.** The eight catalogue profiles are eligible for the 1/2/4/8 correctness and benchmark matrix, but correctness coverage is not throughput or memory-safety evidence. This does not restrict normal desktop execution: the application uses the global resource-admitted pool regardless of whether a workload appears in the matrix. The shared capacity model has no fixed four/eight machine-wide caps: without a reviewed marginal-memory override, each additional Trial is conservatively budgeted as another complete runtime envelope; with an explicit operator-reviewed calibration value, the calibrated marginal cost is used. In both cases the resource envelope, CPU limit, saved preference, and runtime representation limit determine application capacity. The complete Kotlin `ktlintCheck`, `detekt`, and `test` suite on JDK 25, Rust and frontend checks, runtime-integration and packaged-acceptance checks, memory calibration, and controlled resource/performance runs are required before making benchmark scaling claims.

## 3. Per-Trial seed contract

Every logical Trial receives a fresh signed 64-bit seed from the operating system's cryptographically secure random source. The seed is not derived from a Simulation master seed, Trial number, ID, game source, runtime instance, slot, thread, coroutine, clock, or execution order.

Persist the seed as per-Trial input metadata before dispatch, enforce uniqueness within one Simulation, and prohibit updates after insertion. The same numeric seed may appear in a different Simulation. The runtime may record the seed it supplies to Ludii's initial Context RNG, but this is diagnostic provenance only. Campaign validation reports missing, unexpected, or differing seed events as warnings; none of these conditions blocks throughput/latency analysis.

Volvelle does **not** promise deterministic replay. A game Context seed does not control agent-private randomness, search implementation details, JVM scheduling, or concurrent interleavings. For example, Ludii's built-in Random agent uses `ThreadLocalRandom`, which is not controlled by Volvelle's Trial seed. Treat seeds as metadata describing an intended initial condition, not as a reproducibility contract or a prerequisite for accepting performance measurements.

For fixed-work comparisons, the harness can reuse the same Trial seed list across slot counts as a pairing aid. This reduces one source of input variation but does not make UCT/MCTS outcomes or execution paths identical. Campaign acceptance is based on successful Trial outcomes, measurement-window completion, remaining saturation backlog, valid runtime/resource telemetry, and absence of execution/resource safety violations—not exact seed replay.

## 4. Single-JVM campaign design

The campaign matrix uses **one runtime process per point** and varies the number of logical Trial slots.

The candidate Trial-slot ladder is **1, 2, 4, 8, 12, and 16**. Fixed-work and saturation campaigns are filtered by their benchmark profile ceilings and, for deeper UCT/UCT saturation, by the campaign's exact search-profile provenance and Milestone C evidence. These campaign eligibility rules do not alter normal desktop runtime admission. Each benchmark point uses one JVM. The Rust backend-validation driver checks requested counts against the profile ceiling carried in the campaign configuration; the production coordinator independently enforces the current machine resource-admitted slot count and does not read the campaign catalogue. The machine-wide pool is bounded by the canonical CPU and memory resource envelope, saved preference, and Kotlin representation limit, not by a fixed four/eight-slot policy ceiling or a workload profile. Without a calibrated memory override, the shared runtime envelope is charged for every additional slot; with an operator-reviewed override, the measured marginal per-slot budget is used. A workload absent from the catalogue still runs concurrently in the same JVM whenever global resource admission permits.

### Fixed-work

Every slot count executes the same number of Trial IDs with the same per-Trial seeds, game source/configuration hash, agent settings and execution limits. Use this mode for completion-time comparisons. Report:

- measurement-window completion time and throughput;
- full end-to-end time including runtime startup and preparation;
- paired speedup relative to the one-slot baseline;
- p50/p95/p99 Trial execution latency;
- warm-up and setup duration separately.

### Sustained UCT/UCT saturation

Saturation is a duration-bounded, continuously backlogged experiment, not a finite `trialsPerSlot × slots` batch. The canonical campaign preloads 16,384 measured Trial records per requested slot (16,384 / 32,768 / 65,536 / 131,072 for 1 / 2 / 4 / 8 slots), performs five warm-up Trials, then targets a 180-second steady-state measurement window. Queue depth scales with slot count so a wider execution configuration is not given the same finite work budget as a narrower one. This sizing was increased after an 8,192-Trial one-slot point exhausted its queue after 117.6 seconds, before the required 180-second window. The queue is intentionally preloaded rather than replenished during measurement so Trial creation/persistence does not contaminate throughput; a point is valid only when the measurement ends with unattempted queued Trials remaining, proving the queue did not run dry. Each slot count in a workload/repetition uses the same persisted warm-up seed list and the same measured-seed list; seed pairing controls the Trial Context seeds but does not make Ludii MCTS decisions deterministic because `RandomPlayout` uses `ThreadLocalRandom`.

A real saturation run requires `--uct-search-profile` with the actual production Simulation search budgets for every selected UCT/UCT workload. The JSON profile uses `schemaVersion: 1`, a safe `profileId`, a source description identifying the production configuration, and a `settingsByWorkload` object keyed by catalogue workload ID. Each entry declares `maxSecondsPerMove`, `maxIterationsPerMove`, and `maxSearchDepthPerMove` (use `null` when the real configuration has no explicit depth cap); time and iteration budgets must be at least the reviewed catalogue baseline and at least one must be higher. The source file name and SHA-256 are recorded in the campaign manifest and architecture report. Each workload's `approvedUctSearchProfiles` catalogue entry must contain the same `profileId` and exact settings; an external profile that is not registered identically is rejected before launch. After reviewing real production settings, add the profile to the UCT/UCT entries in `scripts/backend-validation/workload-catalogue.json`, rebuild/stage the Kotlin runtime so the packaged catalogue matches, and supply the external profile file. The checked-in allowlists are intentionally empty because this repository snapshot does not contain confirmed production search budgets. Do not fabricate a deep-search profile by picking arbitrary iteration/time values. Select the real intended production Simulation configuration and use `--workloads` to limit the campaign to workloads for which those settings are known. The other currently pinned MCTS characteristics (one internal thread, UCB1, √2 exploration, RandomPlayout, 200 playout moves, Monte Carlo backpropagation, RobustChild, and tree reuse) remain fingerprinted by the catalogue; update and review the catalogue first if production differs in one of these dimensions.

The runner observes the coordinator's `measurement_started` event, waits for the configured window, then writes `measurement-stop.requested`. The Rust driver records the `measurement_completed` boundary, closes admission and gracefully drains already-running Trials. It leaves unconsumed queued Trials in the paused Simulation. The exact measured duration is taken at the boundary, before drain. Throughput counts only Trials whose `slot_released` event falls inside that measured interval; Trials completed during drain contribute to total completed count but not measured throughput or measured-window execution-latency percentiles. Queue wait is measured from the `measurement_started` barrier to each Trial's `request_dispatched` event; Trials already admitted at the barrier have zero measured queue wait, and Trials first dispatched during drain are excluded. Per-repetition and aggregate reports include queue-wait p50/p95/p99 as well as runtime execution p50/p95/p99. The report separately shows total completed Trials, completed during measurement, remaining unattempted queued Trials, target/actual duration, active concurrency, runtime RSS, heap, cgroup memory and memory-pressure avg10, cgroup OOM-event deltas, host swap-in/swap-out byte deltas, CPU throttling, GC, queue wait and execution latency. Swap traffic counters are host-wide `/proc/vmstat` observations and are not attributed to the simulation process or cgroup; interpret them as system pressure context. Saturation throughput ratios are throughput multipliers and scaling efficiency relative to the one-slot baseline, not fixed-work speedups.

Any campaign that includes saturation deliberately ignores `VOLVELLE_TRIAL_SLOT_MEMORY_MIB` and charges each additional Trial the conservative full-runtime envelope. The 214 MiB calibration came from the earlier short-search workload and must not be reused as a deep-tree estimate. This may refuse a high-slot saturation point until a safe amount of memory is available; do not bypass that refusal by reusing the old calibration. The campaign preflight requires a readable finite cgroup/container memory limit, a positive complete-process-tree RSS abort threshold, a positive CPU-throttling delta threshold, and enough headroom for the threshold plus reserve. The catalogue currently sets a 4 GiB aggregate RSS abort threshold and a 60,000,000 μs cumulative throttling delta; review these values against the actual cgroup before running. An early queue exhaustion, an abort, an incomplete duration window, or an empty measured completion interval invalidates a saturation point.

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

The profile's `settingsByWorkload` contains one entry for `connect-four-1d-uct-uct`, with numeric `maxSecondsPerMove` and integer `maxIterationsPerMove` values copied from the real production Simulation configuration. Do not copy an illustrative or invented budget. Once Milestone C's 12/16 evidence is executed and reviewed, update the canonical certification record and the matching packaged catalogue; only then can the command request `--slots 1,2,4,8,12,16`.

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

The existing machine-settings feature exposes one persisted global Trial-slot preference (`all_available` or a positive `limited` value), a startup capability snapshot, and live Usage information. Preferences live in Tauri Store, not SQLite. The Performance section is for desired/effective slot capacity and read-only machine facts; the Usage section is for live resource and slot activity. Do not imply that the slot preference enforces CPU percentage, CPU affinity, or an OS memory limit.

The current Tauri machine API exposes `get_machine_settings` and `update_trial_slot_preference`. Runtime `CapabilitiesOfMachine` is not exported directly: `CapabilitiesOfMachineForSettings` projects counts as `u32` and memory byte totals as decimal strings, preserving exact values across the frontend boundary. `MemoryAdmissionForMachineSettings` likewise serializes every byte count as a decimal string and includes the memory source, heap source, heap/native envelope, per-additional-slot estimate, system/application reserve, usable budget, and memory-supported slot capacity. The frontend validates the complete command response with its Zod schema. The Tauri Store persists the `trialSlots` preference in `machine-settings.json`; SQLite remains the source of durable Simulation/Trial data. The current Performance section lives at `client/src/routes/settings/-sections/section-of-performance.tsx`, and live Usage at `client/src/routes/simulations/-sections/section-of-usage.tsx`. The machine commands and projections live under `client/src-tauri/src/features/machine/`; the resource detector and JVM admission code live under `client/src-tauri/src/infrastructure/`.

The shared machine/benchmark policy is `scripts/backend-validation/resource-policy.json`; Python loads it at campaign time and Rust embeds the same file at compile time. Its `capacityModel` is the canonical application resource contract: the effective limit is the minimum of CPU, memory, operator preference, and runtime representation constraints. Exact workload correctness ceilings remain separate campaign-catalogue metadata. Its memory capacity formula is `1 + floor((usable memory - shared runtime baseline) / marginal additional-slot cost)`. Shared `capacityConformanceCases` are validated by both implementations and exercised by Rust and Python tests so their arithmetic cannot silently diverge. The `memoryEnvelope` section is authoritative for both sides: native/JVM overhead is the greater of half the configured heap or the configured minimum, and the system/application reserve is the greater of five percent of the effective memory limit or the configured minimum. The campaign catalogue's `nativeOverheadPerJvmBytes` and `applicationReserveBytes` values are additional minimums only; they can make preflight stricter but cannot undercut Rust's runtime budget. Effective memory limit and availability use the stricter of host and cgroup observations. CPU capacity uses the strictest detected process parallelism, online logical processor count, affinity set, and finite cgroup quota; physical cores are recorded when detectable but are not substituted for logical parallelism. The single-runtime memory plan includes one configured JVM heap plus a native/JVM allowance and OS/application headroom. Without a calibration override, each additional Trial is budgeted as one complete runtime envelope; there is no separate fixed global four/eight-slot cap. Unknown memory sources use the policy's conservative one-slot fallback. The calibration command derives a per-slot budget from paired 1/2/4 fixed-work runs. Within each repetition it compares all slot-count pairs, takes the larger per-slot marginal increase from peak JVM heap-plus-non-heap usage and peak runtime-process RSS, then collapses those correlated comparisons to one worst-case sample for that independent repetition. It applies the configured nearest-rank P95 across repetitions and selects the highest per-workload result across Random-only and UCT-containing profiles before applying the safety factor. Pairwise comparisons from the same three runs are not incorrectly counted as independent samples. With five repetitions, nearest-rank P95 is the worst observed repetition; it is a conservative empirical estimate, not a statistical guarantee of future peak usage. The report is not an automatic approval: inspect the full workload rows, per-repetition samples, JVM/RSS sample counts, resource policy fingerprint, and raw campaign results before setting the `calibratedMemoryBudgetEnvironmentVariable`. Once explicitly configured, both Python preflight and Rust admission use that per-slot MiB budget, still subject to actual available memory, effective CPU capacity (online logical CPUs, affinity, and finite cgroup quota), saved preference, runtime representation, and the global resource limits only; workload verification is not consulted by application admission. The campaign preflight applies the same per-slot budget: one base JVM envelope, the calibrated or conservative marginal budget for each additional Trial, then the application reserve and minimum free-memory requirement. The global startup capacity is clamped by saved preference, effective CPU capacity (the strictest of process parallelism, online logical CPUs, process affinity, and finite cgroup quota), memory-supported capacity, and Kotlin's signed capacity representation. Adaptive admission preserves the OS/application reserve in live samples and applies the per-slot budget only to additional Trials because the running JVM's baseline use is already reflected in free memory. It reduces new dispatch after confirmed pressure and restores one slot only after a healthy hysteresis window; it does not preempt in-flight Trials. The Settings Performance section shows the resulting estimate and memory-supported slot capacity. This is an application admission policy, not an OS-enforced RSS limit; cgroups remain the kernel containment boundary. Do not set `-Xmx` equal to `memory.max`.


### Milestone E: adaptive operating target

The global startup capacity remains a hard upper bound. At the beginning of each Simulation, Rust resets the performance measurement window and starts the operating target at the full resource-admitted capacity. Memory admission and live CPU/latency pressure can reduce the target; the workload catalogue is not an application dispatch ceiling. Resetting a Simulation clears performance measurements but does not erase an active memory-pressure reduction.

The controller evaluates non-overlapping windows with a **20-second minimum duration**. A window remains open until it has at least **eight successfully executed and durably persisted Trials** plus CPU samples; sparse windows are extended rather than discarded, so slower UCT workloads can still be measured. Completion duration measures the runtime execution interval; Simulation-queue and Tokio blocking-pool wait plus SQLite persistence are excluded. Failed, transport-failed, or unpersisted Trials are excluded. Throughput is successful Trials per second over the complete window, and p95 execution latency uses nearest-rank selection. CPU is the average of the existing system-wide `sysinfo` CPU samples; it is a host pressure signal, not a process-attributed Ludii CPU percentage.

The target starts at the full resource-admitted capacity. After a pressure-driven reduction, the controller may provisionally restore one slot following healthy CPU windows. It retains a throughput probe only when an actionable window demonstrates at least **5% marginal throughput gain**, p95 execution latency regresses by no more than **20%**, and average host CPU remains below **85%**. Otherwise it rolls back the provisional slot. A rejected probe or saturation downshift has a **60-second cooldown** before another increase is considered. The target is reduced by one after two consecutive actionable windows with either average CPU at or above **95%**, or average CPU at or above **85% together with a p95 latency regression greater than 20%** against the accepted baseline. It never preempts in-flight Trials. Missing CPU samples or fewer than eight completions are neutral: they do not raise the target or count as evidence of a throughput failure.

These thresholds are conservative initial controller safeguards, not results derived from the supplied fixed-work calibration campaign and not a claim that a slot count is production-optimal. Validate them against the production-representative sustained UCT/UCT saturation campaign before treating an automatically selected target as a benchmark recommendation. Milestone E controls operating behavior inside the machine resource-admitted pool. Milestone C certification and UCT search-profile allowlists remain benchmark evidence only; they do not raise or restrict normal application admission.

Cgroup pressure telemetry follows each counter's kernel accounting semantics. For cgroup v2 memory events, Rust and Python sum `memory.events.local` across visible ancestors; on older kernels they fall back to the largest `memory.events` value, which is hierarchical by default. The five CFS bandwidth fields in v2 `cpu.stat` are non-hierarchical, so per-cgroup throttle-period counters are summed; the leaf's `cpu.stat.local` supplies actual leaf-runqueue throttling time including ancestor limits, with a summed local-counter fallback when that file is unavailable. For cgroup v1, per-cgroup `memory.failcnt`, OOM-kill and CPU throttling counters are summed, while `under_oom` is true if any visible ancestor reports it. Cgroup v2 memory PSI uses the highest visible ancestor `some avg10` rather than summing overlapping pressure percentages. On cgroup v1, the existing host `/proc/pressure/memory` measurement remains the PSI source; v1 does not provide the corresponding per-cgroup PSI files used here. These probes remain subject to the hierarchy visible from the process's cgroup mount namespace.

### Benchmark environment

The recommended environment for the initial benchmark campaigns is:

- cgroup hard memory limit: **24 GiB**;
- `memory.high`: **21 GiB**;
- **8 available CPU cores**, enforced by the campaign's configurable `resources.minimumCpuParallelismCores` preflight;
- CPU quota no greater than **800%** when a quota is used;
- fixed-work control ladder: **1, 2, 4, and 8** Trial slots for the eight profiles; sustained UCT/UCT candidate ladder: **1, 2, 4, 8, 12, and 16**, gated by Milestone C certification and per-profile promotion. The effective machine limit comes from the shared CPU/memory resource envelope and is not a fixed four/eight-slot cap.

### Marginal memory calibration

Run the complete eight-profile workload catalogue with fixed Trial count, unprofiled instrumentation, paired seeds, five repetitions, and one JVM per point. The selected slot ladder is 1/2/4 because those are the calibration comparisons recorded by the current policy. Without a previously reviewed calibration override, preflight uses the conservative full-runtime envelope for each additional Trial; it does not apply a separate global slot-count ceiling. Use the normal campaign output directory and do not run other memory-intensive work concurrently:

```sh
python3 scripts/run_backend_validation.py run \
    --config scripts/backend-validation/workload-catalogue.json \
    --slots 1,2,4 \
    --modes fixed-work \
    --repetitions 5
python3 scripts/run_backend_validation.py memory-report --campaign <campaign-directory>
```

`memory-report` revalidates the raw campaign artifacts, checks full workload/repetition/slot coverage and paired Trial IDs/seeds, and writes `memory-calibration.json`. Each workload declares `memoryCalibrationKinds` in the canonical catalogue; the shared resource policy maps registered agent names to memory classes and defines precedence when a profile contains more than one class. The estimator consumes those declarations rather than matching agent names itself. It rejects profiled campaigns, incomplete repetitions, missing Random-only or UCT-containing workloads, missing measured-interval JVM/RSS samples, multiple runtime processes, or mismatched planned input pairs. Pairing compares the declared Trial IDs/seeds only; it does not promise deterministic replay of agent decisions. It uses one maximum pairwise marginal slope per repetition as the sample unit, then the policy's nearest-rank percentile and the maximum per-workload estimate multiplied by the safety factor. The environment value must be a positive base-10 integer number of MiB; Python campaign preflight and Rust runtime admission use the same strict parsing rules, so whitespace, signs, suffixes, zero, and overflow do not enable calibrated capacity. Review the report and the campaign's raw `resources-50ms.csv`/runtime traces. Only after approval set the report's environment variable (integer MiB) in the environment inherited by the Volvelle process:

```sh
export VOLVELLE_TRIAL_SLOT_MEMORY_MIB=<reviewed-MiB-value>
```

This explicit operator opt-in changes both Rust's startup memory admission and benchmark preflight; it is not inferred from an arbitrary benchmark run. With no valid value, the conservative full-runtime marginal budget remains in force; the effective capacity is still derived from available memory and the other resource/policy constraints. If the shared policy itself is unavailable or invalid, Rust fails closed for runtime admission and Python rejects the campaign. Then run the full 1/2/4/8 campaign on the same eight-core host, using one JVM per point and the same workload definitions/paired-seed rules. Do not treat a memory recommendation as throughput approval.

A CPU quota of 800% caps aggregate CPU time but does not pin the process to eight distinct cores. The campaign requires the configured minimum CPU parallelism and estimates it from online logical CPUs, process affinity, and the strictest visible cgroup CPU quota across the leaf and its ancestors. Physical-core topology is recorded when available but is not silently substituted for logical CPU capacity. Rust startup admission uses the same effective-bound principle and records the selected CPU/memory limit and its source. A cpuset is still required when exact core selection is intended. Record `memory.max`, `memory.high`, `memory.current`, `memory.peak`, `memory.events`, `memory.pressure`, `cpu.max`, `cpu.stat`, host swap and PSI, effective CPUs, kernel/systemd/JDK versions, Ludii JAR hash, JVM arguments, and cgroup path.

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
- The production coordinator-to-runtime integration and packaged lifecycle checks pass, including one-slot correctness, generic 4/8/12/16 same-JVM isolation for every workload, simultaneous failure/cancellation isolation at 8/12/16, exactly-once release, graceful shutdown, restart, and recovery. The candidate 12/16 tests must pass before promoting any profile's production ceiling.
- Each of the eight catalogue profiles has a reviewed source/configuration fingerprint. For benchmark reproducibility, `maximumConcurrentTrials` remains eight and `certificationMaximumConcurrentTrials` remains a test-only candidate of sixteen. These catalogue values filter benchmark points only; they do not authorize or restrict normal desktop Simulation dispatch. The Kotlin runtime distribution must embed the same byte-for-byte catalogue as the canonical source; the campaign runner enforces this before launching points and records its fingerprint.
- The runtime benchmark driver uses one JVM per campaign point; requested slot counts are positive and cannot exceed the exact workload profile's verified `maximumConcurrentTrials` ceiling. Fixed-work controls use the approved 1/2/4/8 range; sustained UCT/UCT candidates use the 1/2/4/8/12/16 ladder, with 12/16 blocked until explicit Milestone C evidence is recorded.
- The environment has sufficient memory and CPU headroom, a finite cgroup memory limit, and explicit non-zero RSS and CPU-throttling abort thresholds for saturation.
- The Ludii JAR hash matches the catalogue, and the run manifest captures the JDK, OS/kernel, cgroup settings, JVM arguments, source/configuration hashes, and per-Trial seed plan.

First complete the unprofiled 1/2/4 fixed-work memory calibration and review `memory-calibration.json`. The calibration override is not a prerequisite for an eight-slot benchmark point: without it, the resource model charges each additional Trial a conservative full-runtime envelope; with an operator-reviewed value, it uses the measured marginal budget. These benchmark points are filtered by the campaign catalogue's per-profile ceiling of eight; that campaign ceiling does not constrain normal desktop Simulations. Then run fixed-work controls across the eight workload profiles at eligible 1/2/4/8 points and sustained, production-profiled UCT/UCT saturation at eligible 1/2/4/8 points. Do not run 12/16 benchmark saturation until Milestone C has passed on the actual Kotlin and Rust suites and its evidence is entered into the canonical and packaged catalogue. The saturation campaign measures 180 seconds after warm-up and preloads 16,384 Trials per requested slot; it is distinct from the fixed-work matrix and requires the external search-profile file. Keep JFR/Native Memory Tracking diagnostics in separate campaigns. Review trace invariants, the precise measurement interval, queue drain, resource samples, memory curve, memory admission, fault behavior, and per-workload regressions before describing a slot capacity as supported. Publish the campaign manifest, validation report, summary, memory curve and analysis with every benchmark conclusion.

A campaign with a small number of invalid points can still be inspected without rerunning every successful point: `analyze --allow-partial --campaign <directory>` generates a clearly marked partial diagnostic report using only points that independently pass all point-level checks. Invalid points are listed and excluded; this option does not relax execution, slot-overlap, Trial-failure, measurement-window, or resource-safety checks. A partial report is not campaign certification and must not approve production capacity.

When actual production UCT settings are unavailable, an explicitly `experimental` search profile may be used for a screening saturation campaign only. The report must label it experimental and state that it is not evidence of deployed production settings. The repository's `experimental-uct-saturation-profile.json` is such a profile: 8 seconds or 256 iterations per move, whichever comes first, with no explicit maximum depth, for both UCT/UCT workloads. The 8s/256 candidate is registered under `candidateUctSearchProfiles` for the two UCT/UCT workloads and is present in `IntegrationTestOfLudiiWorkloadMatrix.kt` for Connect Four; it is deliberately absent from `approvedUctSearchProfiles`, so Kotlin runtime profile matching does not treat it as production-approved. Applying it to Tic-Tac-Toe is a declared benchmark choice, not an observed production setting. Experimental campaign results do not approve a production search profile, concurrency ceiling, memory budget, or default scheduler target.
