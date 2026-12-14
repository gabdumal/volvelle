# Volvelle Backend Execution Redesign RFC

- **Status:** Phases 1–4 are implemented in source, with their focused validation status recorded below. Phase 5's runtime memory-pressure admission policy, resource diagnostics, and final topology rules are implemented in source; the Phase 5 architecture-freeze marker records all five focused validation gates as passed. The architecture freeze is recorded; Phase 6 certification and performance conclusions remain outstanding. The 2026-12-13 fixed-work and saturation campaigns remain historical process-per-worker references. The Phase 6 test/benchmark harness and instrumentation are implemented and operate from that recorded freeze marker.
- **Priority:** Concurrent trial execution and parallel throughput first; memory efficiency and fault isolation are co-equal constraints
- **Compatibility baseline:** Current Volvelle source snapshot and unmodified Ludii 1.3.14
- **Hard licensing boundary:** Volvelle must not modify Ludii source, bytecode, or distributed artifacts, and must not maintain a derivative Ludii build

## 1. Decision summary

Volvelle should move from a process-per-concurrent-trial model toward **a coroutine-managed execution service that can run multiple independent Trials concurrently inside each supervised JVM**. Rust remains the global scheduler and resource authority. Kotlin becomes the owner of the long-lived Ludii runtime and its bounded concurrent execution slots.

The target is not “one JVM at any cost”, but the preferred direction is to avoid process sharding when a single JVM can safely meet the required throughput and resource budget. Compare these alternatives in order:

1. One JVM with one execution slot as the conservative baseline.
2. One JVM with multiple coroutine-managed execution slots as the preferred scaling candidate for certified workloads.
3. Multiple supervised JVM shards only when process isolation, failure containment, or measured resource/throughput results justify the additional processes.

Keep the sharded topology as an experimental comparator; do not make it the default merely because it is implemented.

The number of JVM processes and the number of concurrent Trials become separate configuration and scheduling dimensions.

**Concurrency is the primary optimization target.** The success metric is useful parallel throughput under a safe memory budget, not simply fewer JVM processes. A shared JVM reduces duplicated runtime memory, but it does not remove trial-specific search trees, Contexts, game state, or AI allocations.

No concurrent trial execution is enabled merely by introducing coroutines. A workload is eligible for shared-JVM parallelism only after its Ludii state ownership, random-source behavior, agent lifecycle, and RPC concurrency have passed the certification tests in this document.

## 2. Objectives and non-negotiable invariants

### 2.1 Objectives, in priority order

1. Increase useful concurrent trial execution and improve throughput scaling.
2. Reduce duplicated JVM/runtime memory by sharing a long-lived runtime across independent execution slots.
3. Preserve independent trial state and seed assignment regardless of worker count, coroutine scheduling, process ID, or completion order.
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

### 2.3 Each trial owns an independent seed

Every trial receives a fresh signed 64-bit game seed directly from the operating system's cryptographically secure random source. There is no Simulation master seed and no derivation from trial number, configuration fingerprint, identifiers, worker index, shard ID, process ID, coroutine, dispatcher thread, dispatch order, completion order, or wall-clock time. SQLite persists the seed on the logical trial before dispatch, enforces uniqueness within that Simulation, and makes it immutable. Different Simulations may use the same numeric seed.

The adapter applies the exact persisted trial seed through the supported Ludii Context RNG API and records the applied seed in the worker trace. The execution contract has no separate playout or per-agent seed fields. A game seed is not a promise that every registered Ludii AI is deterministic: some agents use randomness not controlled by Volvelle's public API, including `RandomAI` using `ThreadLocalRandom`. Reports and UI must describe this limitation accurately; Volvelle does not promise deterministic replay.

No `ThreadLocal`, `ThreadLocalRandom`, coroutine identity, or dispatcher thread is a substitute for an explicit trial-owned random source. Coroutines may resume on different worker threads; trial identity and seeds must remain ordinary immutable request/execution data.

### 2.4 Trial state is isolated

Each active trial owns its mutable:

- `Game` instance initially, until any broader reuse contract is proven;
- `Context` and `Trial`;
- game/context RNG state controlled by Volvelle;
- AI instances, search trees, and agent-owned resources;
- playback counters and result accumulator.

A mutable `Game` instance must not be used by two active Trials concurrently. Ludii `Game.start()` writes a `startContext` cache into the Game instance. Sequential reuse may be investigated separately, but is not assumed safe until reset/reuse tests pass.

## 3. What the completed legacy baseline says

Two historical process-per-worker campaigns are complete and retained:

- **Saturation:** nine workloads × 1/2/4 JVMs × five repetitions, 50 measured Trials per worker (135 points, 15,750 measured Trials).
- **Fixed work:** the same nine workloads × 1/2/4 JVMs × five repetitions, 120 measured Trials per point (135 points, 16,200 measured Trials), with stable trial indexes and seed assignments across worker counts.

Both campaigns execute one trial at a time per JVM. They characterize only the old process-per-worker topology; they do not prove same-JVM concurrency safety or represent the final Rust/Kotlin application path. Their reports, complete environment metadata, limitations, and fixed-work timing distinctions are recorded in [Backend execution baseline](backend-execution-baseline.md).

The completed evidence reinforces three observations:

- More JVM processes can improve selected search-heavy or larger workloads, but short/simple workloads regress or flatten. There is no universal CPU-derived worker-count optimum.
- Peak aggregate RSS, p95 trial latency, and host memory pressure rise with process count. The old campaigns used no explicit `-Xmx` and therefore do not validate the implemented 1,536 MiB heap default or Rust memory-admission policy.
- Fixed-work and saturation answer different questions. In the fixed-work campaign, the geometric mean of per-workload measured-execution speedup was 1.242× at two JVMs and 0.970× at four; full-run timing including startup/preflight/warm-up yielded 1.045× and 0.750× respectively. Keep those measures distinct.

**Decision:** preserve these campaigns as historical references, but do not spend more time extending or rerunning the old process-per-worker harness. They are not gates for implementing the redesigned architecture. The final architecture will receive a replacement test and measurement system after Phases 2–5 are complete; that system will validate actual same-JVM concurrency, process sharding, Rust scheduling/RPC/persistence, and the final resource policy. See [Post-Architecture Testing, Benchmark, and Diagnostics Redesign](backend-testing-redesign.md).

## 4. Current implementation and remaining bottlenecks

The Phase 3 application path now separates supervised JVM process capacity from logical trial-slot capacity:

- Rust owns the durable Simulation FIFO, lifecycle, trial assignment, result persistence, JVM shard pool, global and per-shard trial-slot admission, and one memory-admission controller shared by the inspection sidecar and simulation JVMs.
- `client/src-tauri/src/features/simulations/worker_pool.rs` retains a process permit for each JVM shard's lifetime and independent global/local slot permits for each in-flight trial. The process permit and memory reservation remain held until the process is retired and its final trial lease is released.
- `client/src-tauri/src/infrastructure/jvm_memory.rs` derives the startup heap and aggregate memory budget, accounts for native/JVM and OS/application headroom, and atomically reserves a process slot before launch.
- `client/src-tauri/src/integrations/ludii.rs` launches sidecar and simulation-worker JVMs with the same explicit `-Xmx` and memory reservation. Each simulation shard owns one bidirectional Content-Length JSON-RPC connection.
- `ApplicationOfSimulationWorker` composes one coroutine-managed execution service per JVM. The local slot count is one by default and two only when `VOLVELLE_EXPERIMENTAL_TRIAL_SLOTS=2` is inherited by the desktop process and its child JVMs.
- Kotlin's `ImplementationOfLudiiSimulationService` owns a `SupervisorJob` scope, a bounded non-suspending admission gate, tracked lazy trial jobs, and a dedicated fixed-size CPU dispatcher. It bridges `Deferred` completions to the unchanged LSP4J `CompletableFuture` contract.
- Rust and Kotlin independently classify the narrowly reviewed Tic-Tac-Toe/Random-vs-Random workload for same-JVM sharing. Other valid workloads remain supported through an exclusive lease on an otherwise-idle JVM shard; they are not rejected merely because two-slot mode is enabled.
- Admission is checked and the request is registered under one short lock before its lazy coroutine starts. Duplicate in-flight trial IDs, incompatible overlap, and over-capacity/shutdown requests complete exceptionally; there is no hidden coroutine or executor queue.
- Shutdown stops admission, drains accepted jobs, requests cancellation after the drain deadline, and closes the owned dispatcher only after accepted work has completed. A synchronous Ludii operation that misses cooperative checkpoints requires process-level retirement rather than unsafe concurrent dispatcher closure.
- A transport failure retires the entire affected JVM shard. Every in-flight request on that connection resolves through its own trial result path; unrelated shards continue independently.
- `ExecutorOfLudiiTrial` creates an independent Game, Context/trial, RNG, agent set, playback state, and result for each trial. `LoaderOfLudiiGame` writes source to a temporary file and may compile a configured Game after mapping structured Option–Item selections.

The implementation now removes duplicated JVM/runtime state for the allowlisted workload, while preserving process isolation for every other workload. Its remaining constraints are the deliberately narrow same-JVM eligibility gate, per-process search/memory costs, and the absence of final target-architecture performance certification; those are addressed by Phases 4–6 rather than by extending the legacy benchmark harness.

## 5. Target architecture: concurrency-first Kotlin runtime

### 5.1 Responsibility split

**Rust remains the global authority:**

- Persistent Simulation FIFO and lifecycle transitions.
- Stable trial IDs and per-trial seeds.
- Global admission control and machine-wide memory/CPU budget.
- Selection of JVM process shards and concurrent execution slots.
- Worker health, process supervision, restart, and recovery.
- SQLite persistence, result association, and progress events.

**Kotlin owns each supervised Ludii runtime:**

- JSON-RPC request handling and bounded in-flight request admission.
- Coroutine lifecycle and bounded execution dispatcher.
- Game source materialization and Ludii loading/compilation.
- Context/trial/agent construction and disposal.
- Applying trial seeds through supported Ludii APIs.
- Playback, result extraction, and adapter-side caches with explicit ownership.
- Runtime telemetry needed to report JVM-local memory, GC, thread, and execution metrics.

Do not move rule evaluation, legal move generation, Ludii Context/trial semantics, or AI execution into Rust. Reimplementing them would amount to building another engine and would jeopardize compatibility.

### 5.2 Separate process count from execution concurrency

The redesigned scheduler must represent three independent values:

- **JVM shard count:** number of supervised Kotlin/Ludii processes.
- **Slots per JVM:** maximum number of concurrent Trials admitted to one process.
- **Global trial concurrency:** aggregate number of active Trials across all shards.

`globalTrialConcurrency = sum(slots currently admitted across healthy shards)`; it is not necessarily `shardCount × configuredSlots` during startup, degradation, or memory pressure.

Initial candidates to benchmark are:

| Topology | Process count | Slots per process | Global concurrent Trials |
| --- | ---: | ---: | ---: |
| Current isolation baseline | N | 1 | N |
| Shared runtime | 1 | N | N |
| Optional two-shard isolation comparator | 2 | N/2 each | N |
| General sharded runtime | P | S each | P × S |

Phase 3 implements a one-slot-per-JVM isolation baseline and an experimental two-slot single-JVM path behind `VOLVELLE_EXPERIMENTAL_TRIAL_SLOTS=2`. Same-JVM sharing is restricted to the reviewed workload allowlist. Prefer measuring the single-JVM path before adding process shards; multiple single-slot JVMs remain an experimental process-isolation comparator/fallback. Neither multi-slot production defaults nor generalized sharding are certified merely because the code paths exist.

### 5.3 Kotlin coroutine execution model

Coroutines are the preferred orchestration abstraction for the Kotlin worker. They make request lifetimes, failure supervision, cancellation, and bounded concurrency explicit. They do **not** make CPU-bound Ludii code run faster by themselves: on the JVM, coroutines execute on OS threads. Performance improves only if a safe number of trial computations can run in parallel while sharing one runtime.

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
                requestId in inFlight -> return rejectedFuture("The trial request is already in flight.")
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

`RequestId`, `ResponseOfLudiiTrialExecution`, and `rejectedFuture` above are illustrative Volvelle types/helpers, not existing declarations. The important ordering is: reserve capacity and register a lazy `Deferred` under the lock; create the `CompletableFuture` bridge and completion hook; only then start the coroutine. This prevents a very short trial from completing before its in-flight record and permit-release hook are installed. The implementation must release a permit exactly once, reject duplicate request IDs, and never hold the lock during Ludii work.

This is a design sketch, not code to paste verbatim. The final implementation must validate `parallelism`, bound accepted requests before creating coroutine jobs, track request IDs, stop admission before draining, and close the owned dispatcher only after active work has completed. The LSP4J adapter continues to expose `CompletableFuture`; `Deferred.asCompletableFuture()` is the bridge at that boundary.

A dedicated `Executors.newFixedThreadPool(...).asCoroutineDispatcher()` is the selected starting point because it gives Volvelle an owned, fixed-size thread pool and an explicit shutdown handle. The executor's internal queue is technically unbounded, so the design is safe only in combination with the synchronous admission gate: at most `parallelism` trial requests may be accepted, and no separate unbounded coroutine backlog is allowed. The benchmark must compare this dispatcher with `Dispatchers.Default.limitedParallelism(N)` before deciding whether dedicated threads justify their lifecycle and memory overhead. Do not use `Dispatchers.IO` for CPU-bound Ludii search.

#### Required coroutine conventions

- One long-lived service-owned `CoroutineScope`; never use `GlobalScope`.
- Adopt coroutines in the **execution service, RPC adapter, admission, lifecycle, shutdown, and asynchronous coordination layers**. Keep ordinary domain logic and the synchronous Ludii adapter functions synchronous unless suspension is actually needed; do not turn every function into `suspend` for stylistic reasons.
- `SupervisorJob` so one independent trial failure does not cancel sibling Trials.
- Use `kotlinx.coroutines.sync.Semaphore.tryAcquire()` (or an equivalent non-suspending bounded gate) before creating a request coroutine. A short synchronized admission section must atomically check `accepting`, acquire capacity, and register the returned future so shutdown cannot miss a just-accepted request.
- One service-owned dedicated dispatcher backed by a fixed-size executor for CPU-bound trial execution. Its threads are created once per JVM service and closed after draining. Benchmark it against a shared `Dispatchers.Default.limitedParallelism(N)` view; do not create multiple independent limited views and assume their parallelism is globally additive or coordinated.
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

The repository pins `kotlinx.coroutines` and `kotlinx-coroutines-test` at 1.11.0 with Kotlin 2.5.0. The Phase 1 dependency is declared directly in each module that imports coroutine APIs (`service` and `simulation-worker`); `transport` remains coroutine-free and its LSP4J service contract remains `CompletableFuture`. The maintainer reports that the complete Gradle test task passes on the required JDK 25 toolchain. References for the selected compatibility baseline: [Kotlin’s coroutines compatibility entry](https://kotlinlang.org/docs/configure-build-for-eap.html), [coroutines 1.11.0 changelog](https://github.com/Kotlin/kotlinx.coroutines/blob/master/CHANGES.md), [Kotlin 2.5.0 release](https://kotlinlang.org/docs/whatsnew25.html).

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
- Stop admitting new Trials under sustained pressure and use hysteresis before restoring slots. Phase 5 implements this as a memory-headroom controller over the same host/cgroup source used by startup admission; it downshifts only new admissions and never preempts active Trials.
- Account for JVM shard health and process-specific memory. Process capacity remains the startup maximum; JVMs are started lazily and failed shards are retired as a whole.
- Support separate JVM shards when a workload requires process isolation or a smaller failure radius.
- Never increase concurrency solely because CPU logical processor count is high.

## 8. Game preparation and reusable resources

The loader writes a temporary `.lud` file for every Trial. Repeated Trials of one Variant still materialize that file independently, but the JVM now reuses immutable Option definitions extracted from the exact source content. On a source-metadata cache miss, Ludii's public `GameLoader` API must load a default Game so Volvelle can inspect the Option declarations. That Game is returned only to the current caller when it is also the requested default configuration; otherwise it is discarded after the immutable metadata snapshot is created. The requested configured Game is compiled separately. On a cache hit, a configured Trial goes directly to configured-game compilation instead of first loading the default Game.

Implemented in Phase 4:

1. A per-JVM LRU cache keyed by the SHA-256 fingerprint of the exact materialized `.lud` bytes. It retains at most 32 entries and an estimated 4 MiB of metadata; oversized entries are used for the current request but are not retained.
2. Deep immutable snapshots of Option/Item names, descriptions, and Ludii selection strings. Volvelle maps each request's complete Option–Item selections against the snapshot before invoking the configured-game loader. Because the cached declarations do not depend on a Variant's selections, selection/configuration results are recomputed per request and no compiled configuration is cached.
3. Cache lookup/retention locks cover only in-memory metadata operations. Ludii loading/compilation occurs outside the cache lock; concurrent cold misses may duplicate preparation, but they never share a mutable Game. Eviction removes the cache's reference, while active callers keep their own references to the immutable snapshot.
4. Explicit invalidation and clear operations, LRU eviction, active-caller reference safety, and retained-byte accounting. A changed source has a different content fingerprint and therefore cannot reuse stale metadata.
5. Separate per-Trial timing phases for source materialization, source-metadata preparation, Option configuration, configured Game compilation, and Trial initialization.

Still deferred:

- Avoid repeated source materialization unless Ludii exposes a supported safe immutable source-loading API.
- Reuse a compiled Game sequentially within an execution lane only after repeated-start/reset tests pass. No Game, Context, Trial, AI, search tree, or other mutable Ludii object is retained in the cache.
- Share compiled definitions only if Ludii exposes a supported immutable representation; do not assume `Game` is immutable.

The metadata weight is a conservative deterministic estimate of retained object/string payload, not an exact JVM heap measurement. The Phase 6 resource campaign must measure the real retained-heap effect and performance value. Temporary source deletion remains safe because cached entries contain only copied strings and immutable Volvelle metadata, never a File or Ludii object.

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

The existing durable FIFO, Simulation status rules, immutable execution configuration, per-Trial random seed identity, and no-automatic-retry policy remain unchanged unless separately designed and tested.

## 10. Benchmark and decision protocol

The former schema-6 diagnostics runner was a historical process-per-worker harness and has been deleted. Its saturation and fixed-work campaign results remain documented in [backend-execution-baseline.md](backend-execution-baseline.md). Do not recreate the runner or add a compatibility reader for its report formats; do not run additional legacy process-per-worker benchmarks or profiling campaigns to satisfy superseded Phase 0/0.5 exit checklists.

The full test procedure, target-topology benchmark matrix, seed contract, concurrency event trace, runtime/resource metrics, statistical analysis, stress/fault controls, artifact schema, runner, and post-freeze execution order are implemented and documented in [backend-testing-redesign.md](backend-testing-redesign.md). Synthetic tests and dry-runs are available during development; real campaigns require Phases 0.5, 3, 3.5, 4, and 5 to be marked passed in the Phase 5 freeze marker. The recorded architecture commit is provenance only; Git ancestry and worktree cleanliness are not campaign gates. Production multi-slot concurrency remains disabled until certification passes.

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

### Phase 0 — Legacy baseline characterization (complete; historical only)

- **Complete:** nine-workload saturation campaign at 1/2/4 process-per-worker JVMs, five repetitions, 50 measured Trials per worker.
- **Complete:** nine-workload fixed-work campaign at 1/2/4 process-per-worker JVMs, five repetitions, 120 measured Trials per point, 16,200 measured Trials in total.
- Retain both report bundles and their manifests unchanged. They are comparison references only; they are not gates for the new architecture.
- Do not rerun the legacy matrix, add JFR/NMT/thread-allocation points to it, or recreate its report-schema compatibility machinery.

**Exit:** complete. The old architecture has enough historical evidence to explain its broad trade-offs. Its results must not be presented as proof of target-architecture performance or concurrency safety.

### Phase 0.5 — JVM and aggregate memory guardrails (implemented; focused validation passed; final resource acceptance deferred)

**Implemented in source:**

- Explicit configurable `-Xmx` is passed to both the inspection sidecar and simulation-worker JVMs; the default is 1,536 MiB through `VOLVELLE_JVM_MAX_HEAP_MIB`.
- Rust owns the aggregate process admission calculation and atomic reservations shared by sidecar and worker launches.
- The estimate includes native/JVM overhead, system/application reserve, cgroup v1/v2 or host-memory inputs, a conservative unknown-limit fallback, and startup JVM-process-capacity clamping.
- Diagnostics expose the effective heap, memory source/limit, reserve, per-process estimate, and maximum process count.

Do not run another capped-heap benchmark against the legacy process-per-worker benchmark harness. The full memory-policy validation belongs to the post-architecture campaign: measure the final shard/slot topology, verify process reservation lifetime in packaged operation, and stress bounded host/cgroup environments. The admission estimate remains a guardrail, not an OS-enforced RSS cap.

**Exit for implementation:** source changes are present. **Final resource acceptance:** deferred to Phase 6; production concurrency remains at one slot until that campaign passes.

### Phase 1 — Coroutine execution foundation (complete; one production slot)

- Added `kotlinx.coroutines` and coroutine test dependencies while keeping LSP4J contracts as `CompletableFuture`.
- Implemented a service-owned `CoroutineScope` with `SupervisorJob`, dedicated fixed-size CPU dispatcher, bounded non-suspending admission, lazy tracked `Deferred` tasks, duplicate in-flight ID rejection, and `Deferred.asCompletableFuture()` bridging.
- Implemented cancellation checkpoints around safe Ludii boundaries and stop-admission/drain/cancel/close shutdown behavior. Synchronous Ludii calls that miss cooperative checkpoints require process-level retirement.
- Added admission/race/duplicate-ID/supervisor-isolation/cancellation/drain tests, LSP4J multiplexing/out-of-order response tests, and real worker-process integration coverage.
- Production capacity remains exactly one Trial slot per JVM. Phase 1 did not enable shared-JVM concurrency.
- **Validation status:** the maintainer reports `./gradlew test` passing on the required JDK 25 environment after the direct `simulation-worker` coroutine dependency was added.

**Exit:** complete. Do not repeat Phase 1 implementation or expand production parallelism as part of this phase.

### Phase 2 — Same-JVM multi-slot execution prototype (implemented experimentally; production disabled)

- Added an opt-in `VOLVELLE_EXPERIMENTAL_TRIAL_SLOTS=2` worker setting. The absent setting defaults to one slot; Phase 2 rejects values other than one or two.
- The experimental two-slot executor's shared-JVM eligibility gate requires the reviewed `Tic-Tac-Toe.lud` source fingerprint (line endings normalized to LF) (`1f830055ae5e7b15205c10a8224202046c2b7c9c7a69023cf7bfc18e2cac30ab`), no Option–Item selections, exactly two `Random` assignments, and a compiled deterministic two-player Tic-Tac-Toe game. A matching game name alone is not sufficient because callers can submit arbitrary Ludii source.
- Phase 2 initially rejected requests outside this allowlist. Phase 3 changes that behavior: Rust routes every non-eligible workload to an exclusive JVM shard, and Kotlin independently prevents it from overlapping another request in that process. The two-slot service constructor still requires the experimental allowlist to be enabled; a compiled-game mismatch fails that Trial before playback.
- Source-audited Ludii 1.3.14 before selecting this narrow allowlist. `Context` has a private static shared RNG used by its copy constructor. The experimental Volvelle agent wrapper enables Ludii's seeded `Context.copyWithSeed()` mode so AI-facing copies receive private RNG objects derived from their Trial's root Context; the normal one-slot path is unchanged. Search agents and other registered agents remain excluded because they may create additional copied contexts, own nested thread pools, or introduce mutable state outside this narrow audit.
- `RandomAI` creates per-instance player/move state and uses `ThreadLocalRandom`; agent choices are not controlled by Volvelle's per-Trial game seed. The Model normally copies Contexts through the AI wrapper, so the experimental wrapper opts into Ludii's `Context.copyWithSeed()` path to avoid the process-wide shared copy RNG. The prototype verifies private AI-facing Context RNGs, not fully reproducible agent choices.
- `LoaderOfLudiiGame` serializes GameLoader/Compiler loading and compilation. Every Trial still receives its own newly compiled `Game`, `Context`, `Trial`, root RNG, agents, playback counters, and result mapping; only already-created independent Trials overlap.
- The Kotlin service supports an owned two-thread execution dispatcher and two non-blockingly admitted coroutine slots. It continues to use the existing `CompletableFuture` JSON-RPC contract and rejects requests beyond capacity.
- Rust's global Simulation FIFO, worker-process pool, persistence, and aggregate resource authority remain unchanged until Phase 3. The current Rust path still leases a process for one Trial at a time, so this opt-in is a Kotlin/JSON-RPC prototype and does not yet increase application throughput.
- Added focused tests for configuration validation, actual two-Trial overlap through the real Ludii executor, separate Game/Context/Trial/AI-facing RNG/agent identities, root game-seed application, over-admission rejection, failure/cancellation isolation, mandatory allowlist composition, modified-source rejection, search-agent rejection, and two concurrent RPC requests through one worker process.
- Production remains at one slot. Do not choose a slot optimum, claim a performance improvement, or enable the experimental setting in normal application launches.

**Exit:** the narrow prototype and the Phase 2 RNG-isolation correction are reported passing on the maintainer's JDK 25 toolchain. Final workload certification, complete agent/game eligibility, resource qualification, and performance comparison are deferred to Phase 6. The current public Ludii adapter does not expose deterministic per-agent seed control; the Phase 6 seed contract and workload metadata explicitly document uncontrolled agent randomness rather than implying a guarantee that does not exist. Uncertified workloads must retain an exclusive process-slot path.

### Phase 3 — Rust process/slot separation (implemented; focused validation passed)

- `ConfigurationOfLudiiExecutionTopology` reads `VOLVELLE_EXPERIMENTAL_TRIAL_SLOTS` in Rust. The default is one logical slot per JVM; two is the opt-in experimental topology. The JVM worker reads the same inherited environment variable and constructs the matching coroutine dispatcher.
- `PoolOfLudiiSimulationWorkers` now owns two independent limits: process permits, which bound JVM count and memory reservations, and global Trial-slot permits, which bound concurrently admitted requests. Each process entry owns a local slot semaphore. An isolated lease reserves every local slot exclusively; shared leases may coexist only on a shard when the request passed the same-JVM workload gate.
- The Rust coordinator classifies the reviewed Tic-Tac-Toe source fingerprint, no selections, and exactly two Random assignments mapped to player positions 1 and 2 as shareable. Kotlin independently applies the same source/assignment allowlist and checks the compiled game before execution. Every other workload remains supported through an exclusive lease on an otherwise-idle JVM shard; it is not rejected merely because shared-JVM mode is enabled.
- A process shard owns one bidirectional Content-Length JSON-RPC connection. Rust clones the LSP4J-compatible `Peer` for concurrent requests; the RPC library correlates each response with its request ID, including out-of-order completions. Kotlin applies its own bounded local admission and exclusive-request gate as defense in depth.
- The coordinator uses non-blocking slot acquisition while it has completed work awaiting persistence. It commits each Trial result before dropping that Trial's lease and returning the process-local/global slot permits. Pause and orderly shutdown stop new claims, drain all in-flight RPCs, persist their results, and only then release the Simulation lease and process resources.
- A failed transport retires the complete JVM shard. Every in-flight Trial on that shard resolves as failed through its own request/lease path; unrelated shards continue independently. Interrupted work is not automatically retried. The per-process memory reservation remains held until the last outstanding lease reference to the retired process is released.
- Rust remains authoritative for CPU-requested global Trial capacity and aggregate JVM memory admission. The machine preference is now a global concurrent-Trial ceiling; process capacity is separately derived from the memory-admitted JVM process budget, with one process reserved for the lazy inspection sidecar. With `S` requested Trial slots, `Pmax` simulation JVMs admitted by memory, and `N` configured slots per process: `process_capacity = min(S, Pmax)` and `execution_slot_capacity = min(S, process_capacity * N)`. The process capacity deliberately permits one process per Trial so uncertified workloads can use isolated JVMs even when two-slot sharing is enabled.
- The Settings and Usage presentation, persisted preference contract, Tauri commands, generated bindings, and frontend consumers now use Trial-slot terminology. JVM process and shard terminology is reserved for actual process lifecycle and memory admission.
- Added focused Rust coverage for global and local slot bounds, isolated fallback, process-retirement reservation lifetime, strict allowlist classification, and real coordinator dispatch of two Trial requests through one JVM shard. Existing Kotlin tests cover local shared/exclusive admission, request-ID correlation under out-of-order responses, and a real worker process receiving concurrent requests through one connection.

The two-slot topology remains experimental and production-disabled by default. A request is shared only when both Rust and Kotlin independently classify it as eligible; all other requests execute exclusively. The full workload and resource certification remains deferred to Phase 6.

**Exit:** process count and logical Trial concurrency are separate in the application path, and the focused Rust/Kotlin validation is recorded as passed in the Phase 5 freeze marker. Production multi-slot defaults remain disabled pending Phase 6 certification.

### Phase 3.5 — Persistence and artifact model redesign (implemented; focused validation passed)

- Implement the database bottom-up from durable domain entities and the new process/slot execution architecture. The implemented target is specified in [Persistence and artifact storage redesign](persistence-redesign.md).
- Keep live JVM handles, process/slot semaphores, in-flight RPCs, coroutine jobs, memory reservations, and instantaneous telemetry in runtime memory. Keep durable Simulation/Trial history and the cross-process single-Simulation lease in SQLite.
- Split logical Trials from physical execution attempts. Move worker-process and slot attribution to `trial_attempts`; a JVM instance can execute many Trial attempts, and a logical Trial can retain multiple attempts if a future explicit recovery policy permits retry.
- Split immutable Simulation configuration snapshots from mutable Simulation lifecycle rows. Preserve stable identifiers, each Trial's persisted game seed, configuration fingerprints, results, and historical timestamps during migration.
- Keep immutable `.lud` source text in SQLite for atomic Prototype inspection. Materialized `.lud` files remain request-private temporary files. Put high-volume diagnostics, profiling traces, and any future large replay streams in files with a content-addressed manifest; do not persist live resource samples as one database row per sample.
- The fresh canonical schema and Rust persistence/domain refactor are present in source. The focused persistence/schema validation is recorded as passed in the Phase 5 freeze marker. This is a fresh-schema development project, not a forward-migration policy; see [Development](development.md) and [Persistence and artifact storage redesign](persistence-redesign.md).
- Keep artifact catalog tables deferred until the first durable file-backed diagnostic/replay output exists. Machine preferences stay in Tauri Store; live telemetry remains in memory/Tauri events.
- Keep the Cargo build-script migration-directory watch and exact migration-history/index assertions introduced with the schema-test correction.

**Exit:** the target relational model and ownership boundary are documented, the coordinated schema/persistence implementation is present, and the focused persistence validation is recorded as passed. No application behavior depends on a Trial owning a single JVM worker ID. This phase does not run the deferred full performance campaign.

### Phase 4 — Preparation reuse and memory optimization (implemented; focused validation passed)

- Implemented a per-JVM bounded LRU for immutable Option mapping metadata keyed by exact source SHA-256. The default limits are 32 entries and an estimated 4 MiB; entries larger than the byte budget are not retained.
- Cache only deep-copied immutable Volvelle metadata. Every request still receives its own fresh Ludii `Game`; `Context`, `Trial`, agent instances, search state, and execution resources remain Trial-owned.
- Use the first default Game load to extract metadata on a cold miss, and reuse that same transient Game only for that one request when the requested configuration is the default. For configured requests, subsequent cache hits skip the repeated default Game load and proceed directly to configured compilation.
- Keep cache locks out of Ludii loading/compilation. Concurrent cold misses may perform duplicate metadata preparation, but cannot share mutable objects.
- Split Trial timing into source materialization, source-metadata preparation, Option configuration, Game compilation, and per-Trial initialization.
- Add focused tests for cache hits, source-identity invalidation, explicit invalidation, LRU eviction, active-use safety, immutable snapshots, and retained-byte bounds, plus integration coverage that two preparations reuse metadata but produce different Game instances.

**Exit:** bounded reuse mechanisms, deterministic source identity, eviction, and ownership rules are implemented, and focused Kotlin validation is recorded as passed in the Phase 5 freeze marker. Their performance value and actual retained-heap effect are measured later in Phase 6.

### Phase 5 — Architecture completion and freeze (implementation, focused validation, and freeze marker recorded)

- Complete the process/slot topology, Rust scheduling, RPC multiplexing, JVM supervision, global resource admission, bounded preparation reuse, diagnostics, and safe fallback paths. The implementation retains process permits for JVM lifetime, releases Trial-slot permits only after result persistence, retires a complete shard after transport failure, and keeps non-certified workloads on exclusive process leases.
- Keep the startup-resolved topology as a hard upper bound. Production remains one slot per JVM by default. The opt-in two-slot topology remains experimental and shares a JVM only for the exact reviewed default Tic-Tac-Toe source with no Option–Item selections and two Random agents assigned to players 1 and 2. All other workloads use an otherwise-idle exclusive JVM shard.
- Apply a runtime memory-pressure policy to **new Trial admission**, not to running Trials. The threshold is the startup plan's OS/application reserve plus one estimated JVM-process reservation. Two consecutive samples below that threshold reduce the effective Trial ceiling by one; if either sample in the confirmed pressure streak is below half the threshold, the transition closes admission (zero new slots). Three consecutive samples at or above the recovery threshold restore one slot, where the recovery threshold is the pressure threshold plus the greater of 25% of that threshold or 256 MiB. Samples in the hysteresis band reset both streaks. Missing measurements do not imply recovery.
- Sample the same memory source used by startup admission. Host-based plans use current host-available memory; cgroup plans re-read the selected cgroup hierarchy and conservatively bound it by host-available memory when that measurement is available. A failed cgroup sample stays unknown rather than falling back to host RAM. Existing Trials are never preempted, and a Simulation with pending Trials but zero effective admission retains its FIFO lease while waiting for memory recovery or a lifecycle directive. Process capacity itself remains a startup maximum; the pool starts shards lazily and does not kill healthy shards merely to chase a changing memory sample.
- Publish the configured maximum and current effective Trial-slot limit with machine-resource events. Record adaptive reductions/recoveries as structured logs. This is operational admission feedback, not the detailed per-JVM event trace and resource campaign reserved for Phase 6.
- Document the final supported topologies and workload eligibility rules. Record the Phase 5 freeze marker and the five passed focused validation gates before beginning Phase 6 certification campaigns; the commit hash is informational provenance, not a Git-ancestry gate.
- Do not add benchmark-only shortcuts that bypass the production Rust/Kotlin execution path.

**Implementation and freeze exit:** the runtime policy, coordinator wake-up path, machine-resource diagnostics, and topology documentation are present in source. The freeze marker records Phase 0.5, 3, 3.5, 4, and 5 as passed. The architecture commit is informational provenance; campaign eligibility does not require Git ancestry or a clean worktree. Final capped-heap/resource acceptance, production multi-slot certification, and packaged fault/lifecycle tests remain Phase 6 work.

### Phase 6 — Replacement test system, final certification, and performance evaluation (smoke and fixed-work screening complete; certification in progress)

- Implemented `scripts/run_backend_validation.py` with one canonical campaign/report schema, safe resume, fixed-work and saturation matrix expansion, resource guardrails, bounded abort/drain behavior, validation, analysis, and architecture-decision reporting.
- Implemented a Rust integration driver that executes through the production coordinator, worker supervisor, JSON-RPC path, Kotlin/Ludii workers, and SQLite Attempt persistence.
- Implemented per-JVM execution/runtime traces and Rust coordinator/lease/persistence traces. Validators prove same-JVM overlap from execution events, not process count or periodic samples.
- Added a reviewed workload registry. The exact Tic-Tac-Toe/two-Random workload is currently executable; the other historical candidate workloads remain blocked until their exact source/configuration details are reviewed.
- Added synthetic runner/trace/resource tests. The real single-JVM smoke campaign and the 15-point fixed-work topology screening have completed and validated. Saturation, broader workload correctness, resource stress, fault injection, JFR/NMT profiling, and packaged lifecycle campaigns remain outstanding.
- Use campaign results to select certified slot/shard defaults and consider adaptive production tuning. Retain all legacy campaign files as historical evidence.

**Exit:** all correctness, concurrency, resource, lifecycle, performance, and reproducibility gates in `backend-testing-redesign.md` pass. Until then, production concurrency remains at one slot and uncertified workloads use safe isolation. The current snapshot does not claim Phase 6 certification.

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
10. Phase 1 is complete at one production slot; the maintainer reports `./gradlew test` passing on JDK 25.
11. The old saturation and fixed-work campaigns are retained as historical process-per-worker references and are not prerequisites for the redesigned architecture.
12. Phase 6 certification campaigns must run only after Phases 2–5 are complete and frozen; the harness and synthetic validators may be implemented beforehand. Focused correctness tests remain required during implementation.
13. Same-JVM multi-slot execution remains experimental and production-disabled until Phase 6 certification passes.

### Open questions to resolve during Phase 2 and Phase 6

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

Phase 1 is already implemented and its test suite is reported passing; keep production at one slot. Proceed with the architecture work in Phases 2–5 without extending or rerunning the legacy process-per-worker benchmark system. Continue focused correctness tests as each component changes, but defer the comprehensive testing/benchmark/diagnostics redesign and all final topology/performance campaigns to Phase 6, after the architecture is frozen. Phase 6 must exercise the actual Rust/Kotlin architecture and prove seed/state isolation, real same-JVM concurrency, memory-budget compliance, fault containment, and repeatable useful throughput before production multi-slot defaults are enabled.
