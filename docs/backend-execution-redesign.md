# Volvelle Backend Execution Redesign RFC

- **Status:** Proposed
- **Scope:** Simulation execution backend, JVM process model, memory management, and Ludii integration
- **Compatibility baseline:** Volvelle source snapshot and Ludii 1.3.14
- **Core constraint:** Volvelle must not modify Ludii source code, create a modified distribution, or maintain a fork. Adapter-side orchestration and overrides are permitted only through supported public APIs.

## 1. Executive summary

Volvelle currently obtains trial parallelism by running multiple long-lived JVM worker processes. Each process reuses its runtime for subsequent requests, but has its own Java heap, class metadata, static state, and native runtime overhead. On some workloads, an individual process has reportedly consumed up to approximately 4 GiB, making a high worker count capable of exhausting host memory.

The redesign should reduce duplicated runtime overhead without compromising independent trial outcomes, lifecycle correctness, or the integrity of the unmodified Ludii dependency.

The preferred direction is to investigate a **shared JVM service with bounded concurrent trial execution**, while keeping Rust responsible for scheduling, persistence, resource budgets, and process supervision, and Kotlin responsible for adapting and invoking Ludii.

This is a target to validate, not an assumption that Ludii is thread-safe. Ludii 1.3.14 contains process-global and mutable state that may constrain safe concurrent use. Since Ludii cannot be modified, any isolation or seeding solution must be implemented above Ludii through supported APIs, separate object instances, synchronization, or process boundaries. If those mechanisms cannot provide the required correctness, Volvelle must retain multiple JVM processes (but use fewer, memory-bounded processes) rather than introduce unsafe concurrency.

A separate non-negotiable requirement is that **every Trial has its own seed**. Distinct trials in a Simulation must not accidentally share the same random stream merely because they share a JVM. The adapter must apply the trial seed wherever Ludii exposes a supported mechanism. It must also report limitations when an AI’s internal randomness cannot be controlled through its public API; it must not claim full reproducibility where that is not guaranteed.

## 2. Goals

1. Reduce peak memory consumption, especially duplicated JVM/runtime memory.
2. Preserve parallel execution of independent Trials where correctness permits.
3. Preserve an independent seed for every Trial.
4. Share only resources that are demonstrably safe to share.
5. Keep Rust authoritative for simulation scheduling, persistence, admission control, and process lifecycle.
6. Keep Ludii execution and game semantics inside the unmodified Ludii runtime, invoked through the Kotlin adapter.
7. Bound memory and concurrency so Volvelle does not overwhelm the host machine.
8. Preserve existing pause, resume, cancellation, shutdown, recovery, and result-persistence semantics.
9. Establish benchmark evidence before selecting production defaults.

## 3. Non-goals and hard constraints

### 3.1 Ludii must remain unmodified

The Ludii dependency is licensed CC BY-ND-NC. For this project, the implementation boundary is strict:

- Do not edit Ludii Java source.
- Do not patch Ludii classes or bytecode.
- Do not build or distribute a modified Ludii JAR.
- Do not maintain a Volvelle-specific Ludii fork or derivative version.
- Do not rely on reflection, instrumentation, unsafe access, or runtime bytecode rewriting to alter Ludii internals.
- Do not describe adapter code as a Ludii patch.

Volvelle may implement adapter-side overrides, wrappers, request preparation, object ownership, scheduling, and use of supported Ludii APIs. Before depending on an API, verify that it is public/supported in the exact Ludii 1.3.14 artifact.

If a required behavior cannot be achieved through the adapter and supported APIs, the design must adapt around that limitation (for example, by serializing access or using process isolation), not by modifying Ludii.

### 3.2 Preserve independent trial randomness

Each Trial must receive its own seed. This is part of the experiment’s semantics, not merely an implementation detail.

For each Trial:

- The game/context seed must be derived from or assigned from that Trial’s persisted seed.
- Different Trials must not reuse the same mutable RNG instance or random stream accidentally.
- Parallel execution must not make one Trial’s random draws consume another Trial’s random stream, to the extent the exposed Ludii APIs permit control.
- Agent-specific randomness must be investigated separately from game/context randomness.
- The recorded seed must describe what Volvelle actually controls; do not overstate deterministic replay.

A Trial seed does not automatically seed every AI. The current adapter documentation states that registered Ludii AIs do not expose a supported seed setter in general, and some strategies use `ThreadLocalRandom`. This limitation must remain explicit until a supported adapter-level solution is demonstrated for a particular agent.

## 4. Current implementation

The source snapshot shows the following architecture:

- Rust owns the persistent simulation FIFO, dispatch, worker-pool coordination, lifecycle, and result persistence.
- `client/src-tauri/src/features/simulations/worker_pool.rs` manages reusable isolated worker processes and leases.
- `client/src-tauri/src/integrations/ludii.rs` launches the simulation-worker JVM and communicates through JSON-RPC.
- Kotlin’s `ApplicationOfSimulationWorker` currently creates a single-thread executor. A worker process handles one Trial request at a time, then can be reused.
- `ExecutorOfLudiiTrial` validates a request, loads a configured game, initializes a Context and Trial, restores the Context RNG state from `request.seedOfGame`, constructs fresh agents, executes playback, maps the outcome, and closes the agents.
- `LoaderOfLudiiGame` materializes source in a temporary directory. `loadConfigured()` loads the default game to map option selections, and loads the configured game again when native settings are nonempty.

The current model provides strong process-level isolation, but duplicates JVM heaps and runtime state across workers. The Rust worker count is therefore also the number of JVM processes.

## 5. Ludii 1.3.14 constraints relevant to concurrency

Inspection of the supplied Ludii 1.3.14 source JAR identifies mutable state that must be considered before enabling concurrent Trials in one JVM.

### 5.1 Context random state

`other.context.Context` declares a static `sharedRNG` (`SplitMix64`). The Context copy constructor uses this shared generator when constructing copied contexts. This is relevant because game/search code can copy Context objects.

The current Volvelle adapter restores the Trial’s requested seed into `context.rng()` during Trial initialization. That establishes a per-Trial seed for that Context RNG. It does **not**, by itself, prove that every random operation performed by Ludii or an AI uses that per-Trial RNG. In particular, the static shared generator used by Context copies requires further analysis.

Because Ludii cannot be changed, the adapter must not assume it can replace this private/process-global state. Investigate only supported API-level options. If no supported way exists to isolate the relevant random stream, then safe parallel execution may require serialization around the affected code or separate JVM processes. Thread-local adapter RNGs do not solve a static RNG inside Ludii unless Ludii’s public APIs actually route the relevant draws through the adapter-provided generator.

### 5.2 Mutable Game state

`game.Game` contains a mutable `startContext` cache, and `Game.start(context)` initializes or reuses it. Do not concurrently call `start()` on the same Game instance unless thread safety is established from the public contract and testing.

Initial safe policy:

- Each concurrently executing Trial receives its own Game instance.
- A Game instance is not used by two active Trials at once.
- Do not share compiled `Game` objects across execution threads as an initial optimization.
- Reuse a Game instance sequentially only after verifying that repeated starts are correct for all supported game features and do not leak state between Trials.

This policy may limit how much compiled-game memory can be shared. That trade-off is preferable to corrupting experiment results.

### 5.3 AI instances and search resources

Preserve the current behavior of creating fresh AI instances for each Trial and closing them after execution. Do not share mutable AI instances, search trees, or agent-owned thread pools between Trials.

Some agents may have their own internal parallelism. Effective concurrency must account for nested AI threads: four concurrent Trials each launching multiple search threads can oversubscribe CPU and memory.

### 5.4 Static caches and registries

Audit static state in the Ludii classes used by supported games and agents. The audit is read-only: it informs Volvelle’s adapter policy and test coverage; it does not authorize modifying Ludii. Class registries and caches may be shared only if their initialization and concurrent read behavior are safe. If a component is mutable and has no supported isolation mechanism, constrain its use through the adapter or process topology.

## 6. Target architecture

### 6.1 Responsibilities

**Rust remains the application execution authority:** - Simulation FIFO and lifecycle. - Trial identity, seed assignment, and dispatch. - SQLite persistence and result association. - Admission control and global resource budget. - JVM process supervision, restart, and health state. - Machine telemetry and user-configured concurrency limits.

**Kotlin remains the Ludii adapter/runtime:** - JSON-RPC service and request validation. - Source materialization and game loading. - Option mapping and configuration. - Context/Trial initialization. - Applying the per-Trial seed through supported APIs. - Agent construction, execution, cleanup, and result extraction. - Any adapter-side caching that has a verified ownership/lifetime contract.

Do not move game rules, legal move generation, Ludii AI execution, Context construction, or Trial execution into Rust. These are Ludii responsibilities and moving them would amount to reimplementing engine behavior.

### 6.2 Separate process count from Trial concurrency

The current design conflates JVM worker count and concurrent Trial count. The redesigned model should distinguish:

- **JVM process count:** number of supervised Ludii runtimes.
- **Execution slots per JVM:** maximum number of simultaneous Trial requests accepted by that runtime.
- **Global Trial concurrency:** total number of active Trials across all JVMs.

A JVM shard may host multiple execution slots only after the shared-state and random-seed constraints are satisfied. The architecture must support a conservative configuration with one slot per JVM and a multi-shard fallback.

### 6.3 Preferred topology, conditional on validation

``` text
Rust simulation coordinator
  - persistent FIFO
  - global memory/CPU budget
  - trial seed and identity
  - result persistence
  - process supervision
          |
          +---------------------------+
          |                           |
          v                           v
  Supervised JVM service A     (optional JVM service B)
  bounded execution slots      bounded execution slots
          |                           |
     Trial-local state           Trial-local state
     Game instance               Game instance
     Context + RNG               Context + RNG
     Trial + agents              Trial + agents
```

The first prototype should test one shared JVM. Production may use one JVM or a small number of JVM shards depending on correctness, memory, throughput, and fault-containment measurements.

**Important:** a multi-threaded executor is not sufficient by itself. It is enabled only after concurrent Ludii execution and per-Trial randomness have passed the safety tests in Section 10.

## 7. Memory management and admission control

A shared JVM reduces duplicated process/runtime overhead, but does not eliminate per-Trial allocations. A Trial may allocate contexts, game state, move collections, search trees, transposition data, and agent-specific structures.

Conceptually:

``` text
Total process memory =
    shared JVM/runtime memory
  + sum(active Trial memory)
  + native memory
```

### 7.1 Immediate mitigation for the existing architecture

Before changing the process model:

- Set explicit JVM heap limits rather than relying on ergonomically chosen defaults.
- Calculate a global execution memory budget and divide it across active JVMs.
- Reserve headroom for native allocations, thread stacks, metaspace, code cache, the Rust application, and the operating system.
- Bound process count using both CPU and memory.
- Make the default worker count conservative.
- Expose configured and effective concurrency separately.

`-Xmx` caps Java heap, not total process RSS. Do not treat it as a complete process memory limit.

### 7.2 Shared-JVM admission control

For a shared JVM:

- Apply one explicit heap limit to the JVM.
- Set a global maximum number of execution slots.
- Use a bounded request queue and explicit backpressure.
- Reserve memory for the desktop application and OS.
- Stop admitting new Trials under sustained memory pressure.
- Use hysteresis to avoid rapid concurrency oscillation.
- Never increase concurrency solely because CPU cores are available.

A conceptual capacity estimate is:

``` text
effective Trial concurrency =
  min(user limit, CPU limit, memory-derived limit)
```

The memory-derived limit must use conservative measurements for representative game/agent combinations, not a universal average. A shared heap cannot enforce a hard per-Trial memory quota. If stronger containment is required, use separate JVM shards and OS-level process limits where available.

### 7.3 Diagnostics

Collect, at minimum:

- JVM heap used, committed, and maximum.
- Process RSS/private memory.
- GC count, duration, and pause time.
- Thread count and loaded class count.
- Native memory diagnostics in profiling runs.
- Trial duration, allocation behavior, and throughput.
- Game compilation/preparation duration.
- Available system memory.

Use Java Flight Recorder for allocation, GC, thread, and hotspot profiling. Use Native Memory Tracking selectively in diagnostic runs because it has overhead and does not account for every native allocation.

## 8. Game preparation and caching

The current loader materializes a temporary `.lud` source directory for each Trial. For nonempty option selections, it loads the default game to map selections and then loads the configured game. This may repeat work for every Trial of the same Variant.

Investigate optimizations in this order:

1. **Cache option mapping/preparation metadata.** Cache only immutable mapping results keyed by source identity/version and relevant option metadata.
2. **Avoid redundant source work where supported.** Reuse immutable source content and avoid repeated parsing/mapping if Ludii’s public loading API permits it.
3. **Measure compilation cost.** Establish whether game compilation is a material part of Trial time and memory.
4. **Evaluate lane-local Game reuse.** A compiled Game may be cached only within an execution lane and reused sequentially after correctness tests. Never share one mutable Game concurrently.
5. **Evaluate immutable compiled-definition sharing only if Ludii’s public API explicitly supports it.** Do not infer that a `Game` is immutable.

Any cache must be bounded by count and/or estimated memory, keyed by all relevant source/configuration/version inputs, and have explicit eviction rules. Never evict an object currently in use. Confirm that temporary source files can be removed after loading; do not assume compiled objects never refer back to source resources.

A prepared-Variant API may be useful at the Volvelle adapter boundary, but it must not imply that one mutable Game object is safe for concurrent Trials.

## 9. Alternatives

| Approach                                            | Memory effect                                                                 | Correctness/fault considerations                                                      | Position                                   |
|:----------------------------------------------------|:------------------------------------------------------------------------------|:--------------------------------------------------------------------------------------|:-------------------------------------------|
| One JVM, bounded concurrent threads                 | Avoids duplicated JVM heaps and runtime state                                 | Requires Ludii shared-state and RNG safety; one crash affects all active Trials       | Preferred prototype, conditional           |
| Small number of JVM shards, multiple slots each     | Shares runtime within each shard; less duplication than one process per Trial | Smaller failure radius; still requires thread-safety within each shard                | Strong fallback/possible production choice |
| One JVM per Trial worker with explicit heap limits  | No runtime sharing; caps heap growth                                          | Preserves current process isolation but retains duplicated memory                     | Immediate mitigation only                  |
| One JVM per process, one slot each, fewer processes | Lower aggregate memory through lower concurrency                              | Preserves strongest isolation; throughput may fall                                    | Safe fallback                              |
| AppCDS across JVMs                                  | Can share class metadata; does not share ordinary Java object heaps           | Compatible with process isolation; does not solve duplicated game/Trial object graphs | Secondary optimization                     |
| JNI embedding into Rust                             | Does not inherently reduce memory versus one supervised JVM                   | Makes crash and lifecycle isolation harder                                            | Not recommended                            |
| Native Image or Rust reimplementation               | Uncertain benefits and high compatibility cost                                | Significant reflection/dynamic-loading or engine-equivalence risks                    | Out of scope                               |

## 10. Required experiments and acceptance tests

### 10.1 Baseline benchmark

Run the current implementation at concurrency 1, 2, 4, 8, and 12 with identical workloads. Include:

- Small and large games.
- Random and computationally expensive agents (including MCTS).
- Stochastic games.
- Variants with and without option overrides.
- Short and long Trials.

Record peak process RSS, aggregate application memory, heap, GC, throughput, and per-Trial duration. Distinguish heap from total process memory.

### 10.2 Seed correctness

- Every Trial receives a distinct persisted seed according to the existing seed-generation policy.
- The adapter applies that seed to the Trial’s game/context RNG through the supported Ludii API.
- Tests verify that Trials do not share a mutable RNG instance unintentionally.
- Investigate whether Context copies and relevant search paths use the static shared generator.
- Inspect each supported AI’s seedability. Do not claim that a Trial seed controls AI-internal randomness unless verified.
- Compare sequential and concurrent executions to detect cross-Trial random-stream interference.
- If the static RNG cannot be isolated through supported APIs, test whether serialization around affected operations is sufficient. If not, use separate JVMs for the affected execution mode.

### 10.3 Concurrency safety

- No Game instance is used concurrently by two Trials.
- Context, Trial, agents, and search resources are Trial-owned.
- No AI instance or search tree is shared between Trials.
- Audit static mutable state used by supported games and agents.
- Exercise simultaneous game starts, stochastic moves, MCTS, exceptions, and cleanup.
- Run long stress tests and inspect for retained memory growth.

### 10.4 Lifecycle and fault handling

Preserve existing semantics:

- Pause stops new dispatch and drains active work before reporting paused.
- Resume returns the Simulation to the queue according to existing policy.
- Shutdown drains or safely pauses active execution.
- A failed JVM marks all affected in-flight Trials consistently; unrelated queued work remains intact.
- A failed Trial does not corrupt another Trial’s response or result association.
- Cache eviction never affects active executions.
- SQLite persistence remains owned by Rust.

### 10.5 Performance acceptance

Compare old and new designs at equivalent workloads. Report:

- Aggregate peak RSS and per-process RSS.
- Peak and steady-state Java heap.
- Trials completed per minute.
- Trials per GiB of peak memory.
- Compilation/preparation time.
- GC pause and allocation metrics.
- Failure/recovery behavior.

Do not set a fixed percentage improvement target until the baseline is measured. The redesign must demonstrate a meaningful reduction in aggregate memory without unacceptable throughput or correctness regressions.

## 11. Phased migration plan

### Phase 0 — Baseline and runtime diagnostics

- Add benchmark workloads and repeatable measurement procedure.
- Capture JVM heap and process memory separately.
- Measure current per-process startup, compilation, and Trial costs.
- Identify high-memory games and agents.

**Exit:** reproducible baseline report.

### Phase 1 — Immediate memory safeguards

- Add explicit JVM heap settings.
- Introduce a global memory budget for current worker processes.
- Derive conservative process concurrency from CPU and memory.
- Reserve host memory and expose effective concurrency.

**Exit:** existing architecture no longer launches a CPU-derived number of unbounded JVM heaps.

### Phase 2 — Adapter-level concurrency and seed investigation

- Verify LSP4J concurrent request handling and Rust RPC peer behavior.
- Prototype bounded concurrent requests in the Kotlin service.
- Audit Context RNG behavior and each supported AI’s seedability.
- Test adapter-only isolation options using supported Ludii APIs.
- Test Game-per-Trial ownership and sequential reuse.

**Exit:** documented proof of which workloads can safely execute concurrently in one JVM, and which must remain isolated.

### Phase 3 — Shared-JVM prototype

- Implement a bounded executor and bounded inbound queue.
- Separate JVM process count from execution-slot count in Rust.
- Add explicit request identity and robust in-flight request tracking.
- Preserve Trial seed and result association.
- Keep concurrency disabled or set to one for any workload not yet certified safe.

**Exit:** prototype can execute multiple certified-safe Trials in one JVM.

### Phase 4 — Preparation and cache optimization

- Cache immutable option mapping metadata.
- Measure and reduce repeated source materialization/compilation where supported.
- Prototype bounded lane-local compiled Game reuse.
- Add cache lifecycle, ownership, and eviction tests.

**Exit:** reduced repeated preparation cost without sharing mutable Game instances concurrently.

### Phase 5 — Resource-aware production topology

- Add memory-aware admission control.
- Select one JVM or a small number of JVM shards from benchmark evidence.
- Add health checks, restart, and in-flight Trial recovery.
- Tune concurrency for CPU, heap, native memory, and nested AI parallelism.

**Exit:** production execution topology is selected based on measured memory, throughput, correctness, and failure containment.

## 12. Key design decisions

1. **No Ludii modifications.** The exact third-party Ludii distribution remains unmodified. All integration changes stay in Volvelle’s Rust/Kotlin code.
2. **Every Trial has its own seed.** Per-Trial game/context seeding is mandatory. AI-internal seedability is reported accurately per agent.
3. **Rust owns orchestration and budgets.** Rust determines what runs and how much capacity is admitted.
4. **Kotlin owns Ludii execution.** Kotlin prepares and executes Trials through Ludii’s supported APIs.
5. **Game instances are not shared concurrently.** Start with one Game per active Trial or execution lane.
6. **Shared JVM concurrency is conditional.** It is enabled only for workloads that pass the RNG and shared-state safety investigation.
7. **Process shards remain a first-class option.** If adapter-only isolation cannot safely control Ludii’s process-global state, retain process isolation for affected workloads.
8. **Measure before tuning.** Do not select heap, concurrency, shard count, or cache sizes from CPU count alone.

## 13. Open questions

- Does the exact LSP4J version and Rust RPC implementation support multiple concurrent requests over one worker connection without response mix-ups?
- Can all relevant Ludii random operations be controlled through supported APIs, or does the static Context RNG affect search paths in ways the adapter cannot isolate?
- Which registered agents expose supported seed controls, and which use independent randomness such as `ThreadLocalRandom`?
- Which supported games or agents mutate static caches during execution?
- How much of the observed per-process memory is heap, native memory, loaded classes, compiled game data, and search state?
- Can compiled Game objects be reused sequentially without state leakage, and do any games depend on temporary source resources after loading?
- Does a single JVM’s GC behavior remain acceptable under multiple large concurrent Trials?
- Is one JVM sufficient, or do two/three JVM shards provide a better balance of memory sharing and failure containment?

## Recommendation

Proceed with immediate heap/concurrency safeguards, then build a measured shared-JVM prototype. Do not enable general multi-threaded Ludii execution until adapter-only seed isolation and shared-state safety are demonstrated. If the unmodified Ludii API does not permit safe isolation of a process-global random source, preserve independent JVMs for affected workloads and reduce their count through memory-aware scheduling. The licensing constraint is an architectural boundary, not something to work around.
