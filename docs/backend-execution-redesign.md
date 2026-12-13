# Volvelle Backend Execution Redesign RFC

- **Status:** Proposed — Phase 0.5 heap and admission guardrails are implemented in source; capped-heap benchmark/stress exit criteria remain outstanding; Phase 1 has not started
- **Priority:** Concurrent Trial execution and parallel throughput first; memory efficiency and fault isolation are co-equal constraints
- **Compatibility baseline:** Current Volvelle source snapshot and unmodified Ludii 1.3.14
- **Hard licensing boundary:** Volvelle must not modify Ludii source, bytecode, or distributed artifacts, and must not maintain a derivative Ludii build

## 1. Decision summary

Volvelle should move from a process-per-concurrent-Trial model toward **a coroutine-managed execution service that can run multiple independent Trials concurrently inside each supervised JVM**. Rust remains the global scheduler and resource authority. Kotlin becomes the owner of the long-lived Ludii runtime and its bounded concurrent execution slots.

The target is not “one JVM at any cost”. The production topology will be selected from measured alternatives:

1. One JVM with multiple coroutine-managed execution slots.
2. A small number of supervised JVM shards, each with multiple slots.
3. Separate JVMs for workloads that cannot safely execute concurrently in one process through supported Ludii APIs.

The number of JVM processes and the number of concurrent Trials become separate configuration and scheduling dimensions.

**Concurrency is the primary optimization target.** The success metric is useful parallel throughput under a safe memory budget, not simply fewer JVM processes. A shared JVM reduces duplicated runtime memory, but it does not remove Trial-specific search trees, Contexts, game state, or AI allocations.

No concurrent Trial execution is enabled merely by introducing coroutines. A workload is eligible for shared-JVM parallelism only after its Ludii state ownership, random-source behavior, agent lifecycle, and RPC concurrency have passed the certification tests in this document.

## 2. Objectives and non-negotiable invariants

### 2.1 Objectives, in priority order

1. Increase useful concurrent Trial execution and improve throughput scaling.
2. Reduce duplicated JVM/runtime memory by sharing a long-lived runtime across independent execution slots.
3. Preserve independent Trial state and seed assignment regardless of worker count, coroutine scheduling, process ID, or completion order.
4. Prevent CPU, heap, native memory, and nested AI parallelism from oversubscribing the host.
5. Preserve fault containment and the existing Rust-owned Simulation lifecycle.
6. Reduce repeated game preparation and compilation where the public Ludii APIs allow it.
7. Make concurrency behavior observable and benchmarkable.

### 2.2 Ludii must remain unmodified

Ludii is licensed CC BY-ND-NC. Volvelle must:

- Use the supplied, unmodified Ludii dependency.
- Never edit Ludii Java source or bytecode.
- Never build or distribute a modified Ludii JAR.
- Never maintain a Volvelle-specific Ludii fork or derivative.
- Never use reflection, instrumentation, unsafe access, agents, or classloader tricks to mutate Ludii internals or bypass its license boundary.

Adapter-side wrappers, request preparation, object ownership, synchronization, scheduling, and supported public API calls are permitted. Every API relied upon must be verified against the exact Ludii 1.3.14 artifact. If an isolation or seeding requirement cannot be satisfied through supported APIs, Volvelle must use a safer execution topology; it must not modify Ludii to make the design work.

### 2.3 Each Trial owns an independent seed

Every Trial receives its own persisted game seed. Seed derivation must depend on stable experiment identity (master seed, Trial number/ID, derivation version, and purpose), never on worker index, process ID, coroutine, dispatcher thread, dispatch order, or completion order.

The adapter must apply the Trial game seed through the supported Ludii Context RNG API. A seed is not a promise that every registered Ludii AI is deterministic: the current adapter does not consume all request playout/per-agent seed fields, and some registered agents use randomness not controlled by Volvelle's public API. Reports and UI must describe this limitation accurately.

No `ThreadLocal`, `ThreadLocalRandom`, coroutine identity, or dispatcher thread is a substitute for an explicit Trial-owned random source. Coroutines may resume on different worker threads; Trial identity and seeds must remain ordinary immutable request/execution data.

### 2.4 Trial state is isolated

Each active Trial owns its mutable:

- `Game` instance initially, until any broader reuse contract is proven;
- `Context` and `Trial`;
- game/context RNG state controlled by Volvelle;
- AI instances, search trees, and agent-owned resources;
- playback counters and result accumulator.

A mutable `Game` instance must not be used by two active Trials concurrently. Ludii `Game.start()` writes a `startContext` cache into the Game instance. Sequential reuse may be investigated separately, but is not assumed safe until reset/reuse tests pass.

## 3. What the completed baseline says

The 2026-12-13 saturation campaign completed nine workloads at 1/2/4 process-per-worker JVMs, with five repetitions and 50 measured Trials per worker (135 completed points, 15,750 measured Trials). It is the current repeated baseline, but it is **not** a fixed-work comparison: total work scales with worker count. It also runs one Trial per JVM and says nothing about same-JVM concurrency. The full environment, throughput/RSS table, p95 latency, host free-memory, heap ceiling, and analysis are authoritative in [Backend execution baseline, Section 9](backend-execution-baseline.md#9-completed-saturation-campaign-2026-12-13).

The main decision-relevant observations are:

- Four JVMs materially improved measured throughput from two only for Hex Random (+35.1%), Hex UCT (+73.8%), and Minesweeper Random (+36.5%). Gavalata and Fox and Geese improved modestly; Tic-Tac-Toe Random, Tic-Tac-Toe UCT, and Bajr regressed; Rock-Paper-Scissors was flat.
- Peak aggregate worker RSS rose by about 1.95×–2.49× from two to four JVMs, and p95 Trial duration increased in all nine workloads. A CPU-derived “one process per logical CPU” policy is therefore not a measured universal optimum.
- In the representative Hex UCT run, accumulated `GAME_PREPARATION` time was about 34.24 seconds across 200 Trials, versus about 69.95 seconds of accumulated `PLAYBACK`. Treat these as summed per-Trial phase durations, not wall-clock time; preparation reuse is worth measuring, but must not introduce shared mutable Trial state.
- Hex UCT at four workers reached a median minimum host free-memory level of about 0.57 GiB (0.22 GiB minimum across repetitions); Hex Random reached 0.94 GiB median (0.24 GiB minimum). This occurred on a 30.62 GiB host with no cgroup limits reported.
- Every worker JVM reported a maximum heap of 7.66 GiB, with no explicit heap arguments. This is consistent with the HotSpot 25% `MaxRAMPercentage` default, not actual heap use. Four such independent heap ceilings sum to the host's entire 30.62 GiB physical RAM before accounting for native memory, the OS, or other applications.

**Decision:** preserve process-per-worker as the reference topology and do not raise production worker defaults or enable shared-JVM parallelism on the strength of this campaign. Phase 0.5 has since added explicit per-JVM heap settings and Rust-owned machine-wide admission in source; capped-heap benchmark and stress evidence is still required before increasing production concurrency. A one-slot coroutine execution foundation may proceed; topology selection still needs fixed-work evidence and Ludii/RPC concurrency certification.

The report bundle was supplied separately from the source archive. Its metadata records the campaign commit as dirty; the four key execution/benchmark source hashes match this source snapshot. Treat this as a reproducible evidence bundle tied to those file hashes, not as proof that every file in the dirty working tree is represented by this archive.

## 4. Current implementation and bottleneck

The current implementation has these boundaries:

- Rust owns the durable Simulation FIFO, lifecycle, Trial assignment, result persistence, worker process pool, and one global JVM memory-admission controller shared by the sidecar and worker processes.
- `client/src-tauri/src/features/simulations/worker_pool.rs` leases reusable worker processes; the configured worker capacity is the maximum number of simulation-worker JVMs before a process start is checked against the shared admission controller.
- `client/src-tauri/src/infrastructure/jvm_memory.rs` derives the startup heap and aggregate memory budget, accounts for native/JVM and OS/application headroom, and atomically reserves a process slot before launch.
- `client/src-tauri/src/integrations/ludii.rs` launches both sidecar and worker JVMs with the same explicit `-Xmx` and memory reservation, then manages their JSON-RPC connections.
- `ApplicationOfSimulationWorker` creates a single-thread executor. Each process handles one Trial at a time and can be reused for later requests.
- Kotlin's `ImplementationOfLudiiSimulationService` exposes a `CompletableFuture` by scheduling the synchronous `ExecutorOfLudiiTrial.execute()` on a Java `Executor`.
- `ExecutorOfLudiiTrial` loads a configured Ludii Game, creates Context/Trial and fresh agents, applies the game seed to the Context RNG, performs playback, maps the outcome, and closes the agents.
- `LoaderOfLudiiGame` writes the source to a temporary file. Its configured-load path inspects the default Game to map structured Option–Item selections and may compile the configured Game separately.

The current structure has good process isolation and simple failure semantics, but it duplicates JVM heaps, class metadata, JIT state, native runtime allocations, Ludii static registries, and per-process compilation/cache state.

## 5. Target architecture: concurrency-first Kotlin runtime

### 5.1 Responsibility split

**Rust remains the global authority:**

- Persistent Simulation FIFO and lifecycle transitions.
- Stable Trial IDs and per-Trial seeds.
- Global admission control and machine-wide memory/CPU budget.
- Selection of JVM process shards and concurrent execution slots.
- Worker health, process supervision, restart, and recovery.
- SQLite persistence, result association, and progress events.

**Kotlin owns each supervised Ludii runtime:**

- JSON-RPC request handling and bounded in-flight request admission.
- Coroutine lifecycle and bounded execution dispatcher.
- Game source materialization and Ludii loading/compilation.
- Context/Trial/agent construction and disposal.
- Applying Trial seeds through supported Ludii APIs.
- Playback, result extraction, and adapter-side caches with explicit ownership.
- Runtime telemetry needed to report JVM-local memory, GC, thread, and execution metrics.

Do not move rule evaluation, legal move generation, Ludii Context/Trial semantics, or AI execution into Rust. Reimplementing them would amount to building another engine and would jeopardize compatibility.

### 5.2 Separate process count from execution concurrency

The redesigned scheduler must represent three independent values:

- **JVM shard count:** number of supervised Kotlin/Ludii processes.
- **Slots per JVM:** maximum number of concurrent Trials admitted to one process.
- **Global Trial concurrency:** aggregate number of active Trials across all shards.

`globalTrialConcurrency = sum(slots currently admitted across healthy shards)`; it is not necessarily `shardCount × configuredSlots` during startup, degradation, or memory pressure.

Initial candidates to benchmark are:

| Topology | Process count | Slots per process | Global concurrent Trials |
| --- | ---: | ---: | ---: |
| Current isolation baseline | N | 1 | N |
| Shared runtime | 1 | N | N |
| Two-shard hybrid | 2 | N/2 each | N |
| General sharded runtime | P | S each | P × S |

Only the first topology exists today. The remaining rows are target benchmark configurations, not implemented behavior.

### 5.3 Kotlin coroutine execution model

Coroutines are the preferred orchestration abstraction for the Kotlin worker. They make request lifetimes, failure supervision, cancellation, and bounded concurrency explicit. They do **not** make CPU-bound Ludii code run faster by themselves: on the JVM, coroutines execute on OS threads. Performance improves only if a safe number of Trial computations can run in parallel while sharing one runtime.

The selected design separates a service-owned orchestration scope from a **dedicated, bounded CPU dispatcher** for Ludii execution. `Dispatchers.Default` coordinates request coroutines; `withContext(executionDispatcher)` moves the synchronous game/search call onto the owned fixed-size pool. This prevents long Ludii calls from occupying unrelated orchestration workers. The fixed thread executor is only the JVM thread resource backing the dispatcher; request lifecycle, supervision, bounded admission, and cancellation use coroutine APIs. The synchronous admission lock protects only the short stop-admission/register-future critical section; it is never held while Ludii executes.

```kotlin
class ServiceOfConcurrentTrials(
    private val executor: ExecutorOfLudiiTrial,
    parallelism: Int,
) {
    private val executionDispatcher =
        Executors.newFixedThreadPool(parallelism).asCoroutineDispatcher()
    private val serviceJob = SupervisorJob()
    private val scope =
        CoroutineScope(serviceJob + Dispatchers.Default + CoroutineName("ludii-worker"))
    private val admission = Semaphore(parallelism)
    private val admissionLock = Any()
    private val inFlight = mutableMapOf<RequestId, Deferred<ResponseOfLudiiTrialExecution>>()
    private var accepting = true

    fun execute(request: RequestToExecuteLudiiTrial): CompletableFuture<ResponseOfLudiiTrialExecution> {
        val requestId = request.idOfTrial
        val task = synchronized(admissionLock) {
            when {
                !accepting -> return rejectedFuture("The Ludii service is shutting down.")
                requestId in inFlight -> return rejectedFuture("The Trial request is already in flight.")
                !admission.tryAcquire() -> return rejectedFuture("Ludii execution capacity is unavailable.")
            }

            scope.async(start = CoroutineStart.LAZY) {
                withContext(executionDispatcher) {
                    executor.execute(request)
                }
            }.also { inFlight[requestId] = it }
        }

        val response = task.asCompletableFuture()
        task.invokeOnCompletion {
            synchronized(admissionLock) {
                if (inFlight.remove(requestId) === task) admission.release()
            }
        }
        task.start()
        return response
    }

    // Shutdown flips accepting=false under admissionLock, snapshots inFlight,
    // drains the Deferred values with a deadline, cancels remaining jobs, then
    // closes executionDispatcher. An unresponsive synchronous Ludii call may
    // require the Rust supervisor to retire this JVM process.
}
```

`RequestId`, `ResponseOfLudiiTrialExecution`, and `rejectedFuture` above are illustrative Volvelle types/helpers, not existing declarations. The important ordering is: reserve capacity and register a lazy `Deferred` under the lock; create the `CompletableFuture` bridge and completion hook; only then start the coroutine. This prevents a very short Trial from completing before its in-flight record and permit-release hook are installed. The implementation must release a permit exactly once, reject duplicate request IDs, and never hold the lock during Ludii work.


This is a design sketch, not code to paste verbatim. The final implementation must validate `parallelism`, bound accepted requests before creating coroutine jobs, track request IDs, stop admission before draining, and close the owned dispatcher only after active work has completed. The LSP4J adapter continues to expose `CompletableFuture`; `Deferred.asCompletableFuture()` is the bridge at that boundary.

A dedicated `Executors.newFixedThreadPool(...).asCoroutineDispatcher()` is the selected starting point because it gives Volvelle an owned, fixed-size thread pool and an explicit shutdown handle. The executor's internal queue is technically unbounded, so the design is safe only in combination with the synchronous admission gate: at most `parallelism` Trial requests may be accepted, and no separate unbounded coroutine backlog is allowed. The benchmark must compare this dispatcher with `Dispatchers.Default.limitedParallelism(N)` before deciding whether dedicated threads justify their lifecycle and memory overhead. Do not use `Dispatchers.IO` for CPU-bound Ludii search.

#### Required coroutine conventions

- One long-lived service-owned `CoroutineScope`; never use `GlobalScope`.
- Adopt coroutines in the **execution service, RPC adapter, admission, lifecycle, shutdown, and asynchronous coordination layers**. Keep ordinary domain logic and the synchronous Ludii adapter functions synchronous unless suspension is actually needed; do not turn every function into `suspend` for stylistic reasons.
- `SupervisorJob` so one independent Trial failure does not cancel sibling Trials.
- Use `kotlinx.coroutines.sync.Semaphore.tryAcquire()` (or an equivalent non-suspending bounded gate) before creating a request coroutine. A short synchronized admission section must atomically check `accepting`, acquire capacity, and register the returned future so shutdown cannot miss a just-accepted request.
- One service-owned dedicated dispatcher backed by a fixed-size executor for CPU-bound Trial execution. Its threads are created once per JVM service and closed after draining. Benchmark it against a shared `Dispatchers.Default.limitedParallelism(N)` view; do not create multiple independent limited views and assume their parallelism is globally additive or coordinated.
- A non-suspending admission check (`tryAcquire` or an equivalent bounded channel) before creating a request coroutine. Do not create an unbounded set of coroutines that merely wait for a semaphore. Rust should already dispatch only up to the advertised slot count; the Kotlin gate is a defensive invariant, not a queue.
- `withContext` for moving synchronous CPU-bound Ludii work to the selected dispatcher.
- `CompletableFuture` remains the LSP4J transport contract. Kotlin adapts with the `kotlinx.coroutines.future.future` bridge at the RPC boundary rather than rewriting the transport interfaces as suspend APIs.
- Expected Trial failures remain structured response values. Unexpected request failures complete only their request future exceptionally; sibling coroutines remain supervised.
- Do not wrap every request in `runBlocking`, use `Dispatchers.IO` for CPU-bound AI search, create one Java thread per Trial, or fan out an unbounded `async` collection.
- Use coroutine names and structured request metadata for diagnostics; do not use thread names or thread-local values as Trial identity.
- Use `StateFlow` only for continuously observable service state (accepting, active slots, capacity, degraded/healthy status) where a consumer needs the latest snapshot. Use a bounded `Channel` only if a real asynchronous mailbox is needed; do not duplicate Rust's durable FIFO inside Kotlin. Do not introduce `Flow` merely to replace direct return values or simple callbacks.
- Prefer Kotlin `Duration` and coroutine timeout APIs for coroutine lifecycle deadlines. Convert to Java `TimeUnit`/`Duration` only at JDK/LSP4J boundaries.
- Keep shared preparation/cache metadata behind short `Mutex` or atomic operations; never hold a coroutine mutex while compiling or executing a Ludii Trial.

`limitedParallelism(N)` is a dispatcher view that caps concurrent execution through that view. It is not a dedicated pool, does not pin a coroutine to a specific thread, and does not limit how many coroutines may be waiting. Rust admission plus the Kotlin gate must bound accepted work. See the official [`limitedParallelism` contract](https://kotlinlang.org/api/kotlinx.coroutines/kotlinx-coroutines-core/kotlinx.coroutines/-main-coroutine-dispatcher/limited-parallelism.html).

#### Coroutines and synchronous Ludii calls

`ExecutorOfLudiiTrial.execute()` and the Ludii model/agent calls are synchronous. A coroutine executing a long CPU-bound method occupies a platform thread until the call returns or the code explicitly reaches a cancellation checkpoint. Coroutines do not preempt a synchronous MCTS search or an uninterruptible Java call.

The adapter must add explicit cooperative checkpoints between safe playback steps and before/after preparation/execution phases. Cancellation should be represented as cancellation, not converted into an ordinary failed Trial response. `CancellationException` must be rethrown before any catch that maps `IllegalStateException` or other expected runtime failures to response DTOs. If an AI is currently inside an uninterruptible search, the adapter may not be able to stop it immediately; process termination remains the final containment mechanism for a stuck worker.

The current user lifecycle does not require force-cancelling an active Trial when a Simulation is paused: Rust stops new dispatch and drains in-flight Trials. Coroutine cancellation is primarily needed for shutdown, failed/disconnected requests, and controlled worker retirement, while preserving existing pause/resume semantics.

#### Coroutine dependency and compatibility

The repository uses Kotlin 2.5.0. As checked on 2026-12-13, `kotlinx.coroutines` 1.11.0 is the current stable release candidate for this project. Kotlin’s official EAP build-details page explicitly lists coroutines 1.11.0 as compatible with Kotlin 2.5.0-RC2; the library changelog separately notes that its 1.11.0 release build updated its compiler to Kotlin 2.2.20. These facts are not contradictory: the compiler used to build a published library is not, by itself, a declaration that consumers must use that exact compiler version. Use 1.11.0 as the Phase 1 dependency candidate, then verify compilation, tests, and runtime behavior with the repository’s final Kotlin 2.5.0/JDK 25 toolchain before treating the combination as supported. Add `kotlinx-coroutines-test` at the same version. Keep coroutine dependencies out of `transport` unless an API contract genuinely requires them; the LSP4J boundary should remain `CompletableFuture`. References: [Kotlin’s coroutines 1.11.0 compatibility entry for Kotlin 2.5.0-RC2](https://kotlinlang.org/docs/configure-build-for-eap.html), [coroutines 1.11.0 changelog](https://github.com/Kotlin/kotlinx.coroutines/blob/master/CHANGES.md), [Kotlin 2.5.0 release](https://kotlinlang.org/docs/whatsnew25.html).

References: [Kotlin coroutines basics](https://kotlinlang.org/docs/coroutines-basics.html), [Coroutine context and dispatchers](https://kotlinlang.org/docs/coroutine-context-and-dispatchers.html), [coroutines releases](https://github.com/Kotlin/kotlinx.coroutines/releases), and [JVM `future` bridge](https://kotlinlang.org/api/kotlinx.coroutines/kotlinx-coroutines-core/kotlinx.coroutines.future/future.html).


### 5.4 Kotlin concurrency primitives and their ownership

| Primitive | Intended use | Must not be used for |
| --- | --- | --- |
| `CoroutineScope` + `SupervisorJob` | Long-lived runtime lifetime and sibling Trial failure isolation | Global/unowned background work |
| `future {}` | LSP4J `CompletableFuture` interoperability at the request boundary | Rewriting the whole transport API without need |
| `withContext(executionDispatcher)` | Isolating the synchronous Ludii call on bounded CPU threads | Pretending the call is non-blocking or preemptible |
| `Semaphore.tryAcquire()` | Rejecting over-capacity requests before spawning coroutine work | Building a hidden unbounded wait queue |
| `StateFlow` | Latest service health/capacity snapshot | Durable Trial queue or event history |
| `Channel` | A deliberately bounded in-memory mailbox, if later required | A second authoritative Simulation FIFO |
| `Mutex` | Short critical sections for cache metadata and service state | Locking around Game compilation, AI search, or Trial playback |

The request lifecycle must be explicit: **accept → reserve slot → register request → dispatch → execute → release slot exactly once → complete response**. Shutdown performs **stop admission → snapshot/drain accepted requests → cancel remaining coroutine work at the deadline → close dispatcher → process exit**. A future cancelled by the RPC peer cancels its coroutine, but cannot forcibly stop a synchronous Ludii method already running. Cancellation checkpoints and process-level retirement remain necessary.

## 6. Ludii concurrency certification (hard gate)

The shared-JVM design is conditional on safe use of the unmodified Ludii dependency. The following issues were observed in the supplied 1.3.14 source JAR and must be tested against the runtime JAR.

### 6.1 Context random state

`other.context.Context` declares a static `sharedRNG` (`SplitMix64`) used by the Context copy constructor. Search code may copy Context objects. Volvelle applies `seedOfGame` to the initial Context RNG, but that does not prove every random draw—including search-context copies and AI internals—uses that Trial-owned generator.

Allowed responses, in order:

1. Verify that the affected code paths do not consume shared mutable randomness in the concurrent workload.
2. Use a supported public API to provide independent state if one exists.
3. Serialize the adapter-controlled operation if all access can be safely bounded at the adapter boundary.
4. Route affected workloads to separate JVMs if process isolation is the only safe boundary.

Do not replace private Ludii fields, reflectively mutate static state, instrument bytecode, or claim that a Kotlin `ThreadLocal` solves a static RNG inside Ludii.

### 6.2 Mutable Game and compiler state

`game.Game` has a mutable `startContext` cache populated by `Game.start(context)`. Each active Trial initially gets a separate Game instance. Audit compiler/classloader caches and static initialization used by supported games. Immutable source text and parsed Volvelle metadata may be shared; mutable Ludii objects are not shared unless their documented public contract and tests establish safety.

### 6.3 Agents and nested parallelism

Create fresh AI instances for each Trial and close them on every outcome. Do not share agents, MCTS trees, transposition structures, or agent-owned thread pools. Measure nested AI thread counts. A configuration with N concurrent Trials may use significantly more than N CPU threads if every AI internally parallelizes.

### 6.4 Workload-specific concurrency certification

Concurrency capability should be tracked by workload class (game features + agent family + execution options), not presumed universal. A concurrency test suite must include:

- deterministic/simple Random agents;
- stochastic games and random starting positions;
- UCT/MCTS agents and agent-owned worker threads;
- games with simultaneous moves and multi-player turns;
- optioned/compiled variants;
- failure, exception, shutdown, and repeated reuse cases.

An uncertified workload remains at one active Trial per JVM. Different shards may still run independently.

## 7. Resource-aware parallel scheduling

The global scheduler should maximize throughput subject to explicit CPU and memory budgets.

Conceptually:

```text
active global slots <= min(
    user concurrency ceiling,
    CPU budget after nested AI parallelism,
    memory-derived concurrency,
    certified concurrency for the workload,
    available healthy JVM slots
)
```

Memory should be modeled as:

```text
application memory = Rust/UI memory
                   + sum(JVM shard runtime memory)
                   + sum(active Trial incremental memory)
                   + native/direct memory
```

The runtime portion can be shared within a JVM; Trial state and search allocations still scale with active Trials. Use measured workload profiles and conservative headroom, not a universal average.

- Set explicit JVM heap limits per process.
- Keep heap limits distinct from process RSS limits; `-Xmx` does not cap metaspace, stacks, code cache, direct buffers, JNI/native allocations, or mapped files.
- Reserve memory for the OS, frontend, Rust backend, and other applications.
- Stop admitting new Trials under sustained pressure and use hysteresis before restoring slots.
- Account for JVM shard health and process-specific memory.
- Support separate JVM shards when a workload requires process isolation or a smaller failure radius.
- Never increase concurrency solely because CPU logical processor count is high.

## 8. Game preparation and reusable resources

The current loader writes a temporary `.lud` file for every Trial and may compile the configured Game after using a default Game to resolve Option–Item selections. Repeated Trials of one Variant repeat source materialization and game preparation.

Investigate, in order:

1. Cache immutable option mapping/preparation metadata by source hash and canonical selections.
2. Avoid repeated source materialization if Ludii's supported loading API permits a safe immutable source resource.
3. Measure per-Trial load/compile time independently from playback.
4. Reuse a compiled Game sequentially within one execution lane only after repeated-start/reset tests pass.
5. Share compiled definitions only if Ludii exposes a supported immutable representation; do not assume `Game` is immutable.

All caches must be bounded, keyed by source/content and configuration identity, safe under concurrent access, and evict only entries not used by active Trials. Temporary source deletion must be tested against each cache/loading mode.

## 9. RPC and Rust worker-pool redesign

LSP4J service contracts currently return `CompletableFuture`. Keep that boundary. Verify that the exact LSP4J 1.0.0 IO launcher accepts multiple concurrent requests and returns out-of-order responses correctly over one input/output connection. Add integration tests with controlled request delays, concurrent IDs, one failing request, cancellation, and worker shutdown.

Rust must refactor the current worker-pool abstraction so it no longer equates process count with Trial concurrency:

- A supervised JVM process exposes a configured number of execution slots.
- Rust tracks each RPC request/Trial lease independently from the process lifecycle.
- A connection can have multiple in-flight request IDs without response cross-association.
- Rust never dispatches beyond the JVM's admitted slots.
- A process crash marks every in-flight Trial on that process consistently; unrelated shards continue.
- A successful Trial result is persisted before its logical slot is released/reused.
- Pause stops dispatch globally and drains all in-flight requests before releasing the Simulation lease.
- Orderly shutdown stops admission, drains work, then terminates the coroutine scope and JVM.

The existing durable FIFO, Simulation status rules, immutable execution configuration, Trial ID/seed derivation, and no-automatic-retry policy remain unchanged unless separately designed and tested.

## 10. Benchmark and decision protocol

The benchmark must compare equivalent work and equivalent host/runtime conditions, and must characterize both performance and resource use. The upgraded Phase 0 harness (report schema 6) adds:

- **Saturation distribution:** fixed measured Trials per worker; total work grows with worker count. Use this to find maximum throughput and memory pressure.
- **Fixed-work distribution:** fixed total Trial count distributed round-robin across workers. Global Trial indexes and seeds remain identical across worker counts. Use this to compare completion time and scaling efficiency fairly.
- **Repeated runs:** script defaults to 50 Trials per worker, five warm-ups, and five repetitions. Final Phase 0 evidence requires at least five repetitions for every workload/distribution/worker-count point. Increase to 100–200 measured Trials per worker for short/noisy workloads where practical.
- **JVM snapshots:** after JVM bootstrap, Ludii preflight/configured preparation, warm-up, and measured execution. Capture heap, RSS, process CPU time, loaded classes, live threads, and total-started thread count.
- **Resource time series:** sample each live process RSS plus aggregate RSS, system free memory, and system CPU load every 50 ms from before JVM startup to shutdown; store a separate timestamped CSV and expose completeness counts so partial RSS samples are not mistaken for a complete aggregate.
- **CPU accounting:** per-process CPU-time delta and aggregate average CPU cores consumed during the common measured interval.
- **Host/container metadata:** CPU model, logical processor count, system RAM/free RAM at start/end, cgroup v2 memory limit and CPU quota where available, OS/version/architecture, Java vendor/version/VM, Kotlin version, Ludii version, and relevant JVM options.
- **Artifact identity:** SHA-256 hashes for the Ludii JAR and exact game source fixture; optional Git revision and working-tree dirty marker from the matrix script.
- **Trial-level output:** stable global Trial index, independent game/playout/agent seed values, wall duration, execution-thread CPU, optional thread allocated bytes, process CPU, heap before/after and per-Trial heap-pool high-water, GC/class/thread/RSS deltas, phase durations, playback duration, move counts, termination, and p50/p95/p99 summaries.
- **Integrity validation:** enforce contiguous and unique Trial indexes, unique game seeds, exact declared Trial counts, and identical fixed-work Trial-index/seed assignments across process counts within each repetition.
- **Profiler output:** optional JFR per process, optional per-thread allocated-byte measurement in a separate diagnostic run, and targeted NMT runs for native-memory breakdown.

The current baseline topology is still process-per-worker. The analyzer accepts schema-6 resource timeline CSVs and derives per-run memory/host-load summaries. A same-JVM coroutine topology and JVM-shard topology become benchmark modes only after those execution modes are implemented and pass the certification tests. Their benchmark mode must additionally record exact Trial start/end events, time-weighted active-concurrency histograms, admission delay, dispatcher queue delay, slot utilization, completion/failure/rejection/cancellation counts, request-ID correlation, and JVM-wide memory/GC metrics for the shared measurement interval. Do not claim benchmark coverage for a topology that does not exist.

### 10.1 Matrix requirements

The current evidence status is explicit in [the benchmark protocol](backend-execution-baseline.md#10-phase-0-exit-gate-and-topology-comparison-protocol): the nine-workload 1/2/4-JVM saturation matrix has five unprofiled repetitions and is complete; the equal-work fixed-work matrix and separate JFR/NMT/thread-allocation diagnostics are outstanding. The one-slot coroutine foundation may proceed, but no topology decision or production concurrency increase is authorized by saturation results alone. Any 8/12-JVM stress point requires explicit process/cgroup memory containment, an abort threshold, and host headroom.

The benchmark script rotates worker-count order across repetitions to reduce systematic order bias. Keep the same seed base for paired fixed-work comparisons; the global Trial index determines the game seed, never the worker/process/thread/coroutine.

### 10.2 Workload coverage

The harness now has nine built-in workloads, all validated against the unmodified Ludii 1.3.14 registry before measurement:

| Workload | Coverage dimension |
| --- | --- |
| Tic-Tac-Toe / Random | Short, low-cost reference |
| Gavalata / Random | Stochastic game |
| Hex / Random | Larger board-game state |
| Hex / UCT | Search-heavy larger board |
| Minesweeper / Random | Single-player randomized game |
| Tic-Tac-Toe / UCT | Search overhead on a short game |
| Rock-Paper-Scissors / Random | Simultaneous decisions |
| Bajr / Random (4 players, 10×10) | Multiplayer and larger optioned board |
| Fox and Geese / Random (17 Geese) | Non-default Option–Item selection |

Each workload report contains the source/configuration and Ludii artifact hashes, selected options, agent registry name, turn/search limits, player count, and seed derivation policy. Do not silently substitute agents or invalid option selections.

### 10.3 Metrics required for topology decisions

- steady-state and end-to-end Trials/s;
- fixed-work wall time and speedup versus one slot;
- p50/p95/p99 Trial latency;
- peak sampled aggregate RSS and per-process RSS/high-water marks;
- heap used/committed/max and GC count/time;
- loaded class count and live/peak threads;
- process CPU time and average CPU cores consumed; executing-thread CPU and optional thread-allocation bytes;
- in concurrent coroutine topologies: max/time-weighted active Trials, concurrency histogram, admission/dispatcher queue delay, slot utilization, rejected requests, and request-ID completion correlation;
- available host/cgroup memory and CPU quota;
- preparation/compilation time versus playback time;
- failed/truncated Trial counts and result/seed integrity;
- startup cost and time-to-ready;
- memory retained after workload completion and after repeated runs.

Primary efficiency measures:

```text
throughput efficiency = completed/executed Trials per second
memory efficiency     = Trials per second per GiB of peak aggregate RSS
speedup                = single-slot fixed-work time / N-slot fixed-work time
parallel efficiency    = speedup / N
```

The acceptance decision must consider throughput, memory, GC/tail latency, correctness, and process failure radius together. No percentage improvement target is asserted before the repeated v2 baseline is collected.

## 11. Acceptance gates

### Correctness

- Every Trial has a unique stable ID and its own persisted game seed.
- Fixed-work seeds and Trial IDs are identical across worker counts and topologies.
- No active Trials share mutable Game, Context, Trial, agent, or search state.
- Concurrent runs do not change response association or persisted Trial identity.
- A failing Trial does not cancel or corrupt siblings.
- Known uncontrolled AI randomness is documented accurately.

### Concurrency

- More than one Trial can be observed executing concurrently in one JVM for every workload certified for that level.
- Measured maximum in-flight count never exceeds configured JVM slots or Rust global slots.
- The worker's RPC connection correctly multiplexes concurrent request IDs.
- No unbounded queue, thread growth, coroutine accumulation, or nested-agent oversubscription is observed.
- Coroutine cancellation and shutdown preserve structured cleanup; synchronous Ludii calls are not assumed preemptible.

### Resource and performance

- Peak aggregate RSS stays below the configured application execution budget with explicit host headroom.
- For same-JVM tests, report JVM-wide heap/GC peaks across the whole concurrent interval; never reset a shared heap high-water counter per Trial.
- The new topology improves either throughput at equivalent memory or memory efficiency at equivalent throughput, without unacceptable regressions in tail latency or GC.
- Repeated runs do not show unbounded retained heap, class, thread, or cache growth.
- Workloads that fail concurrency certification fall back to process isolation rather than running unsafely.

### Lifecycle and reliability

- Existing pause, resume, cancel, shutdown, recovery, and SQLite consistency semantics remain intact.
- A JVM crash affects only Trials assigned to that process; other shards continue.
- No interrupted Trial is silently retried or reported successful.
- Shutdown stops admission, drains in-flight requests, closes agents/resources, terminates coroutine jobs, and then exits the JVM.

## 12. Migration plan — concurrency first

### Phase 0 — Baseline characterization (saturation complete; fixed-work pending)

- **Complete:** retain the current process-per-worker benchmark as the reference topology.
- **Complete:** nine workloads × 1/2/4 JVMs × five unprofiled repetitions, 50 measured Trials/worker and five warm-ups; 135 points and 15,750 measured Trials. Reports passed the analyzer's five-repetition/50-Trial checks.
- **Complete:** record environment, JVM heap maximum, per-process/aggregate RSS, free-memory timeline, throughput, per-Trial latency, and phase timings for the 2026-12-13 host.
- **Outstanding:** run fixed-work at 1/2/4 slots with identical Trial IDs and seed assignments; compare completion time, not saturation throughput.
- **Outstanding:** JFR, Native Memory Tracking, and per-thread allocation diagnostic profiles for representative high-memory/high-CPU workloads.
- **Outstanding:** verify CPU accounting and repeat selected baselines on at least one additional representative host or constrained environment before generalizing defaults.
- Continue the non-invasive LSP4J multiplexing and Ludii shared-state/seed investigation; do not run concurrent Trials in one JVM as part of this phase.

**Exit for topology selection:** fixed-work and saturation results retained for the reference topology; diagnostics sufficient to explain heap/native/RSS composition; host and cgroup limits recorded; no missing/duplicate Trial indexes or seed collisions; and an evidence-backed concurrency/RPC investigation specifying Phase 2 certification cases. The completed saturation campaign is necessary but not sufficient for this exit.

### Phase 0.5: JVM and aggregate memory guardrails (required before production concurrency increases)

**Implemented in source:**

- The Rust launcher passes an explicit `-Xmx` to both the inspection sidecar and every simulation-worker JVM. `VOLVELLE_JVM_MAX_HEAP_MIB` configures the value in whole MiB (512–65,536); the current default is 1,536 MiB. Invalid values are logged and fall back to the default.
- `AdmissionOfJvmProcesses` is shared by the sidecar and worker factory. It atomically reserves before spawn and holds the reservation for the lifetime of the process state. A reservation estimates each process as `Xmx + max(512 MiB, 50% of Xmx)`.
- Linux memory detection uses finite cgroup v2/v1 limits and current usage when readable. Otherwise, the plan uses host-available memory against physical memory. The OS/application reserve is `max(1,536 MiB, 5% of the effective memory limit)`. If no trustworthy memory source is available, the fallback admits at most one JVM process.
- The startup process-count plan clamps the worker pool capacity and keeps one admitted process slot available for the lazy inspection/compilation sidecar. Every process launch still passes through the same atomic admission check, so sidecar and worker shards cannot exceed the predicted aggregate reservation count. Zero worker capacity is represented explicitly and surfaced in Settings; admission and startup denials include diagnostic context.
- Startup diagnostics record the heap value and source, memory-limit source, effective limit, available memory snapshot, system/application reserve, native/JVM overhead, per-process reservation, usable budget, and maximum process count. The Settings worker preference remains documented as a process-count preference.

**Outstanding before Phase 0.5 exit:**

- Benchmark the default and at least one alternate capped heap across representative workloads with GC, heap used/committed/max, per-process and aggregate RSS, failure/OOM behavior, and p95/p99 Trial latency. The supplied campaign used no explicit heap arguments and therefore does not validate the 1,536 MiB default.
- Add controlled stress validation for cgroup and host-memory admission, including the unknown-limit fallback and safe denial/degradation paths. The estimate is not an OS-enforced RSS limit and does not dynamically recompute after startup.
- Validate that the process reservation lifetime tracks the actual child-process lifetime in packaged shutdown/restart acceptance.

**Exit:** no worker process is launched beyond the global memory admission budget; heap settings are explicit and reportable; unknown limits produce a documented conservative fallback; capped-heap benchmark evidence and stress tests demonstrate safe rejection/degradation rather than host exhaustion.

### Phase 1 — Coroutine execution foundation (one slot only)

- Add `kotlinx.coroutines` 1.11.0 as the dependency candidate; Kotlin’s official compatibility page lists it for Kotlin 2.5.0-RC2. Verify the final Kotlin 2.5.0/JDK 25 build, tests, and runtime before pinning it as supported.
- Keep LSP4J contracts as `CompletableFuture`; bridge at the transport boundary with `future`, and keep ordinary domain and synchronous Ludii functions synchronous.
- Introduce one service-owned `CoroutineScope(SupervisorJob() + Dispatchers.Default + CoroutineName(...))` for orchestration and a dedicated, fixed-size CPU dispatcher for synchronous Ludii execution. Register lazy `Deferred` tasks before starting them so admission, in-flight tracking, cancellation bridge, and permit release cannot race with immediate completion. Compare `Dispatchers.Default.limitedParallelism(N)` in a controlled benchmark; do not assume it is a dedicated pool.
- Enforce bounded admission with a non-suspending permit check before creating a request coroutine. Do not create an unbounded backlog of coroutines waiting for a semaphore or dispatcher slot. Rust remains the global admission authority; Kotlin rejects accidental over-capacity requests.
- Track in-flight request IDs and active slot counts; isolate Trial failure with `SupervisorJob`; preserve `CancellationException`; define asynchronous stop-admission/drain/close lifecycle.
- Start and remain at parallelism one to validate RPC bridging, exception mapping, cancellation checkpoints, resource cleanup, and graceful drain. This phase does not increase production Trial concurrency or worker count.
- Add `kotlinx-coroutines-test` tests for admission races, sibling failure isolation, cancellation, shutdown/drain, and deterministic scheduling; add LSP4J process integration tests for concurrent request IDs and out-of-order completion.
- Complete the fixed-work comparison and Phase 0.5 memory guardrails before moving beyond one production execution slot.
- Do not enable shared-JVM Trial parallelism until Phase 2 certification passes.

**Exit:** one coroutine-managed worker service behaves identically to the current single-slot worker, with deterministic lifecycle and transport tests.

### Phase 2 — Ludii concurrency certification and controlled parallel prototype (gated)

- Entry requires fixed-work evidence for the reference topology, Phase 0.5 memory guardrails, and passing one-slot coroutine lifecycle/RPC tests.
- Certify state isolation and seed behavior for each workload/agent class using only supported APIs in the unmodified Ludii artifact.
- Add explicit adapter checkpoints and cancellation propagation; rethrow `CancellationException` correctly. A synchronous AI search is not assumed interruptible.
- Give every active Trial separate Game/Context/Trial/agent/search state; never concurrently share mutable `Game`.
- Exercise two simultaneous Trials in one JVM first, then 4, then the highest safe level established by the memory budget.
- Compare dedicated dispatcher and Default `limitedParallelism` only after the same workload passes correctness tests on both.
- Measure nested MCTS/agent thread pools, CPU oversubscription, process-wide GC, memory retention, and active-concurrency histograms.
- Route uncertified workloads through one-slot JVMs or separate shards.

**Exit:** concurrency-safety matrix and stress tests demonstrate correct concurrent execution for an explicitly listed workload set; measured overlap proves requested Trials truly ran concurrently in one JVM; other workloads remain isolated.

### Phase 3 — Rust process/slot separation

- Refactor Rust worker pool into JVM process supervisor plus logical execution slots.
- Multiplex multiple in-flight JSON-RPC requests on one connection.
- Preserve Trial leases, persistence-before-slot-reuse, pause/drain behavior, process crash mapping, and recovery semantics.
- Keep global memory and CPU admission authoritative in Rust.

**Exit:** production coordinator can use one or multiple coroutine-enabled JVM shards without conflating process count and Trial concurrency.

### Phase 4 — Preparation reuse and memory optimization

- Cache immutable option mapping and source metadata.
- Measure source materialization and compilation independently per Trial.
- Evaluate lane-local sequential Game reuse and bounded caches.
- Track cache size, hit rate, eviction, and retained heap.
- Do not share mutable Game instances concurrently.

**Exit:** measurable preparation/memory benefit without stale game state or unbounded cache growth.

### Phase 5 — Adaptive topology and production tuning

- Use measured workload profiles to choose global slots and shard count; do not derive the setting from logical processor count alone.
- Use the Rust global memory budget, memory-pressure hysteresis, and safe degradation to fewer slots/shards.
- Allow one/small-many JVM topology based on concurrency certification and fault-containment requirements.
- Publish diagnostic metrics for configured/effective concurrency and JVM health.

**Exit:** production defaults selected from repeated benchmarks on representative hardware, with resource limits and safe fallbacks.

## 13. Explicit decisions and deferred questions

### Decisions

1. Kotlin coroutines are the primary Kotlin concurrency orchestration model for Trial execution.
2. CPU-bound Ludii execution uses a bounded dispatcher, not `Dispatchers.IO` by default.
3. The initial coroutine scope is limited to the execution service, RPC adapter, lifecycle, and asynchronous coordination; ordinary domain and Ludii execution functions remain synchronous.
4. Use a dedicated bounded CPU dispatcher owned by the Kotlin service; compare it against `Dispatchers.Default.limitedParallelism(N)` in benchmarks.
5. `CompletableFuture` remains the LSP4J transport contract, with coroutine bridging only at the RPC boundary.
6. Rust retains global scheduling, persistence, and resource budgets.
7. JVM process count and Trial slot count are separate settings.
8. Per-Trial seeds and state ownership are invariant across all topologies.
9. Ludii remains unmodified; unsupported isolation means process sharding/fallback.
10. Phase 1 may implement a one-slot coroutine/lifecycle foundation after the completed saturation baseline; it must not increase production concurrency. Fixed-work evidence and Phase 0.5 memory guardrails are required before production concurrency increases.
11. Same-JVM multi-slot execution remains disabled until the relevant Ludii state/seed and LSP4J concurrency certifications pass.

### Open questions to resolve with Phase 0/2 evidence

- What explicit per-JVM heap ceiling and machine-wide memory reserve provide safe headroom across supported host/container configurations?
- How should Rust estimate per-shard native overhead and handle hosts where physical/available memory or cgroup limits are unavailable?
- Does LSP4J 1.0.0 multiplex concurrent request responses safely on one IO launcher connection?
- Which Ludii code paths actually access `Context.sharedRNG` during supported workloads?
- Is the shared RNG thread-safe, and can adapter-side serialization fully isolate every access without changing Ludii?
- Which AI classes create nested thread pools or use uncontrollable randomness?
- What fraction of RSS is shared JVM/runtime baseline versus per-Trial search/game allocation?
- Does one larger heap cause unacceptable GC pauses compared with sharded heaps?
- Do the Default dispatcher view and a dedicated execution dispatcher differ materially for throughput, latency, and interference?
- What shard/slot combinations provide the best memory efficiency and failure containment?

## Recommendation

Keep process-per-worker as the measured reference. The repeated saturation matrix is complete, so implement the coroutine-managed Kotlin service at one slot with structured concurrency, `SupervisorJob`, bounded admission, a dedicated CPU dispatcher, and `CompletableFuture` interoperability. In parallel, complete fixed-work measurements and the remaining Phase 0.5 capped-heap benchmark and memory-admission stress gates. Only after those gates pass should selected workloads enter same-JVM concurrency certification (two slots first) using the unmodified Ludii artifact and supported APIs. Compare single-JVM and sharded topologies using equivalent fixed-work and saturation experiments. Optimize useful parallel Trial throughput under a global memory budget while preserving seed/state isolation and process-level fault containment.
