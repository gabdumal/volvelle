# Post-Architecture Testing, Benchmark, and Diagnostics Redesign

- **Status:** Phase 6 tooling is implemented in the repository; live certification and performance campaigns require a recorded Phase 5 freeze marker with all five focused validation gates passed
- **Execution policy:** Synthetic tests, CLI inspection, validation of existing artifacts, and dry-runs are allowed before the freeze. Do not launch a real campaign until the freeze marker records `status: frozen` and all focused Phase 0.5/3/3.5/4/5 validations as passed. The recorded architecture commit is informational provenance; campaign eligibility does not depend on Git ancestry or worktree cleanliness.
- **Scope:** Validate the final Volvelle production path: Rust coordinator and persistence, JSON-RPC, Kotlin/Ludii worker, runtime/resource telemetry, fault handling, and performance.
- **Relationship to implementation:** `scripts/run_backend_validation.py`, the Rust integration driver, JVM trace instrumentation, synthetic tests, the canonical campaign configuration, and the freeze gate are implemented. Actual end-to-end campaigns and certification conclusions are not yet completed.

## 1. Why campaign execution is gated

The deleted Python benchmark runner and Kotlin process-per-worker benchmark application measured only the historical topology. They did not exercise the final Rust process/slot coordinator, same-JVM concurrent Trial execution, multi-request production RPC path, or final persistence lifecycle. Their reports are retained as historical evidence; their compatibility reader and executable harness are not part of the current codebase.

The existing saturation and fixed-work report bundles are retained as historical reference evidence. Do not delete them, rerun them, or use them as a gate for the architecture implementation. Do not recreate a compatibility reader for historical benchmark report formats.

The production-path harness is implemented. Campaign execution remains disabled until Phase 5 is validated and the freeze marker records `status: frozen` plus passing Phase 0.5/3/3.5/4/5 gates. The architecture commit field is retained as informational provenance; the runner does not check Git ancestry or worktree cleanliness. Campaigns must not begin while topology, slot scheduling, RPC contracts, resource admission, or result lifecycle are changing.

Focused tests remain part of normal development. Phase 6 adds synthetic validation tests that do not launch Ludii and can run before the freeze. Production multi-slot execution remains disabled until the post-architecture acceptance gates in this document pass.

## 2. Goals and non-goals

The replacement system must:

1. Prove that the requested Trials actually overlap in the same JVM when a multi-slot topology is under test.
2. Prove Trial identity, seed, mutable-state, agent, and result isolation across slots, shards, and process counts.
3. Exercise the real Rust scheduler, worker supervisor, JSON-RPC transport, Kotlin execution service, and persistence path, while also retaining lower-level Kotlin-only measurements for attribution.
4. Compare fixed-work completion time and saturation throughput without mixing their meanings.
5. Attribute latency to admission, dispatch, execution phases, RPC completion, and Rust persistence.
6. Measure JVM heap/GC, native/process memory, CPU, thread growth, nested AI parallelism, and host/container pressure under the same load.
7. Validate resource admission, graceful draining, failure containment, recovery, and packaged-process lifetime.
8. Produce immutable, self-describing artifacts that can be re-analyzed without rerunning a campaign.

The system is not allowed to infer same-JVM concurrency from process count, periodic samples, aggregate throughput, or a configured slot count. Same-JVM overlap must be demonstrated by per-process monotonic execution events.

## 3. Test layers

Implement the following layers in the replacement suite. The order is intentional: cheap deterministic failures should be found before expensive campaigns.

### 3.1 Static and unit checks

Run the repository's configured format, lint, type-check, Rust, Kotlin, and frontend tests. Add focused tests for:

- stable Trial identity, per-Simulation seed uniqueness, and exact seed application;
- slot admission and release on success, failure, cancellation, timeout, and duplicate request;
- per-process and aggregate memory reservations;
- RPC request/response correlation and out-of-order completion;
- Rust lease lifecycle, persistence-before-slot-reuse, pause/drain, and process-crash mapping;
- cache keys, invalidation, eviction, and active-Trial ownership;
- event-trace emission and validation.

### 3.2 Component integration

Exercise a real Kotlin worker process with multiple concurrent requests over one JSON-RPC connection. Validate response IDs when responses complete out of order, per-request errors, rejected admission, cancellation, worker shutdown, and worker restart. Exercise both the sidecar and simulation-worker launcher paths where they share resource admission.

### 3.3 Ludii concurrency certification

Use the unmodified Ludii 1.3.14 artifact. For each certified game/agent workload:

- run two independent Trials concurrently in one JVM, then increase slots only after the previous level passes;
- verify distinct `Game`, `Context`, `Trial`, RNG, agent, search-tree, and result ownership;
- verify that no mutable `Game` is used by more than one active Trial;
- verify that the per-Trial game seed is applied through the supported Ludii API, and identify any game or agent randomness that cannot be controlled through supported APIs;
- compare topology behavior using the same Trial identities and per-Trial game seeds, while accounting for agents whose supported behavior is nondeterministic; do not require identical outcomes from an uncontrolled agent;
- verify that one Trial's failure/cancellation cannot corrupt, cancel, or change a sibling Trial;
- identify and measure nested agent/MCTS thread pools and prevent accidental CPU oversubscription.

If a Ludii API or agent cannot satisfy the isolation/seed contract through supported public APIs, mark that workload uncertified and route it through an isolated one-slot process topology. Never modify Ludii source or bytecode, use reflection/instrumentation to alter its internals, or rely on unsupported state sharing to make a test pass.

### 3.4 Rust-to-Kotlin end-to-end tests

Drive Trials through the same Rust queue, leases, RPC connection, Kotlin service, and persistence used by the application. Verify:

- the Simulation FIFO and one-Simulation-at-a-time invariant;
- process count and logical Trial-slot count are distinct;
- no dispatch beyond the Rust global slot and memory budgets;
- every accepted Trial is persisted before its slot is reused;
- pause stops new dispatch and drains active work;
- process failure maps every in-flight lease consistently while unrelated shards continue;
- result ordering does not depend on completion order;
- restart/recovery behavior follows the existing no-automatic-retry policy;
- the packaged application launches the configured JDK/JVM and holds/releases resource reservations for the actual child-process lifetime.

### 3.5 Performance campaigns

Run the fixed-work and saturation campaigns described in Sections 7–9 only after the architecture is frozen. They must use the production execution topology and production coordinator path. Kotlin-only microbenchmarks may be run in parallel as attribution diagnostics, but must not be substituted for end-to-end results.

### 3.6 Resource, stress, and fault campaigns

Exercise memory admission under cgroup v1/v2 and host-memory constraints, CPU quotas, zero/unknown resource information, worker startup failure, process termination, cancellation, RPC disconnect, slow/unresponsive synchronous Ludii work, and orderly application shutdown. Run destructive memory/CPU stress only in an explicitly bounded environment with a documented abort threshold and adequate host headroom.

### 3.7 Profiling campaigns

Run JFR, Native Memory Tracking, thread-allocation recording, and other intrusive profiles separately from the primary unprofiled performance repetitions. Record the instrumentation mode in every artifact; never combine profiled and unprofiled observations into one sample population.

## 4. Workload registry and correctness coverage

The historical plan names nine candidate workloads. The current registry intentionally marks only `tic-tac-toe-random` as executable: it has an exact source fingerprint and reviewed two-player Random configuration matching the existing allowlist. The other eight remain candidates and must not be run until their complete source fingerprint, Option selections, agent assignments/defaults, limits, and randomness claims are reviewed and recorded. They are not currently validated fixtures:

- `tic-tac-toe-random`
- `gavalata-random`
- `hex-random`
- `hex-uct`
- `minesweeper-random`
- `tic-tac-toe-uct`
- `rock-paper-scissors-simultaneous`
- `bajr-default`
- `fox-and-geese-default`

Do not silently change any approved fixture, agent, Option–Item selections, turn limits, time limits, iteration limits, or search depth. Source and normalized configuration hashes are recorded per run. Registry entries with status `requires-reviewed-fixture` are descriptive planning items only and are rejected by the runner. Named-ruleset variants may be added only after the harness explicitly selects and validates a named ruleset through supported Ludii APIs.

The certification set must additionally cover, where available through the unmodified Ludii registry:

- deterministic low-cost games with controlled agents for exact game-state comparison where the supported random-source contract permits it;
- stochastic games and random agents;
- turn-based and simultaneous-move games;
- single-player games;
- bounded UCT/search workloads;
- at least one agent with nested parallel execution, if a supported registered agent provides it;
- agent initialization, cleanup, and failure cases.

Separate workload roles in metadata: `smoke`, `correctness`, `concurrency-certification`, `performance`, `memory-stress`, and `profiling`. A workload may have more than one role. Do not turn an unverified agent/ruleset into a benchmark fixture by silently substituting another agent or configuration.

## 5. Seed and Trial identity contract

Every Trial must receive a fresh signed 64-bit seed from the operating system's cryptographically secure random source. The seed is assigned independently; it is not derived from a Simulation-level seed, the game source, a Trial number, an identifier, a fingerprint, a process, a shard, a worker, a thread, a coroutine, or execution timing. Persist it on the logical Trial before dispatch, enforce uniqueness within that Simulation, and prohibit updates after insertion. The same numeric value may be used by a different Simulation.

Persist or report, per Trial:

- immutable Trial ID and Trial number;
- the exact signed 64-bit game seed stored for that Trial;
- evidence that the Kotlin worker applied that value through the supported Context RNG API;
- whether game and agent randomness is controlled by supported Ludii APIs;
- game source hash, normalized Option–Item configuration hash, agent identity/configuration hash, and Ludii JAR hash.

The seed contract test verifies that seeds are unique within each Simulation, survive persistence unchanged, are independent of execution topology, and are applied exactly as stored. It does not require the same seed across separate application-created Simulations and does not promise deterministic replay. For fair fixed-work performance comparisons, the Phase 6 harness generates a fresh OS-CSPRNG seed plan and reuses the same per-Trial seeds across the topologies in each workload/mode/repetition group; saturation configurations with different measured counts use prefixes of that plan. The campaign manifest stores the seed plan for exact resume, while a newly created campaign receives a new random plan. Pairing benchmark inputs is not the same as guaranteeing identical outcomes. Agent-specific seed streams are not part of the execution contract. If a game or agent uses randomness that cannot be controlled through supported APIs, record that limitation explicitly.

## 6. Topology matrix

The campaign may compare only topologies that exist in the frozen implementation. The planned matrix is:

| Topology | Process count | Slots per JVM | Purpose |
|---|---:|---:|---|
| `single-jvm-1-slot` | 1 | 1 | Conservative production-compatible baseline and correctness control point |
| `single-jvm-multi-slot` | 1 | 2 | Preferred non-sharded scaling candidate; measure same-JVM concurrency |
| `sharded-jvm` | 2 or more | 1 per shard in the current comparator | Experimental process-isolation comparator; not the preferred production topology |
| `process-per-worker` | one per active Trial | 1 | Historical comparison only; optional and not required to repeat |

Compare equal global slot counts where possible. For example, one JVM × four slots and two JVMs × two slots should execute the same fixed Trial set with the same seeds and global capacity. Record both JVM process count and total execution-slot count; never label one as the other.

Compare dispatcher implementations only when both are real options in the frozen architecture. Record the dispatcher type and configured parallelism. Do not run an artificial dispatcher comparison if the alternative is no longer a supported architecture choice.

## 7. Campaign modes and matrix design

Keep two distinct modes:

**Fixed work:** each topology executes exactly the same Trial IDs, indexes, per-Trial seeds, game/configuration hashes, agent settings, and total Trial count. The seed list is generated randomly once per workload/mode/repetition group and paired across its topologies; a new campaign gets new seeds. This is the primary comparison for wall-clock completion time and speedup. The primary timing should cover the same clearly defined interval for every topology; report process startup/preflight separately and also report full end-to-end completion including startup when relevant.

**Saturation:** each configured global concurrency point receives a fixed amount of work per slot, so total work grows with the number of slots. Use this to measure sustained throughput, resource pressure, queueing, and the point at which adding slots stops helping.

Do not compare a fixed-work point with a saturation point or present one as the other. Do not interpret worker-count speedup without also reporting process count, slot count, and actual measured overlap.

Initial screening matrix after architecture freeze:

- every workload whose registry entry has status `verified`; the current configuration contains one reviewed executable workload and eight blocked candidates;
- global execution slots 1 and 2, which are the only capacities implemented by the current topology; a four-slot point is not configured or supported by this snapshot;
- each supported topology at equivalent global slot counts;
- at least five repetitions per point;
- identical Trial count and paired per-Trial seed lists across fixed-work topologies; each new campaign generates a fresh random seed plan;
- warm-up trials and warm-up duration recorded separately from measurement;
- a focused concurrency-certification subset at 2 slots before considering any broader topology.

The warm-up and measured Simulations have separate Trial CSV artifacts, but they share the campaign's coordinator and JVM worker pool. Consequently, every JVM writes both warm-up and measured lifecycle events to the campaign-level `events/` directory. Both `trials.csv` and `warmup/trials.csv` must derive `workerExecutionDurationNanoseconds` from that same directory. The nested `warmup/` directory is an artifact-output location, not a separate worker-trace root. Worker execution duration is measured on the JVM's monotonic clock from `execution_started` through the terminal execution event; it excludes coordinator admission and result persistence.

Add the remaining candidate workloads only after their exact source/configuration/agent/randomness fixtures have been reviewed and marked `verified`. Add higher slot counts or additional hosts only after the frozen implementation actually supports them and the resource guardrails and abort policy are configured. For short/noisy workloads, increase measured Trial counts until repetition-level throughput variation is acceptable.

## 8. Required per-JVM concurrency event trace

Each JVM shard must write an append-only JSONL event trace. Do not infer overlap from a 50 ms sample interval; the event trace is authoritative for intra-JVM concurrency. Coordinator occupancy is derived from Rust-monotonic `request_dispatched`/`slot_released` intervals clipped to the `measurement_started`/`measurement_completed` window. The resulting maximum is exact event overlap; the mean is time-weighted active-Trial nanoseconds divided by measurement-window nanoseconds. The 50 ms `coordinatorActiveTrialCount` column remains an instantaneous resource snapshot and may legitimately miss a short lease; it must not be used as the concurrency summary.

Every event must include:

- monotonically increasing sequence number within the JVM;
- process ID and stable shard ID;
- execution-slot ID (null when no slot has been assigned);
- RPC request ID, Trial ID, and global Trial index;
- event type and optional execution phase/outcome;
- monotonic nanoseconds relative to the JVM trace origin;
- wall-clock timestamp for approximate cross-process correlation only.

Required events are:

`request_received`, `admission_accepted`, `admission_rejected`, `execution_started`, `phase_started`, `phase_finished`, `cancellation_requested`, `execution_completed`, `execution_failed`, `execution_cancelled`, `response_completed`, and `slot_released`.

Trace validation must enforce:

- every accepted request has exactly one `execution_started`, exactly one terminal execution event, exactly one response completion (or an explicitly recorded transport-loss outcome), and exactly one slot release;
- rejected requests never start execution or consume a slot;
- sequence numbers and same-process monotonic timestamps are strictly ordered where required;
- no duplicate request/Trial start or terminal event;
- no negative durations, slot release before terminal completion, or slot overbooking;
- every phase start has a matching phase finish or an explicit cancellation/failure terminal;
- request, Trial, slot, shard, and process identities remain consistent across events.

Derive per JVM: time-weighted concurrency histogram for 0, 1, 2, … active Trials; maximum and mean active concurrency; configured-slot utilization; idle time; admission delay; queue/dispatcher delay; execution duration; phase durations; response-completion delay; rejection/failure/cancellation counts.

`System.nanoTime()` values from different JVMs are not comparable. Use Rust's own monotonic clock and lease ledger for global scheduled-slot occupancy. Report coordinator occupancy separately from measured same-JVM execution overlap.

## 9. Runtime and resource metrics

### 9.1 JVM and process memory

At startup, preflight completion, warm-up completion, measurement start, measurement end, and shutdown, record:

- heap used, committed, and maximum;
- heap/non-heap memory-pool usage and peaks;
- GC count and time deltas by collector;
- process RSS and process high-water RSS (`VmHWM` on Linux);
- native-memory summary when NMT is enabled;
- class load/unload counts;
- live/peak/started thread counts;
- worker process identity and configured JVM arguments.

Sample every 50 ms while active:

- per-process RSS and process-role totals for simulation workers, build tools, the validation harness, and explicitly unclassified other processes;
- system available/free memory;
- cgroup current/limit and memory events where available;
- process CPU time and system CPU load;
- active Trial count and configured slot count for each JVM.

Keep JVM heap, committed memory, native memory, simulation-worker RSS, build-tool RSS, validation-harness RSS, other-process RSS, and full process-tree RSS as distinct fields. The simulation-worker peak used for topology decisions includes only JVM worker processes during the measured phase. Identify a worker by its observed worker PID or its explicit worker main-class command line, not merely by the executable name `java`; classify Gradle/Kotlin tooling as build tools and unknown children as `other`. Compiler/linker/preflight memory is reported separately and must not be attributed to the simulation workload. Full process-tree RSS remains a whole-campaign diagnostic and an abort-threshold input because it still represents the total resource burden of the campaign. Every process-tree RSS/CPU sample declares completeness. Incomplete samples are counted and excluded from process-tree and role-specific peaks/CPU totals; do not turn a partial tree into a trusted aggregate. Cgroup memory samples remain separately attributable to the cgroup even when `/proc` process enumeration is incomplete.

### 9.2 CPU and concurrency

Record process CPU-time deltas in nanoseconds over the monotonic measurement interval. Report total process-tree CPU cores and simulation-worker CPU cores separately; `CPU cores = CPU-time delta in ns / elapsed monotonic time in ns`. Also record per-execution-thread CPU time where available, system CPU load, cgroup CPU quota/throttling, thread counts, nested agent/search thread counts, and configured nested search parallelism. Do not sum overlapping per-Trial process CPU deltas as though they were disjoint. Optional per-thread allocation measurements must be explicitly marked and kept in separate profiled campaigns.

### 9.3 Timings and lifecycle

Record time-to-process-ready, protocol-ready, preflight, game materialization, option mapping/configuration, compilation, Context/Trial initialization, agent initialization, playback, result mapping, agent cleanup, RPC response, and Rust persistence. The authoritative per-Trial worker-execution duration is derived from the same JVM's monotonic `execution_started` and terminal (`execution_completed`, `execution_failed`, or `execution_cancelled`) events and is persisted in `trials.csv` as `workerExecutionDurationNanoseconds`. This is the worker request-execution interval; it excludes coordinator admission and Rust persistence. The existing Ludii playback result duration is a separate metric named `playbackDurationMilliseconds` and must not be used as the total Trial execution time. Keep unassigned/unattributed time explicit rather than silently folding it into playback. Store elapsed resource-sample time as `elapsedNanoseconds`; convert only for human-readable presentation.

For every Trial, retain admission, dispatch, execution, and response timings. At the coordinator, record enqueue, lease, send, response, persistence, slot release, Simulation pause/drain, and finalization timestamps with stable request correlation IDs.

## 10. Machine and build metadata

Every campaign and run must capture:

- Git commit, branch/tag if available, and clean/dirty state;
- process locale environment (`LANG`, `LC_ALL`, and `LC_NUMERIC`) because JVM diagnostic logs may use locale-specific decimal separators;
- hashes of all benchmark runner/test sources, workload fixtures, normalized configurations, agent configuration, and Ludii JAR;
- Rust, Kotlin, Gradle, JDK vendor/version/VM, OS/kernel, architecture, and application build version;
- CPU model, physical/logical core counts, processor affinity, governor/frequency policy, and system load at start;
- total/available physical memory, swap, cgroup v1/v2 memory/CPU limits and current usage, container/process limits, and relevant memory events;
- power profile and power source (AC/battery) where the OS exposes them;
- heap flags, garbage collector, JVM system properties, memory-admission settings, process/shard/slot counts, dispatcher type, and AI nested-parallelism configuration;
- run label, operator notes, start/end timestamps, and any competing workload or environmental interruption.

Missing fields must be `null` with a reason/source status, not silently omitted or filled with an inferred value.

## 11. Statistical analysis and reporting

The independent sample for throughput and process-level peak memory is the repetition, not each Trial within a shared JVM. For every workload/topology/slot point report median, minimum, maximum, sample standard deviation, median absolute deviation, and coefficient of variation across repetitions. Report per-Trial worker-execution p50/p95/p99 using nanosecond source values as secondary distribution metrics; report Ludii playback p50/p95/p99 in milliseconds as a separate metric. Never derive worker execution percentiles from the integer-millisecond playback result.

For **fixed-work**, calculate paired completion-time speedup from the same workload, repetition, and paired Trial-seed set: baseline measured elapsed time divided by candidate measured elapsed time. Also report paired end-to-end completion-time speedup, including startup/preflight/warm-up. Aggregate only fixed-work completion-time ratios across workloads with a clearly labelled statistic (for example geometric mean of per-workload median speedup); never combine workloads by averaging raw seconds. Include per-workload results so an aggregate cannot hide regressions.

For **saturation**, total work scales with global execution slots. Do not call its ratios fixed-work speedups. Report the candidate-to-baseline throughput multiplier, the global-slot scaling factor, and scaling efficiency (`throughput multiplier / slot scaling factor`) separately. Never compare fixed-work completion-time speedup and saturation throughput scaling as if they measured the same quantity.

Five repetitions are the screening minimum. Require at least ten repetitions for close topology decisions, materially noisy workloads, or a coefficient of variation above 5% where practical. Include confidence intervals for paired speedup where sample size supports them; state when the sample is too small for a reliable interval.

The analyzer derives collector count/time deltas per JVM from cumulative MXBean counters instead of summing every sample. It reports heap used/committed/max, non-heap used/committed, per-pool used and reported peak usage, live/peak/started threads, loaded classes and class-load/unload deltas. GC log pause measurements from profiled runs remain separate from MXBean collector counters. HotSpot GC log durations may use either a decimal point or a locale-specific decimal comma; the parser normalizes both forms and environment metadata records the locale variables used by the worker process.

Every report must distinguish:

- fixed-work completion and throughput;
- saturation throughput multiplier, slot-scaling factor, scaling efficiency, and maximum sustainable concurrency;
- end-to-end completion including process startup;
- steady-state measured execution interval;
- simulation-worker memory from build-tool/preflight and validation-harness memory;
- worker request-execution duration in nanoseconds from Ludii playback duration in milliseconds;
- profiled and unprofiled runs;
- Kotlin-only execution and full Rust-to-persistence application execution.

One campaign must use exactly one profiling mode. Unprofiled, JFR, NMT, and combined JFR+NMT measurements are separate campaigns; validation rejects a campaign whose run records disagree with the manifest profiling mode. The profiling mode is not a sample dimension to mix into an unprofiled campaign.

No universal performance improvement percentage is assumed in advance. A topology is accepted only when correctness, resource safety, latency, and useful throughput are considered together.

## 12. Resource safety, stress controls, and abort policy

Before a stress campaign, the runner must calculate and print the effective host/cgroup memory and CPU limits, the application/system reserve, per-process reservation, configured heap, planned process count, planned slot count, and aggregate admission ceiling. Refuse to start a stress point if the effective limit is unknown and the configured policy does not permit it.

The operator must configure a bounded cgroup/container or equivalent process limit for high-concurrency stress. A real saturation campaign is refused unless the current process belongs to a readable cgroup with a finite memory limit, `--max-aggregate-rss` supplies a positive whole-process-tree RSS abort threshold, and `--max-cpu-throttled-usec-delta` supplies a positive cumulative cgroup CPU-throttling threshold. The RSS threshold plus the configured application reserve must fit within the cgroup memory limit. A dry-run still expands and prints the matrix but reports the saturation policy as blocked when any requirement is missing; it never launches work. The RSS abort threshold is evaluated only on complete process-tree RSS samples, never on partial totals. Cgroup memory, OOM events, host/effective available memory, and CPU throttling remain independent safeguards. Define abort thresholds for memory pressure, system available memory, cgroup memory events/OOM, sustained CPU throttling, worker restart loops, and unexpected slot over-admission. The runner must stop dispatch, drain safely where possible, preserve artifacts, and record the exact abort reason. Never continue a stress run after a memory-budget breach to collect a larger failure sample.

Test both finite and unknown memory information, cgroup v1/v2, parent-cgroup limits, host fallback, process spawn denial, reservation release on normal exit, crash, timeout, and packaged application shutdown/restart. Verify the memory estimate against observed RSS/heap; it is an admission estimate, not an OS-enforced RSS limit.

## 13. Fault and lifecycle scenarios

Automate controlled scenarios for:

- a Trial returning success, failure, or cooperative cancellation;
- a synchronous agent call that does not reach a cancellation checkpoint before the deadline;
- worker process exit during an in-flight request;
- RPC connection loss before/after execution completion;
- duplicate request IDs and over-capacity requests;
- slot release after result persistence and not before;
- sidecar/worker simultaneous startup competing for the same memory budget;
- no available Trial-slot or JVM-process capacity and safe queue/backpressure behavior;
- application pause, graceful shutdown, timeout, forced process retirement, and restart;
- one shard failure while another shard has unrelated active Trials;
- cache hit/miss/eviction under concurrent access and active-use protection.

Use deterministic fault injection or bounded test processes. Do not use uncontrolled host-wide OOM as a test technique.

## 14. Artifact layout and schema

The target-architecture campaign uses one canonical report format (`schemaVersion: 1`). Each run creates a unique immutable campaign directory and never overwrites or deletes prior results. Repository-local output must match a `.gitignore` rule; otherwise the runner refuses to start. The default output directory is `/artifacts/backend-validation/`, which is ignored.

The campaign configuration, manifest, run records, validation report, and analysis report all remain at `schemaVersion: 1`; this is an internal artifact contract, not a versioned public API. The per-Trial seed plan is a deliberate breaking change within v1: a manifest is accepted only when every point contains `trialSeeds` and `warmupTrialSeeds` and the manifest declares the per-Trial seed representation. Earlier v1 manifests that stored a Simulation-level `masterSeed`, and artifacts produced under the temporary schema-version-2 experiment, are not upgraded or reused. Start a new campaign instead.

```text
backend-validation/<campaign-id>/
  campaign-manifest.json
  environment.json
  configuration.json
  summary.json
  summary.csv
  validation.json
  runs/<workload>/<topology>/<slots>/<repetition>/
    run.json
    trials.csv
    resources-50ms.csv
    events/<shard-id>.jsonl
    logs/coordinator.log
    logs/shard-<id>.stdout.log
    logs/shard-<id>.stderr.log
    snapshots/<process-id>-<phase>.json
    profiles/                 # only for separate diagnostic campaigns
```

`campaign-manifest.json` must record the configuration fingerprint, source/build hashes, expected matrix points, status and attempt count per point, artifact paths/hashes, start/end times, and resume history. The replacement runner has one canonical manifest and report shape; it does not read or upgrade historical report schemas. Write manifests and individual report files atomically. A resumed campaign may skip a point only when its full configuration fingerprint and every required artifact validate.

`validation.json` must list all invariants checked, counts, failures, missing/partial artifacts, event-trace validation, and whether the campaign is eligible for analysis. An incomplete campaign must not produce a success-labelled aggregate summary.

`trials.csv` stores `workerExecutionDurationNanoseconds` from the authoritative same-JVM event interval and `playbackDurationMilliseconds` from the persisted Ludii playback result. `resources-50ms.csv` stores `elapsedNanoseconds`, per-process `processRole` (`simulation-worker`, `build-tool`, `validation-harness`, or `other`), explicit `processTreeRssSampleComplete`/`processTreeCpuSampleComplete` flags, and repeated per-sample totals for each role and the full process tree. The analyzer uses only complete process-tree snapshots for process-tree/role RSS and CPU peaks, reports complete and incomplete sample counts, and retains independent cgroup memory observations. Legacy ambiguous fields such as `durationMilliseconds`, `aggregateTreeRssBytes`, and `elapsedMilliseconds` are not accepted by the current v1 artifact contract.

## 15. Proposed runner interface

The repository-root orchestration entry point is `scripts/run_backend_validation.py`. It provides explicit `run`, `validate`, and `analyze` subcommands:

```sh
python3 scripts/run_backend_validation.py validate --campaign <campaign-dir>
python3 scripts/run_backend_validation.py run --config scripts/backend-validation/final-architecture.json --dry-run
python3 scripts/run_backend_validation.py analyze --campaign <campaign-dir>
```

The tracked configuration file, not shell environment alone, is authoritative for the experiment matrix. The CLI supports controlled overrides for workload subset, topology/slot matrix, repetitions, total Trials, heap/JVM flags, resource budget, run label, output directory, and profiling mode. There is no operator-supplied seed base: the runner generates a fresh cryptographically random per-Trial seed plan and stores it in the campaign manifest for resume. It must support safe resume and an explicit `--no-resume`; never default to deleting old outputs. `--stop-on-error` should preserve artifacts and stop dispatch after a failed point. A `--dry-run` must show the complete matrix and resource budget without launching workloads.

Keep orchestration, execution, validation, and analysis separate:

- Python (or an equally maintainable repository-standard runner) owns matrix expansion, process orchestration, manifest/resume, artifact validation, and analysis;
- the production Rust/Kotlin path executes the end-to-end workload;
- the JVM event tracer emits authoritative per-shard concurrency events and one-second heap, non-heap, pool, GC, class-loading, and thread samples;
- Rust emits coordinator/lease/persistence events from its own monotonic clock;
- analysis consumes immutable artifacts and must not need to rerun Trials.

The runner, canonical schema, CLI, instrumentation, validators, and analyzer are implemented for Phase 6. Historical report readers are intentionally not supported. The runner checks that repository-local output is ignored and refuses campaign execution until the architecture-freeze gate passes.

## 16. Execution order and final acceptance

Before Phase 5 architecture freeze, the implementation work is limited to tooling, synthetic fixtures, CLI dry-runs, and validator/analyzer tests that do not launch Ludii. Once the freeze gate passes, run the campaign sequence:

1. Run a tiny one-workload, one-slot, one-repetition smoke campaign through the final Rust-to-Kotlin path.
2. Run the full unit/component/end-to-end correctness and Ludii concurrency certification matrix.
3. Run fixed-work comparisons across implemented topologies with identical Trial IDs/seeds.
4. Run saturation and resource campaigns under explicit memory/CPU limits.
5. Review resource attribution, Trial execution-time precision, and mode-specific analysis before accepting benchmark results; add additional reviewed workloads, including heavier agent/search and different game-type fixtures, before generalizing a topology decision beyond the currently verified workload.
6. Run JFR and NMT/thread-allocation diagnostics in separate profiling campaigns, never mixed with unprofiled repetitions.
7. Run packaged-process lifetime, shutdown/restart, memory reservation, and fault-injection acceptance.
8. Generate a final architecture decision report with per-workload performance, resource, correctness, and operational trade-offs.

Current executable checks are `python3 -m unittest discover -s scripts/tests -v`, `python3 -m py_compile scripts/run_backend_validation.py scripts/tests/test_backend_validation.py`, and `python3 scripts/run_backend_validation.py run --config scripts/backend-validation/final-architecture.json --dry-run`. Real `run` commands require the freeze marker to record `status: frozen` and all five focused validation gates as `passed`.

The final acceptance gates are:

- no missing, duplicate, or incorrectly attributed Trial results;
- unique immutable per-Simulation Trial seeds, paired fixed-work seed plans, and proven application of the exact persisted seed inputs;
- no shared mutable Ludii Trial state;
- event traces prove requested same-JVM overlap and no slot over-admission;
- all accepted/rejected/failed/cancelled requests have valid lifecycle traces and slot-release behavior;
- Rust persistence, pause/drain, process failure, and recovery behavior remain correct;
- no worker is admitted beyond the configured aggregate memory/CPU policy, and packaged process reservations track actual process lifetime;
- no OOM/host-exhaustion event under the approved test budget;
- measured performance improvements are repeatable and do not hide material per-workload regressions or unacceptable p95/p99 latency;
- all artifacts, metadata, hashes, validation output, and analysis are complete and reproducible.

Production multi-slot defaults and adaptive topology selection remain disabled until these gates pass. If a workload fails certification, keep it on a safe one-slot or isolated process path and report that limitation explicitly.
