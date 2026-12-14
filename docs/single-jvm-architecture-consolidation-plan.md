# Single-JVM Architecture Consolidation Plan

- **Status:** Architecture decision approved; Phases 0–5 are implemented in source. Phase 5 toolchain and Kotlin acceptance checks remain unverified because this environment has JDK 21 rather than JDK 25, the Ludii JAR is not part of the source archive, and the Gradle distribution is not cached. Phases 6–7 remain pending.
- **Decision:** Consolidate all Volvelle-owned Ludii operations into one supervised JVM and remove process sharding and alternate worker topologies.
- **Compatibility:** Keep every application, transport, database, and campaign contract at **v1**. This is pre-release work: breaking compatibility with previous development databases and campaign artifacts is acceptable. Do not introduce v2 APIs, versioned endpoints, or compatibility readers.
- **Benchmark policy:** Do not launch another performance or saturation campaign until every refactoring phase and its acceptance tests are complete.
- **Ludii boundary:** Continue to use the unmodified Ludii 1.3.14 dependency. Do not modify Ludii source, bytecode, or distributed artifacts.

## 1. Target architecture decision

Volvelle will have **one Ludii JVM process per running desktop application**. That process will own game inspection, game compilation, agent discovery/inspection, and all Trial execution. The current inspection/compilation sidecar and simulation-worker process become one runtime application with one JSON-RPC endpoint and one bidirectional protocol connection.

Rust remains the application-level authority for the persistent Simulation FIFO, Trial claiming, result persistence, machine-resource policy, and supervision of the single JVM process. Kotlin owns Ludii object lifetimes, runtime admission, bounded Trial execution slots, and the dedicated CPU executor used for synchronous Ludii calls.

The target runtime looks like this:

```mermaid
flowchart TD
    UI[Desktop UI] --> RUST[Rust application and Simulation coordinator]
    RUST --> FIFO[Persistent FIFO: one active Simulation]
    FIFO --> SUP[One lazy Ludii runtime supervisor]
    SUP --> RPC[One JSON-RPC peer and stream]
    RPC --> JVM[One Ludii JVM runtime]
    JVM --> GATE[Runtime admission gate]
    GATE -->|exclusive lease; drain Trial slots| INSPECT[Inspect / compile / agent discovery]
    GATE -->|bounded concurrent leases| SLOTS[Trial slots 1..N]
    SLOTS --> T1[Independent Game / Context / Trial / AI / search tree]
    SLOTS --> T2[Independent Game / Context / Trial / AI / search tree]
    SLOTS --> TN[Independent Game / Context / Trial / AI / search tree]
    T1 --> STORE[Persist outcome before releasing slot]
    T2 --> STORE
    TN --> STORE
```

There is no process-count dimension, no shard pool, and no fallback process per Trial. A workload that is not certified for concurrency runs **exclusively in the same JVM**; it does not cause another JVM to be spawned. Certified workloads can use the configured number of Trial slots in that JVM.

The existing global Simulation FIFO remains unchanged: Trials from different Simulations do not overlap. The slot count applies only to Trials belonging to the one Simulation that currently owns the execution lease.

### 1.1 Why merge the two JVM supervisor roles

Before Phase 1, the Kotlin build exposed two application modules:

- `:sidecar` served game inspection, compilation, and agent discovery.
- `:simulation-worker` served Trial execution.

Phase 1 replaced those Kotlin applications with one `:runtime` module, one composition root, and one RPC service exposing all five methods. Phase 2 now gives Rust one lazy `RuntimeOfLudii` supervisor shared by inspection and Trial execution, one child-process generation at a time, one RPC peer, and one global Trial-slot allocator. A generation-bound Trial lease pins requests to the process generation whose ID is persisted with the Attempt, so a delayed lease cannot silently execute on a replacement process.

The target trade-off is intentional: a runtime crash affects inspection, compilation, and every in-flight Trial. The failure policy is defined in Section 5; it must be tested rather than hidden by reintroducing shards.

## 2. Target ownership and invariants

### Rust owns

- The persistent FIFO and the invariant that only one Simulation owns execution at a time.
- Trial claiming, immutable per-Trial seeds, result persistence, and the rule that persistence completes before the slot is released.
- One lazily started `RuntimeOfLudii` process supervisor and one RPC peer.
- The single runtime's memory reservation and the effective global Trial-slot ceiling.
- Pause, stop, cancellation, shutdown, runtime retirement, and mapping of runtime failure to all affected in-flight attempts.
- Machine settings for the desired Trial-slot ceiling, clamped by available parallelism, memory admission, and workload certification.

### Kotlin owns

- One composition root for inspection, compilation, agent discovery, and Trial execution.
- One `LoaderOfLudiiGame` lifecycle and any safe source/compiled metadata caches.
- One coroutine scope and one bounded admission controller for Trial slots and exclusive Ludii operations.
- One fixed-size executor/dispatcher for synchronous CPU-bound Ludii calls.
- One independent mutable object graph per active Trial: `Game`, `Context`, `Trial`, RNG state, AI instances, MCTS/UCT tree, and result accumulator.
- The worker-side validation of runtime admission and request invariants; Rust remains the outer scheduler, but Kotlin does not trust a requested slot count blindly.

### Non-negotiable invariants

1. Exactly one Ludii runtime JVM is active for a Volvelle desktop application.
2. Exactly one JSON-RPC process connection exposes both inspection/compile/agent methods and Trial methods.
3. At most `N` Trials execute concurrently in that JVM, where `N` is the effective slot capacity.
4. Inspection, compilation, or agent-registry operations that touch non-thread-safe Ludii global/loader state acquire an exclusive runtime lease: stop admitting new Trials, drain existing Trial slots, perform the operation, then resume admission.
5. No mutable `Game`, `Context`, `Trial`, AI object, or search tree is shared between active Trials.
6. Every Trial has its own independent OS-CSPRNG-generated signed 64-bit game seed, persisted before dispatch, unique within that Simulation, and immutable. The exact persisted seed is applied to the Ludii Context RNG. This does not promise that every agent's internal randomness is controllable or replayable.
7. A Trial slot is released only after the result/terminal state has been durably persisted.
8. Uncertified workloads are serialized within the same JVM. They do not trigger isolated JVMs or process-per-Trial execution.
9. No automatic retry of a Trial after an uncertain runtime/process failure. Each logical Trial is resolved according to the existing failure policy; a new runtime generation may serve subsequent work.
10. Ludii 1.3.14 remains an unmodified external dependency. No reflection, instrumentation, bytecode modification, or internal-state mutation is introduced to make concurrency possible.

## 3. Refactoring phases and code changes

The phases are ordered. Do not start the next phase until the preceding phase's focused tests pass. Do not run benchmark campaigns during Phases 1–7.

### Phase 0 — Freeze the decision and remove stale assumptions from the plan of work

**Status: Complete.** The approved single-JVM decision is recorded in [Architecture](architecture.md#1-runtime-architecture-and-ownership), and this document is the ordered implementation checklist. The source tree remains transitional; Phase 0 does not change runtime behavior, database schemas, or application/transport contracts. Preserve all schema, API, event, transport, and campaign labels at **v1**. This project is still pre-release, so earlier v1 development database contents and benchmark artifacts may be discarded; do not add a compatibility layer to keep them readable.

**Completion record:** the target architecture is authoritative, all process-sharding concepts below are explicitly identified as removal targets rather than target options, and the pre-release v1 compatibility policy is unambiguous.

Explicitly retire these concepts from the target architecture:

- JVM shard/process capacity as a scheduling dimension;
- `slots_per_process` and per-process semaphores;
- `ModeOfLudiiTrialSlot::{Shared, Isolated}` as a process-routing decision;
- exclusive/isolated JVM fallback for unverified workloads;
- `VOLVELLE_EXPERIMENTAL_TRIAL_SLOTS` as a second source of slot configuration;
- shard IDs, per-shard logs, and shard-specific resource reservations;
- a process reservation reserved for the sidecar.

Keep workload safety classification, but reduce its outcome to **concurrent in the one JVM** or **exclusive in the one JVM**.

### Phase 1 — Build one Kotlin runtime composition root

**Status: Implemented; validation pending on the required JDK 25 / Gradle 9.9.4 toolchain.**

**Primary code areas**

- `ludii-service/settings.gradle.kts`
- `ludii-service/modules/runtime/`
- `ludii-service/modules/transport/src/main/kotlin/com/gabdumal/volvelle/transport/ServerOfRpc.kt`
- `ludii-service/modules/transport/src/main/kotlin/com/gabdumal/volvelle/transport/ServiceOfVolvelle.kt`
- `ludii-service/modules/transport/src/main/kotlin/com/gabdumal/volvelle/transport/simulations/ServiceOfLudiiSimulation.kt`
- `ludii-service/modules/service/`
- `client/prepare-ludii-service.sh`

**Changes**

1. Introduce one application module, preferably `:runtime` at `ludii-service/modules/runtime/`.
2. Move the two existing composition roots into one `ApplicationOfLudiiRuntime` and one `Main.kt` entry point. The runtime depends on `:transport`, `:service`, and `kotlinx-coroutines`.
3. Compose inspection, compilation, agent discovery, and simulation services around one runtime-owned loader/cache. Do not share mutable loaded `Game` instances between Trials.
4. Expose both existing RPC method groups through one concrete service implementation and one `ServerOfRpc.start(...)` call. Prefer a small explicit composite interface/delegating implementation over reflection or a generic dispatch framework. Add transport integration tests proving all existing RPC methods are discoverable on the same endpoint and request IDs still correlate out-of-order responses.
5. Add a Kotlin runtime admission gate. Trial requests acquire bounded slot leases. Inspection/compile/agent-registry operations acquire an exclusive lease that prevents new Trial admission and waits for active Trials to drain. Ensure waiting exclusive operations cannot starve behind a continuous stream of Trials.
6. Make loader/cache thread-safety explicit. If a Ludii 1.3.14 loader operation is not safe concurrently with Trial setup, serialize that narrow operation; do not serialize the entire Trial once a per-Trial object graph is independent and certified.
7. Preserve `CompletableFuture` only at the LSP4J/JSON-RPC boundary. Keep coroutine orchestration inside Volvelle's Kotlin service layer.
8. Delete the separate sidecar and simulation-worker application modules after the unified runtime tests replace their coverage. Keep shared `:service`, `:transport`, `:diagnostics`, and the test-only `:test-fixtures` module.
9. Change `client/prepare-ludii-service.sh` to build and stage one `:runtime:installDist` distribution.

**Implementation record**

- Added `:runtime` with one `ApplicationOfLudiiRuntime` and `Main.kt`; removed the separate Kotlin `:sidecar` and `:simulation-worker` application modules.
- The runtime shares one `LoaderOfLudiiGame` and metadata cache across game inspection, compilation, agent discovery, and Trial execution. Each Trial still constructs its own mutable Ludii object graph.
- `ServiceOfVolvelle` now exposes both game/agent and Trial method groups. `ImplementationOfLudiiRuntimeService` delegates explicitly through one `ServerOfRpc.start(...)` call.
- Added a FIFO runtime admission gate with bounded shared Trial leases, exclusive inspection/compile/agent leases, and starvation prevention. Synchronous Ludii calls retain their lease until the underlying operation has actually returned, even if the RPC caller cancels.
- The packaging script builds/stages one `:runtime:installDist`; all Rust Ludii operations now use the same lazy runtime supervisor, child process, and JSON-RPC peer (Phase 2).
- Added admission-gate tests, one-endpoint method discovery and out-of-order RPC multiplexing tests, and a real runtime-process test covering inspection before and after a Trial.

**Validation limitation:** the available environment reports Java 21, while the project toolchain requires Java 25; the Gradle wrapper also cannot download Gradle 9.9.4 because outbound network access is unavailable. The Kotlin tasks therefore have not been executed here.

**Acceptance tests**

- One process exposes inspection, compilation, agent discovery, and Trial execution methods through one RPC stream.
- Multiple concurrent Trial requests complete out of order without response mix-ups.
- Inspection/compile waits for active Trials; while it holds the exclusive lease, Trial admission is blocked; waiting inspection/compile cannot starve.
- Shutdown stops admission, drains or fails active work according to the Rust contract, closes the dispatcher, and exits the process.
- A Ludii runtime integration test proves inspection can precede Trials and Trials can precede later inspection through the same process instance.

### Phase 2 — Replace Rust's shard pool with one runtime supervisor

**Status: Implemented; Rust compilation and coordinator tests remain unverified because this environment has no Cargo/Rust toolchain.**

**Primary code areas**

- `client/src-tauri/src/features/simulations/worker_pool.rs`
- `client/src-tauri/src/infrastructure/execution_topology.rs`
- `client/src-tauri/src/features/simulations/coordinator.rs`
- `client/src-tauri/src/features/simulations/coordinator/dispatch.rs`
- `client/src-tauri/src/integrations/ludii.rs`
- `client/src-tauri/src/integrations/ludii_simulation.rs`
- `client/src-tauri/src/app/setup.rs`

**Changes**

1. Replaced `PoolOfLudiiSimulationWorkers` with one `RuntimeOfLudii` supervisor: one child process, one stdin/stdout JSON-RPC peer, one runtime generation ID, and one lifecycle state machine.
2. Kept lazy startup so a user who only launches Volvelle does not immediately pay the JVM startup cost. First inspection, compile, agent-discovery, or Trial request starts the same runtime.
3. Removed worker maps, process-pool semaphores, local-per-process slot semaphores, runtime process-capacity calculations, process retirement/reuse pools, per-shard slot-index allocation, and `ModeOfLudiiTrialSlot::{Shared, Isolated}`.
4. Replaced them with one global slot allocator/semaphore and a single runtime-generation lease. The global Simulation FIFO remains the outer scheduling boundary.
5. Phase 2 initially retained `worker_instance_id` as a runtime-generation identity. Phase 4 renamed it to `runtime_instance_id` in the canonical v1 schema; `slot_index` remains the logical slot identity within that runtime. Do not preserve shard semantics in the name or behavior.
6. When runtime startup or transport fails, mark every in-flight request associated with that runtime generation as failed/indeterminate using the existing no-automatic-retry policy, release leases only after persistence, terminate/retire the process, and allow a new generation to start for later operations. Generation-bound request handles prevent stale leases from being redirected to a replacement child. There are no unrelated shards to preserve.
7. Keep Rust's memory-pressure adaptive admission, but make it calculate capacity for one JVM and its requested Trial slots rather than reserving capacity for multiple process instances.
8. Removed `VOLVELLE_EXPERIMENTAL_TRIAL_SLOTS`; the persisted machine Trial-slot preference is the only user-facing source of desired capacity. Startup currently clamps the effective capacity to one while workload concurrency certification is pending.

**Acceptance tests**

- The `RuntimeOfLudii` state machine prevents overlapping child generations; a replacement starts only after the previous child's termination signal.
- Runtime supervisor tests cover lazy construction, one shared worker across slot leases, slot release on startup failure, and explicit shutdown.
- Starting an inspection and a Simulation concurrently still creates only one process and one RPC connection.
- Global Trial leases never exceed effective slot capacity; each slot is released exactly once.
- A runtime crash fails all attempts on that runtime generation; it does not silently retry a Trial; a later request can start a new generation.
- Coordinator tests now cover generation replacement after a transport failure, multiple Trial slots sharing one generation, out-of-order completion, pause/drain, cancellation, and application shutdown. They have not been executed in this environment.
- Pause, stop, cancellation, app shutdown, and SQLite persistence-before-slot-release retain their existing semantics.
- No Rust code or test refers to a shard pool, per-process semaphore, isolated process fallback, or process capacity as an execution choice.

### Phase 3 — Simplify memory admission and machine settings

**Status: Implemented in Rust and frontend source.** The generated Specta machine binding must be regenerated with the documented exporter when the Rust toolchain is available; do not hand-edit generated TypeScript.

**Primary code areas**

- `client/src-tauri/src/infrastructure/jvm_memory.rs`
- `client/src-tauri/src/infrastructure/machine_settings.rs`
- `client/src-tauri/src/features/machine/commands.rs`
- `client/src-tauri/src/features/machine/dto.rs`
- `client/src-tauri/src/app/setup.rs`
- `client/src/routes/settings/-sections/section-of-performance.tsx`
- `client/src/routes/simulations/-sections/section-of-usage.tsx`
- corresponding TypeScript tests and generated Tauri bindings

**Changes**

1. Simplify the remaining process-count reservation model into a canonical single-JVM heap/native reservation plus OS/application headroom.
2. Phase 2 already removed the reserved-process-for-sidecar rule and hidden `VOLVELLE_EXPERIMENTAL_TRIAL_SLOTS` override. Phase 3 should refine the single-runtime budget rather than reintroduce process-topology calculations.
3. Derive the effective Trial-slot ceiling from the user's existing `all_available`/`limited` preference, process-available CPU parallelism, memory estimate, per-additional-slot memory budget, and workload certification. Use one canonical preference and make the effective capacity explicit.
4. Keep memory admission honest: it is an admission estimate, while cgroup memory limits remain the kernel containment boundary. Expose memory-limit and heap-configuration sources, estimated JVM heap/native budget, per-additional-slot budget, and memory-supported capacity; do not imply that a slot count enforces CPU utilization.
5. Keep machine settings focused on Trial-slot capacity. Remove only remaining process/shard-specific diagnostics or fields if any exist; do not add a process-count setting.
6. Regenerate Specta bindings from authoritative Rust declarations if a serialized DTO changes. Do not hand-edit generated TypeScript.

**Acceptance tests**

- Effective slots are at least one when runtime admission is possible and never exceed CPU, user preference, workload safety, or memory budget. The current workload-safety ceiling is one until multi-slot certification is complete.
- No sidecar reservation or process-capacity fields remain in settings/resource DTOs.
- All memory values remain lossless across the Rust/TypeScript boundary.
- Settings and Usage continue to distinguish desired capacity, effective capacity, and live slot usage.

### Phase 4 — Remove sharding from persistence, traces, campaigns, and documentation

**Status: Implemented in source.** The canonical v1 schema and Attempt identity use `runtime_instance_id`; JVM/coordinator traces use `runtimeInstanceId` and `slotIndex`; campaign points use one `runtimeProcessCount` and `trialSlotCount` only. The runner rejects retired process/shard fields and revalidates raw artifacts before analysis. The Python validation suite passes; Rust and Kotlin toolchain gates remain to be run in a configured development environment. Reset pre-release local databases and discard old campaign directories after applying this breaking v1 change.

**Primary code areas**

- `client/src-tauri/src/features/simulations/persistence/`
- `client/src-tauri/src/features/simulations/coordinator/backend_validation.rs`
- `scripts/run_backend_validation.py`
- `scripts/tests/test_backend_validation.py`
- `scripts/backend-validation/final-architecture.json`
- `docs/architecture.md`
- `docs/development.md`
- `docs/testing-and-performance.md`
- `docs/kotlin-style-guide.md`
- `README.md` where the runtime launch/build structure is described

**Changes**

1. Keep all schema and API identifiers at **v1**. Do not add versioned API paths, version-specific DTOs, or legacy compatibility code.
2. Treat old development databases and old campaign artifacts as disposable. Update the canonical v1 schema and fixtures directly; document that the developer must reset/recreate their local database and discard old in-progress campaigns after the breaking refactor. Do not add a v2 migration solely to preserve pre-release data.
3. Remove `shardId`, `processCapacity`, `slotsPerProcess`, shard file naming, and per-shard artifact aggregation from current event and campaign contracts. Replace with one `runtimeInstanceId`/runtime generation identity and `slotIndex` where provenance is useful.
4. Preserve per-Trial seed fields and the CSPRNG/unique/immutable contract exactly as already decided. A campaign creates a seed plan once and pairs it across slot-count comparisons within that campaign; a new campaign creates fresh seeds. This is experimental pairing, not a replay guarantee for uncontrolled agents.
5. Change the benchmark matrix from a topology comparison to one runtime topology with a slot-count dimension (initially 1, 2, 4, 8). There is no shard topology in the configuration or report.
6. Update validators, analyses, synthetic tests, docs, and examples to remove process-shard language and assert the one-runtime invariant.
7. Keep historical benchmark reports as archived evidence only if desired, but do not add a reader or compatibility path for them. The current v1 analyzer accepts only the new v1 contract.

**Acceptance tests**

- Campaign generation contains only one JVM runtime per point and a slot-count dimension.
- Validator rejects any artifact claiming more than one runtime process.
- Traces correlate the coordinator, runtime process, slot, and runtime generation without shard identifiers.
- All generated current manifests, validation reports, and analysis reports retain `schemaVersion: 1`.
- Old artifacts are rejected cleanly; no v2 or legacy parser is introduced.

### Phase 5 — Kotlin and Gradle modernization review (no stylistic rewrite)

**Status: implemented in source; full toolchain validation pending on JDK 25.** The modernization focuses on the unified runtime and ownership boundaries, not converting every loop or mutable variable into a functional expression. The review closed the temporary Ludii agent-inspection lifecycle, narrowed reflective fallback handling, and added direct tests for runtime RPC cancellation/shutdown and bounded Trial-executor threads.

**Selected toolchain set**

| Component | Pinned version | Assessment |
| --- | ---: | --- |
| Kotlin Gradle plugin/compiler | 2.5.0 | Current stable release as of 2026-12-14. |
| Gradle wrapper | 9.9.4 | Exact Gradle version in Detekt alpha.8's published test matrix; above Kotlin 2.5.0's fully supported maximum (9.8.1), so the Kotlin Gradle Plugin caveat below remains explicit. |
| JDK toolchain | 25 | Appropriate for the current Kotlin 2.5 / Ludii runtime environment. |
| kotlinx.coroutines | 1.11.0 | Structured-concurrency APIs are already used; keep unless a tested compatible update provides a concrete benefit. |
| ktlint Gradle plugin | 15.0.1 | Keep and preserve existing checks. |
| Detekt | 2.0.0-alpha.8 | Pre-release; its published matrix is Kotlin 2.5.0 / Gradle 9.9.4 / JDK 25. The wrapper now matches that tested Detekt set; KGP is just beyond its fully supported Gradle ceiling and must be validated on the actual build. |
| Kotest | 6.2.7 | Keep current property/assertion/test use unless a specific gap appears. |

The source already uses `val`, nullable types, immutable DTOs, data/sealed types, `when`, collection builders, `repeat`, `try/finally`, structured coroutines, owned `SupervisorJob` scopes, bounded dispatchers, and focused Java interop. `CompletableFuture` is appropriately confined to the LSP4J boundary; synchronous CPU-bound Ludii search should not be moved to `Dispatchers.IO`.

**Modernization tasks**

1. Preserve one owned `CoroutineScope(SupervisorJob() + CoroutineName(...))` for the runtime service. No `GlobalScope` or unbounded `async` fan-out.
2. Keep bounded admission **before** launching per-Trial coroutines. Waiting work must not become an unbounded collection of coroutines queued behind a semaphore.
3. Keep a dedicated fixed-size CPU executor for synchronous Ludii search. Compare `Dispatchers.Default.limitedParallelism(N)` only as a focused implementation experiment; it is not a drop-in replacement for an owned bounded thread pool and does not bound waiting coroutines.
4. Keep all Trial state and seed values in immutable request-owned data, never `ThreadLocal`, dispatcher thread identity, or coroutine identity.
5. Use `use` for closeable resources, `try/finally` for lifecycle cleanup, sealed/domain errors for expected outcomes, and keep broad exception normalization only at the documented Ludii foreign-library boundary.
6. Use Kotlin 2.5 language features only where they improve clarity. Consider the unused-return checker and stable name-based destructuring after the refactor, but do not adopt experimental full value classes, companion extensions, or new syntax merely to appear modern. No language feature should force a new public/versioned API.
7. Re-evaluate the Detekt alpha/Gradle pairing and coroutines compatibility in a small toolchain-only validation step. The wrapper is pinned to 9.9.4 to match Detekt alpha.8's published Kotlin 2.5.0 / Gradle 9.9.4 / JDK 25 test matrix. Kotlin 2.5.0's fully supported Gradle maximum is 9.8.1; the Kotlin docs permit newer Gradle versions with possible deprecation warnings or unsupported features. This trade-off is explicit, not described as fully supported, and must be accepted by running the build on JDK 25. Do not weaken any lint rule or add suppressions.
8. Continue to use Kotlin's `jvmToolchain(25)` and keep Java interop localized to Ludii/LSP4J boundaries.

**Acceptance tests**

- All Kotlin production code remains idiomatic and the documented coroutine lifecycle is tested.
- `ktlintCheck`, `detekt`, and `test` pass without suppressions or weakened rules.
- Runtime executor threads are bounded by configured slots; no nested/unbounded Volvelle thread pool is introduced.
- Gradle wrapper, Kotlin plugin, Detekt, ktlint, and JDK versions are recorded as one tested toolchain set.

### Phase 6 — Prepare and certify Connect Four with UCT before allowing concurrent slots

**Implementation status: prepared; acceptance suite and multi-slot certification remain gated.** No Connect Four performance campaign runs in this phase, and the prepared workloads remain `exclusive` at one Trial slot.

**Fixture and agent evidence**

- Added `ludii-service/modules/test-fixtures/src/main/resources/games/Connect Four.lud` from the exact member `lud/board/space/line/Connect Four.lud` in the Ludii 1.3.14 distribution. The committed file is byte-identical; SHA-256 is `669e3f30ad650e5e60b8d7008f73c5f4f9200f77f176de9ab67d281104af2d72`. The fixture declares version 1.3.14. Source provenance and the Ludii download/license links are recorded beside the fixture.
- The default `Modelisation` item is `1D`; the prepared workload explicitly selects `Modelisation/2D` to use the 6×7 board.
- The existing agent-listing and inspection service methods were exercised against that source and option. Ludii's compatible registry reports `UCT`, `UCT (Uncapped)`, and `Random`. Both UCT names instantiate `search.mcts.MCTS`; the prepared profiles use the exact registered name `UCT`.
- The inspected defaults for UCT and Random are 1.0 second, unlimited iterations (`-1`), unlimited depth (`-1`), and zero leniency. Both agent paths are `NOT_GUARANTEED` for deterministic replay because their random sources are not controlled by the Context RNG.

**Prepared v1 workload profiles**

The v1 `workloadRegistry` now records `connect-four-uct-vs-random` and `connect-four-uct-self-play`. Each has the pinned source hash, explicit `Modelisation/2D` selection, max 21 turns per player, exact player assignments, inspected defaults, explicit UCT limits, MCTS strategy details, and randomness caveats. Both are `status: prepared` with `concurrencyPolicy: exclusive`; they are not in the executable workload list and the campaign command continues to reject every registry entry that is not `verified`.

The UCT assignments use 128 iterations with a 30-second safety deadline. This combination is based on inspected Ludii 1.3.14 MCTS source: its loop continues only while both the iteration count is below the cap and the deadline has not elapsed, so whichever limit is reached first stops search. Depth remains unset because MCTS does not use the AI API's `maxDepth` argument to bound its search loop. The inspected MCTS constructor default is one internal thread; no RPC configuration field exposes `numThreads`, so the registry records the default rather than inventing a parameter. The profile records UCB1 with exploration constant √2, `RandomPlayout(200)`, `MonteCarloBackprop`, `RobustChild`, and tree reuse.

**One-slot acceptance and isolation**

- Added existing-service-method tests for exact game-filtered agent discovery and agent inspection.
- Added production `ExecutorOfLudiiTrial` one-slot tests for UCT versus Random and UCT self-play.
- The self-play test records distinct UCT AI instances and root search trees, verifies distinct Game/Context/Trial objects between two sequential Trials, checks the applied Context seed, and confirms each MCTS executor terminates after `closeAI()`.
- Added a guard test proving Connect Four/UCT is not on the current same-JVM concurrent-workload allowlist.
- Added a campaign-matrix policy: `exclusive` profiles expand only at slot count 1 even when the global slot ladder includes 1, 2, 4, and 8. The exclusive policy rejects a configured ladder that omits slot 1.
- A direct Ludii 1.3.14 JAR API probe completed UCT-versus-Random and UCT self-play with these limits and found no live MCTS pool threads after close. This is preliminary Ludii API evidence, not a substitute for the Kotlin production-path acceptance suite.

The full Kotlin acceptance suite must pass on the project's JDK 25 toolchain before either Connect Four profile can be marked `verified`. Multi-slot overlap, sibling failure/cancellation isolation, and resource tests have **not** been certified. Therefore both profiles remain exclusive at one active Trial in the same JVM; no shard or separate-process fallback is permitted.

No Connect Four performance benchmark is run during this phase. All live benchmark campaigns remain deferred to Phase 7.

### Phase 7 — Final unprofiled benchmarks on one JVM, then profiling and fault campaigns

This is the **first phase in which the next performance benchmarks may run**. Do not launch fixed-work, saturation, JFR, or NMT campaigns before Phases 1–6 have passed.

**Benchmark environment target**

- Fedora 45, cgroup v2.
- `MemoryHigh=14G`, `MemoryMax=16G` for the benchmark scope.
- Eight virtual CPUs visible to the benchmark process. Verify the process CPU affinity (`Cpus_allowed_list` / `taskset -pc $$`) and `nproc`; use `CPUQuota=800%` as an eight-CPU-equivalent upper bound. CPUQuota limits CPU bandwidth; it does not by itself guarantee that eight distinct logical CPUs are available or pinned. If exact affinity is required, configure and verify an eight-CPU cpuset/taskset separately.
- Record `cpu.max`, `cpu.stat`, `memory.current`, `memory.peak`, `memory.events`, effective CPU set, kernel, systemd, JDK, Ludii hash, JVM args, and the cgroup path in every run.
- Keep a reserve for the Tauri/Rust process, JVM native memory, thread stacks, JIT/code cache, direct buffers, and filesystem cache. Do not set `-Xmx` equal to the 16 GiB cgroup limit. Start with a documented candidate heap (for example 8 GiB) only after profiling the Connect Four UCT working set; tune it from evidence, not by assuming all cgroup memory belongs to the Java heap.
- Compile/build distributions before the measured window. Build processes must not be included in the runtime worker RSS peak. Keep the improved process-role attribution and incomplete-sample rejection.
- Use explicit RSS and CPU-throttling abort thresholds below the hard cgroup ceiling. Abort well before `memory.max`; never rely on the OOM killer as the campaign stop mechanism.

**Only one topology; vary slots**

There is no process topology comparison. Compare one JVM at slot capacities **1, 2, 4, and 8**. Keep the same per-repetition random Trial seed plan across slot counts within a fixed-work campaign. Each new campaign gets fresh CSPRNG-generated per-Trial seeds. Run an initial fixed-work comparison, followed by saturation with the same slot ladder. Start with the existing Tic-Tac-Toe Random control and the reviewed Connect Four UCT workload(s); add further games only after fixture review.

Use at least five repetitions for initial screening. Increase repetitions when the performance difference is close to the observed run-to-run variability. Keep profiled and unprofiled runs in separate artifact sets.

**Then, and only then:** run JFR/NMT profiling to attribute allocation, GC, thread, native-memory, and search-tree costs; run cancellation/runtime-crash/restart/shutdown fault campaigns; and run packaged desktop acceptance. Publish the final performance and runtime-certification report. The Phase 0 single-JVM topology decision remains frozen; this phase qualifies supported slot capacities and workload policies, not alternate process topologies. Profiling is diagnostic and must not be mixed with unprofiled performance observations.

## 4. Kotlin feature and toolchain assessment

The current source is already modern Kotlin in the important ways: immutable values, null safety, sealed/domain models, collection builders, coroutine structured concurrency, bounded admission, and localized Java interop. The desired refactor is a clearer ownership model, not a syntactic rewrite.

Kotlin 2.5.0 was released on 2026-12-02 and is current in this snapshot. Its new stable features include name-based destructuring in `only-syntax` mode, an unused-return-value checker, and improved compile-time constants. The implementation review considered these selectively but did not enable a compiler checker or adopt new syntax without evidence that it improves this code; the repository already uses explicit ownership, `val`, immutable DTOs, and focused destructuring. Kotlin 2.5.0 fully supports Gradle 8.14 through 9.8.1. The wrapper is intentionally set to 9.9.4 only to match Detekt alpha.8's tested toolchain, with the KGP compatibility caveat above ([Kotlin 2.5.0 release notes](https://kotlinlang.org/docs/whatsnew25.html), [Gradle compatibility table](https://kotlinlang.org/docs/gradle-configure-project.html)).

The wrapper is pinned to Gradle 9.9.4 to match Detekt 2.0.0-alpha.8's published test matrix with Kotlin 2.5.0 and JDK 25. The Kotlin Gradle Plugin 2.5.0 is fully supported through Gradle 9.8.1; Kotlin's documentation says newer Gradle versions may still work but can expose deprecations or unsupported features. This is the selected trade-off because Detekt alpha.8 is a pre-release and its tested wrapper is the closest direct evidence; the complete `ktlintCheck`, `detekt`, and `test` tasks must be run on JDK 25 before the set is considered validated. Do not weaken lint rules or add suppressions. See [Kotlin Gradle compatibility](https://kotlinlang.org/docs/gradle-configure-project.html), [Detekt 2.0.0 compatibility](https://detekt.dev/docs/introduction/compatibility/), and [Detekt 2.0 migration notes](https://detekt.dev/changelog-2.0.0/).

`kotlinx.coroutines` is currently 1.11.0. Its release notes identify Kotlin 2.2.20 as the version used to build that release; the repository's Kotlin 2.5.0 combination should continue to be validated by the actual compile/test suite rather than changed blindly. Keep `CompletableFuture` only where LSP4J requires it and retain structured concurrency in the runtime ([coroutines releases](https://github.com/Kotlin/kotlinx.coroutines/releases)).

Avoid experimental language/library features, compiler flags, or version annotations solely for novelty. In particular, do not introduce `@IntroducedAt`, version-specific overloads, or any other versioned public contract. Keep the application's external schemas and APIs at v1.

## 5. Simplification inventory

The following concepts are candidates for deletion once their callers and tests have been migrated:

| Remove | Replace with |
| --- | --- |
| `PoolOfLudiiSimulationWorkers` and worker map | One `RuntimeOfLudii` supervisor |
| Process permits and per-process slot semaphores | One runtime lifecycle plus one bounded Trial-slot allocator |
| `ModeOfLudiiTrialSlot::{Shared, Isolated}` | Workload policy: bounded-concurrent or exclusive-in-one-runtime |
| `ConfigurationOfLudiiExecutionTopology` with `slots_per_process` | One effective Trial-slot capacity |
| `CapacityOfLudiiExecutionTopology.process_capacity` | No process-capacity field |
| `VOLVELLE_EXPERIMENTAL_TRIAL_SLOTS` | Persisted Trial-slot preference and resource clamp |
| Separate sidecar and simulation-worker Gradle modules/distributions | One `:runtime` module/distribution |
| Sidecar process reservation in `jvm_memory.rs` | One runtime-process reservation |
| Per-shard RPC peers, event files, GC logs, resource aggregation | One runtime identity, one RPC peer, per-slot events |
| `processCapacity`, `slotsPerProcess`, and `sharded-jvm` benchmark dimensions | Slot counts 1, 2, 4, 8 within one runtime |
| Isolated JVM fallback for uncertified workloads | Exclusive one-slot execution in the same JVM |

Do not remove useful identifiers solely because the runtime is single-process. `slot_index` remains meaningful. A runtime generation/instance ID remains useful to correlate failures after process restart. Per-Trial immutable seeds, event ordering, resource attribution, and persistence-before-release remain mandatory.

## 6. Risks and explicit trade-offs

| Risk | Mitigation / acceptance condition |
| --- | --- |
| One JVM crash affects inspection and all in-flight Trials | Fail every in-flight attempt for that runtime generation, persist outcomes, retire the process, and allow a new generation for later work. No automatic Trial retry. Test crash at 1/2/4/8 slots. |
| Inspection/compile touches Ludii loader/global state while Trials run | Exclusive runtime lease with starvation prevention; tests prove drain and resume. |
| A Ludii agent is not thread-safe or uses hidden global randomness | Per-workload concurrency certification; unverified workloads remain exclusive in the same JVM. Never modify Ludii internals. |
| UCT/MCTS creates nested executor threads | Begin with one MCTS thread per Trial; measure thread count and executor lifecycle; outer Trial slots are the only initial parallelism dimension. |
| One shared loader/cache becomes a contention point | Measure load/compile critical sections and cache hit/miss costs after correctness; optimize only safe immutable/cache data. |
| 8 slots exceed heap/native memory or increase tail latency | Resource-based slot clamp and 16 GiB cgroup boundary; compare throughput, P95/P99, GC, RSS, cgroup memory and OOM counters. |
| Breaking development DB/artifact compatibility | Explicitly reset old development DBs and discard old in-progress campaigns; keep schema/API/artifact labels v1 and do not add compatibility readers. |

## 7. Completion checklist before any new benchmark

- [ ] One unified Kotlin runtime process handles all Ludii RPC methods.
- [ ] One Rust supervisor, one child process, one peer, one runtime memory reservation.
- [ ] No shard/process-capacity/isolated-process fallback remains in production code, settings, campaign config, tests, or current documentation.
- [ ] Inspection/compile is exclusive with active Trial execution and cannot starve.
- [ ] Concurrent Trial admission is bounded before coroutine launch; every Trial has independent mutable Ludii state.
- [ ] Runtime crash, cancellation, pause, persistence, restart, and shutdown paths pass with multiple in-flight slots.
- [ ] All current API, DB, event, and campaign contracts remain v1; old dev DBs/artifacts may be discarded.
- [ ] Trial seeds remain fresh per Trial, persisted, unique within a Simulation, immutable, and exactly applied to the Ludii Context RNG.
- [ ] `cargo fmt`, `cargo check`, `cargo clippy --all-targets --all-features -- -D warnings`, `cargo test --all-features`, frontend checks/tests/build, and Gradle `ktlintCheck`, `detekt`, and `test` pass.
- [ ] Connect Four fixture provenance/hash and exact UCT configuration are reviewed; one-slot correctness and multi-slot isolation tests pass.
- [ ] Runtime distribution packaging and a packaged application lifecycle test prove only one Ludii JVM is launched.
- [ ] Only after all items above pass may the final Phase 7 benchmark campaign begin.

## 8. Source references

- Repository architecture and ownership: `docs/architecture.md`.
- Development workflow, build topology, and transitional implementation notes: `docs/development.md`.
- Test, workload-certification, and performance policy: `docs/testing-and-performance.md`.
- Kotlin conventions and interop boundaries: `docs/kotlin-style-guide.md`.
- [Ludii Connect Four game entry](https://ludii.games/details.php?keyword=Connect+Four).
- [Ludii downloads and 1.3.14 archive](https://ludii.games/download.php).
- [Kotlin 2.5.0 release notes](https://kotlinlang.org/docs/whatsnew25.html).
- [Kotlin Gradle Plugin compatibility](https://kotlinlang.org/docs/gradle-configure-project.html).
- [Detekt compatibility](https://detekt.dev/docs/introduction/compatibility/).
- [kotlinx.coroutines releases](https://github.com/Kotlin/kotlinx.coroutines/releases).
