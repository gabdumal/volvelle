# Architecture and Simulation execution plan

This is the authoritative description of Volvelle's architecture and the agreed Simulation execution redesign. It distinguishes the implementation in the current repository snapshot from the target architecture. All paths are relative to the repository root.

The target design in this document supersedes earlier Simulation execution plans. In particular, the target is **one active simulation at a time, with multiple of its trials dispatched concurrently to a reusable JVM worker pool**. It is not a scheduler that runs several simulations concurrently.

## 1. Application architecture and ownership

```mermaid
flowchart LR
    UI[React and TypeScript] -->|Tauri commands| APP[Rust application]
    APP <--> DB[(SQLite)]
    APP <-->|Content-Length JSON-RPC, lazy startup| SIDE[Shared Kotlin sidecar]
    APP <-->|JSON-RPC, one connection per worker| POOL[Reusable JVM worker pool]
    SIDE --> LUDII[Ludii 1.3.14]
    POOL --> LUDII
```

| Layer | Owns | Code |
| --- | --- | --- |
| React/TypeScript | Routes, forms, rendering, UI state, query cache | `client/src/` |
| Rust/Tauri | Validation, domain rules, commands, persistence, queue, scheduling, lifecycle, process supervision | `client/src-tauri/src/` |
| SQLite | Durable projects, prototypes, catalogues, variants, simulations, trials, and execution lease | `client/src-tauri/migrations/` |
| Kotlin sidecar | Source inspection, compilation, production agent discovery | `ludii-service/modules/sidecar/` (`com.gabdumal.volvelle.sidecar.MainKt`) |
| Kotlin simulation worker | Executes one trial per request in one isolated JVM process | `ludii-service/modules/simulation-worker/` (`com.gabdumal.volvelle.simulation.worker.MainKt`) |
| Ludii | Game rules, initial state, player/turn progression, registered agents, and trial mechanics | External `Ludii-1.3.14.jar`; do not modify the JAR |

Rust is authoritative for Volvelle state and workflow. Kotlin adapts Ludii; it does not create Volvelle domain entities, schedule simulations, persist application data, or aggregate results. The Ludii JAR is an external dependency and must not be modified. Any integration behavior must be implemented around its public APIs in Volvelle's Rust/Kotlin code.

## 2. Domain model

```text
Project
└── Prototype
    └── Variant catalogue
        ├── Variants
        │   └── Simulations
        │       └── Trials
        └── Candidate diagnostics
```

- A **project** owns prototypes. Project names are unique across the database.
- A **prototype** belongs to one project and stores a designer-facing name, notes, normalized `.lud` filename, and exact immutable source text. Prototype names are unique within a project.
- A **variant** is a unique compiled configuration in effect for one prototype. It stores effective options, a versioned fingerprint, provenance, Ludii metadata, editable name/notes, and activation state. Variant names are optional and unique within a prototype.
- A **simulation** is an independent experimental run. It snapshots the variant's source, effective options, metadata, player-to-agent assignments, trial count, applicable limits, and an internally generated master seed. Identical simulation configurations are allowed and represent distinct runs.
- A **trial** is the independently executable unit. Trials have stable identities/numbers and can complete in any order. A trial is executed by exactly one worker at a time.

Rust validates names and notes by extended grapheme clusters. Project/prototype names are required and limited to 40 graphemes; variant names are optional with the same limit; notes allow 4,000 graphemes. Prototype source filenames are limited to 200 graphemes before normalization and 200 UTF-8 bytes afterward. Source text must be nonblank and is otherwise preserved exactly.

### Variant catalogue

The catalogue generator inspects a game once, creates Cartesian candidates and complete ruleset configurations, deduplicates requested settings, compiles each unique request, then deduplicates successful results by effective options. A variant can have multiple origins. Primary-origin order is default game, ruleset declaration/configuration order, then Cartesian-combination order. Default-game and ruleset origins contribute to initial activation; Cartesian origin alone does not.

A variant configuration fingerprint is a versioned SHA-256 digest of sorted, length-prefixed effective option strings. It identifies effective configuration, not a simulation run. A simulation may retain a configuration fingerprint for diagnostics or grouping, but it must not be protected by a uniqueness constraint that prevents repeated experiments.

### Validation and persistence

Rust owns validation and uniqueness. Names are normalized to Unicode NFD, full case-folded, and normalized again for canonical uniqueness keys. SQLite foreign keys and indexes enforce ownership and uniqueness. Triggers protect immutable source, compiled variant data, provenance, and simulation configuration. Designer annotations and activation are stored separately from compiled variant identity.

The active-development schema is defined by `001_projects_and_prototypes.sql`, `002_variants.sql`, and `003_simulations.sql`. The Simulation queue/parallel-trial redesign must be reflected by editing `003_simulations.sql` directly; do not introduce a new migration for this work. These migrations define the pre-release local schema, not a supported upgrade path for released databases. Developers reset local databases when required by the [development guide](development.md). After the first public release, applied migrations become append-only.

## 3. Current implementation baseline

The current repository implements Milestones 1 through 6 of the redesign:

- Simulation configuration, internal master-seed generation, fixed player-to-agent assignments, and repeated identical configurations are represented in the domain and database.
- `003_simulations.sql` defines the persistent FIFO queue, singleton execution lease, multiple running trials per simulation, and worker ownership constraints.
- One application-wide Rust scheduler automatically activates the queue head after creation, completion, failure, stop, cancellation, or resume.
- Only one simulation owns the execution lease at a time. Pausing drains the current run, releases the lease, and resume appends the simulation to the queue tail.
- Startup recovery resolves interrupted active simulations before the scheduler begins processing the remaining queue.
- Rust now owns a lazy, bounded, reusable JVM worker pool. Its default capacity is two, configurable from one to eight with `VOLVELLE_SIMULATION_WORKER_COUNT`. Workers are health-checked before reuse, retired after transport failures, replaced when unhealthy, and terminated on application shutdown.
- The active simulation uses a parallel trial dispatcher. It atomically claims the next pending trial, leases a worker, registers the worker for lifecycle control, and dispatches the one-trial request without holding a database transaction open.
- The dispatcher fills available worker slots up to pool capacity, persists each response independently, and immediately reuses a freed worker for another pending trial. Trial completion order does not affect trial numbering or seed derivation.
- The coordinator tracks every worker leased by the active simulation. Cancellation terminates only those workers; idle pool workers remain reusable. Pause and stop stop new dispatch and drain active trials before releasing the execution lease.
- Fail-fast execution stops dispatch after a trial failure, drains the remaining in-flight trials, preserves their successful results, skips pending trials, and then fails the simulation.
- Trial finalization is serialized with lifecycle transitions in SQLite. If cancellation commits before a worker response is persisted, the still-running trial is recorded as cancelled and its late result is discarded.
- Startup recovery never silently retries interrupted trials: interrupted active trials are marked failed for unexpected run/pause interruption, cancelled for a persisted cancellation request, or failed while the parent is finalized as stopped for an interrupted stop request. Pending trials are skipped for terminal simulations.
- Application shutdown persists cancellation intent, terminates worker processes, closes the pool, and joins the scheduler task for up to 15 seconds before aborting as a last resort.
- The Simulation frontend provides a variant-driven creation form, explicit player-to-agent assignment controls, and optional per-agent execution limits. The GUI does not expose the internal master seed or a reproducibility setting.
- A dedicated `/simulations` page shows the active simulation, persistent FIFO waiting queue, queue positions, and live worker-pool occupancy/capacity. The queue and queue-status APIs poll while the page is open.
- Simulation details display lifecycle state, pause/resume/stop/cancel controls, trial progress by state, immutable player assignments, runtime versions, aggregate player statistics, and individual trial history.
- React Query owns the Simulation API cache and invalidates queue, status, detail, summary, and trial data after creation or lifecycle changes. The variant details page links to its simulations, and the application sidebar exposes the global Simulation page.

Concurrency is verified by a deterministic Rust test that holds two distinct fake worker requests in flight at once, observes two `running` trial rows, releases them out of order, and verifies that the freed worker receives the next pending trial. The Kotlin worker-process integration suite also contains a test that submits trial requests concurrently to two separate real JVM worker processes. These are different levels of verification: the Rust test verifies dispatcher overlap and pool reuse; the Kotlin test verifies the real process/JSON-RPC execution boundary across separate JVMs. Full project test execution remains a release verification task in the required development toolchain.

## 4. Target Simulation execution architecture

### 4.1 Two scheduling levels

The target has two distinct scheduling levels:

1. **Simulation queue:** a persistent FIFO queue. Exactly one simulation may own the global execution lease at a time. Simulations do not execute trials simultaneously with other simulations.
2. **Trial dispatcher:** while a simulation owns the lease, the dispatcher sends its pending trials to available workers. Multiple trials from that simulation may be in flight concurrently.

```mermaid
flowchart TD
    CREATE[Create simulation] --> QUEUE[Persistent FIFO queue]
    QUEUE --> SCHED[Global simulation scheduler]
    SCHED --> LEASE[Acquire exclusive execution lease]
    LEASE --> ACTIVE[One active simulation]
    ACTIVE --> DISPATCH[Parallel trial dispatcher]
    DISPATCH --> POOL[Reusable bounded JVM worker pool]
    POOL --> W1[Worker 1: one trial]
    POOL --> W2[Worker 2: one trial]
    POOL --> WN[Worker N: one trial]
    W1 --> RESULTS[Persist results and replenish free slots]
    W2 --> RESULTS
    WN --> RESULTS
    RESULTS --> DONE{Simulation resolved?}
    DONE -->|No| DISPATCH
    DONE -->|Yes| RELEASE[Release execution lease]
    RELEASE --> QUEUE
```

A newly created simulation is queued automatically. The scheduler activates the oldest eligible queued simulation when the execution lease is available. No manual Start action is required for normal queued execution.

### 4.2 Concurrency and parallelism terminology

Use these terms precisely in code, documentation, logs, and tests:

- **Concurrent trials** are multiple trial executions that are in flight at the same time and whose lifetimes overlap.
- **Parallel trials** are trials that are physically executing simultaneously on separate worker processes/available CPU resources.
- **Worker capacity** is the maximum number of trial executions the pool can run at once. Each worker handles at most one trial at a time.
- **Simulation queue** serializes simulations. Trials from different simulations must not overlap because only one simulation may own the lease.

A concurrency test proves overlap and correct coordination; it does not by itself prove simultaneous CPU execution. Real multi-process integration tests and benchmarks must be used to assess parallel execution and throughput. Actual speedup depends on Ludii workload, CPU availability, and memory pressure.

### 4.3 Reusable JVM worker pool

Rust owns one application-wide, bounded worker pool. Workers are started lazily when the scheduler has an active simulation and pending trials. Healthy workers are reused for subsequent trials and may also be reused by later simulations.

Initial operating defaults:

| Setting | Initial value |
| --- | ---: |
| Worker count | 2 |
| Minimum configurable count | 1 |
| Maximum configurable count | 8 |
| Trials per worker at a time | 1 |
| Startup | Lazy |
| Worker lifetime | Reusable until unhealthy, retired, or application shutdown |

The worker count is a resource limit, not a promise of linear speedup. Benchmark CPU use, peak resident memory, startup overhead, and trials per second before changing defaults. The setting is an application-level configuration; it is not a per-simulation field.

Each worker is a dedicated JVM process with its own JSON-RPC connection. It executes one trial request at a time. Reuse the process, not mutable Ludii game state: every request must create fresh `Game`, `Context`, `Trial`, agent instances, and metrics state. Do not share live Ludii `Game`, `Context`, `Model`, or AI instances between trials.

Keep the Kotlin worker's single-thread execution boundary initially. Parallelism comes from multiple isolated JVM processes, not concurrent execution inside one Ludii process. The Rust pool supervises process health, request timeouts, worker retirement, replacement, and orderly shutdown. A worker crash must not corrupt another worker's trial.

### 4.4 JSON-RPC transport

Both Kotlin processes use LSP4J JSON-RPC with Content-Length framing. Retain JSON-RPC; it does not prevent parallel execution. Each worker has an independent process and peer, and Rust assigns no more than one in-flight trial to a given worker. JSON-RPC request IDs correlate replies. There is no requirement to replace the transport with gRPC, WebSockets, or HTTP for this design.

The shared production sidecar exposes `ping`, `game.inspect`, `game.compile`, and `ludii.agentsForGame`. Rust starts it lazily on the first request that needs inspection, compilation, or agent discovery. Application startup alone does not start a JVM. Phase 0 capability probes remain isolated in the `:diagnostics` Gradle module and are not exposed as production RPC methods.

The simulation worker exposes `ping` and `simulation.executeTrial`. Rust sends exact `.lud` source text, effective options, expected runtime versions, trial identity/number, derived seeds, turn cap, and player-to-agent assignments. Kotlin loads the game, resolves compatible registered agents, uses Ludii's execution APIs, and returns one structured trial result. Kotlin does not own the simulation queue, lifecycle, or persistence.

### 4.5 Simulation queue and execution lease

The queue is persistent and FIFO across the application. Queue order must survive application restart.

- Newly created simulations enter at the tail of the queue.
- The oldest eligible queued simulation acquires the execution lease and becomes active.
- Only the lease owner may dispatch trials.
- On completion, failure, stop, or cancellation, the lease is released after all relevant workers/trials are resolved; the next queued simulation can start.
- Pausing drains the currently running trials, releases the execution lease, and allows the next queued simulation to run.
- Resuming a paused simulation places it at the tail of the queue; it does not jump ahead of simulations already waiting.

Enforce the one-active-simulation invariant in SQLite as well as in the Rust scheduler. The database must prevent two simulations from simultaneously owning the lease, including during transitional states such as `pausing`, `stopping`, and `cancelling`. A paused or terminal simulation does not own the lease. Lease acquisition/release and associated lifecycle transitions must be transactional. Use short write transactions (including `BEGIN IMMEDIATE` where appropriate); never hold a database write transaction while a trial executes.

Persist a monotonically ordered queue position/sequence or an equivalent stable ordering key. The exact representation is an implementation detail, but enqueue, dequeue, pause, resume, crash recovery, and competing scheduler operations must preserve FIFO semantics.

### 4.6 Trial dispatch and persistence

The dispatcher fills every available worker slot with a pending trial from the active simulation. Whenever a worker finishes, persist that trial's result and immediately dispatch another pending trial if the simulation still accepts work.

Trial claiming must be atomic:

1. Verify that the simulation still owns the execution lease and is in a state that accepts dispatch.
2. Select one pending trial in stable trial-number order.
3. Mark it running and associate it with the assigned worker.
4. Commit the claim before sending the RPC request.
5. Execute the trial outside the database transaction.
6. Persist the result or failure, release worker ownership, update progress, and replenish capacity.

Multiple trials in one simulation may be `running` simultaneously. A trial must never be claimed by two workers. Result aggregation must be based on stable trial identity/number, not execution or completion order. Simulation completion is allowed only when all requested trials have resolved successfully as `completed` or `truncated`.

### 4.7 Lifecycle semantics with multiple active trials

| Operation | Required behavior |
| --- | --- |
| Create | Persist immutable configuration and trials; enqueue automatically. |
| Pause | Stop dispatching new trials; let active trials finish; transition to `paused`; release the lease and allow the next simulation to run. |
| Resume | Re-enqueue at the tail; execution resumes when it acquires the lease. |
| Stop | Stop dispatching; let active trials finish; mark remaining pending trials `skipped`; transition to `stopped`; release the lease. |
| Cancel | Stop dispatching; terminate the worker processes executing this simulation's active trials; mark those trials `cancelled` and pending trials `skipped`; transition to `cancelled`; release the lease. Retire and replace terminated workers. |
| Complete | Transition to `completed` only when every requested trial is `completed` or `truncated` and no trial is unresolved. |
| Fail | Stop dispatching after a trial failure; allow other already-running trials to resolve; preserve their results; mark pending trials `skipped`; transition to `failed`; release the lease. |

The initial failure policy is fail-fast for dispatch, not destructive cancellation of already-running trials: one failed trial stops new dispatch, while other active trials are allowed to finish. A failed JVM process is retired and replaced; the pool and the active simulation are not automatically failed if the affected trial can be recorded as failed and the remaining active trials can be resolved.

Every trial must reach one terminal state. A force-terminated trial may have no partial trace. Do not automatically retry an interrupted trial in the initial implementation: with uncontrolled Ludii agent randomness, a retry may produce a different result. Any future retry policy must explicitly record attempts and distinguish a retry from a completed original execution.

### 4.8 Simulation and trial states

Simulation states:

`queued`, `running`, `pausing`, `paused`, `stopping`, `cancelling`, `completed`, `stopped`, `cancelled`, `failed`.

Trial states:

`pending`, `running`, `completed`, `truncated`, `cancelled`, `failed`, `skipped`.

A truncated trial has no winner or ranking and is excluded from outcome statistics. Progress must distinguish completed, truncated, running, pending, failed, cancelled, and skipped trials; completion order is not trial-number order.

## 5. Seeds, randomness, and repeated configurations

### 5.1 Master seed generation

The GUI does not expose a seed field, seed toggle, or reproducibility option. Every intentionally created simulation receives a new master seed generated by Rust using an operating-system cryptographically secure random source. Persist the master seed as part of the immutable simulation record. It is an internal implementation/audit value, not a user configuration field.

A repeated creation with identical visible settings creates a new simulation ID and a new master seed. Do not deduplicate simulations by configuration fingerprint, seed, or any combination of those fields. A configuration fingerprint may remain as non-unique diagnostic/grouping metadata.

Request idempotency is a separate concern: retries of the same create request due to a timeout should not accidentally create duplicate records when the client can prove it is retrying the same request. Idempotency must not prevent two intentional create actions with identical settings.

### 5.2 Trial seed derivation

Derive trial child seeds deterministically from the simulation master seed, trial number, derivation version, and a domain-separated purpose. Where an agent-specific random source can be controlled by Volvelle's integration, include the player/agent slot in its derivation. Never include worker identity, dispatch order, completion order, process ID, or wall-clock time.

The same simulation record therefore derives the same trial inputs regardless of pool size or scheduling order. Persist enough derivation metadata to interpret existing trial seeds if the derivation algorithm changes.

### 5.3 Reproducibility claims and Ludii limitations

A generated master seed is not a guarantee of identical results. In Ludii 1.3.14, Volvelle can seed the game Context RNG before game initialization and can supply a seeded `Random` to the uniform-random playout fallback. Some built-in agents and search/playout strategies use random sources such as `ThreadLocalRandom` that are not controlled through the public APIs currently used by Volvelle.

Do not modify the Ludii JAR or claim guaranteed reproducibility for agents whose full random path is not controlled. Do not exclude otherwise compatible agents from the GUI solely because their random behavior is uncontrolled. Retain seedability/reproducibility observations as internal diagnostic metadata if useful, but do not make them a user-facing eligibility gate or creation option. Describe results as seeded/best-effort, not guaranteed replay.

## 6. Player-to-agent assignments and Ludii game rules

The simulation configuration explicitly assigns one selected agent to each Ludii player position (Player 1, Player 2, and so on, as defined by the selected game). The same registered algorithm may be assigned to multiple players. Instantiate independent agent instances for each assigned player and each trial; never share a mutable AI instance across players or trials.

Keep the configured player-to-agent assignment fixed across all trials. Do not implement automatic player-assignment rotation as a side effect of trial number or scheduling. Starting-player rotation is not a Volvelle responsibility: Ludii's game initialization determines the initial mover and turn order. Do not modify `context.state().mover()` or `context.state().next()` to impose a Volvelle starting-player policy.

A game may itself change player-to-agent mappings during play (for example, through a swap action). Preserve Ludii's behavior and record mappings at initialization and completion; player identity and agent identity must not be conflated when attributing results. If richer mapping history is later required, add a per-move mapping timeline as a separate enhancement.

Agent discovery must use Ludii's game-filtered registry, `AIRegistry.generateValidAgentNames(game)`, and instantiate selected names through `AIRegistry.fromRegistry(name)`. Do not use classpath scanning as the user-facing catalogue. Expose every compatible registered agent; seedability is not an exclusion filter.

## 7. Database redesign in migration 003

This is a pre-release active-development schema. Implement the target database design by editing `client/src-tauri/migrations/003_simulations.sql` directly. Do not create a new migration for the queue/worker-pool redesign. Update Rust persistence code, migration tests, and this document together. Developers reset the local database when the changed schema is incompatible; after public release, use forward-only migrations.

The migration redesign must support these invariants:

- **One active simulation:** enforce a single global execution lease in SQLite. Lease ownership must cover `running`, `pausing`, `stopping`, and `cancelling` until active work is resolved. `paused`, queued, and terminal simulations own no lease.
- **Persistent FIFO queue:** store a stable queue sequence/order that supports creation, activation, pause/requeue, resume, recovery, and fair FIFO progression.
- **Parallel trials:** remove the partial unique index that currently permits only one `running` trial per simulation. Retain uniqueness of `(id_of_simulation, number_of_trial)`.
- **Worker ownership:** persist enough execution metadata to identify which worker owns each running trial and to recover or cancel it safely. A worker may own at most one running trial.
- **No configuration deduplication:** remove the guaranteed-configuration-and-seed unique index and its duplicate-prevention trigger. Identical settings always permit distinct intentional simulations. Remove obsolete guaranteed/best-effort creation policy fields if no longer needed; a non-unique configuration fingerprint may remain for diagnostics.
- **Immutable snapshots:** preserve immutability of the source/configuration/player assignments/master seed/trial count once created. Lifecycle, queue, lease, and trial execution fields remain mutable under domain rules.
- **Safe completion:** prevent simulation completion/finalization while its trials are unresolved, and prevent trials from running unless their simulation owns the global execution lease.

Use atomic short transactions for lease acquisition/release and trial claiming. Database constraints/triggers should reinforce Rust invariants rather than duplicate complex scheduler logic or hold locks for the duration of a trial.

## 8. Kotlin and Ludii behavior

Both Kotlin processes use LSP4J JSON-RPC with Content-Length framing. The production sidecar exposes `ping`, `game.inspect`, `game.compile`, and `ludii.agentsForGame`; the worker exposes `ping` and `simulation.executeTrial`. Keep the processes independently packaged and launched. A worker pool consists of multiple instances of the same worker executable, each with its own process and JSON-RPC peer.

The simulation JSON contract is strict and shared by Rust and Kotlin. Current result fields include `numberOfPlayer`, `slotOfAgent`, `numberOfWinningPlayer`, `totalThinkingTimeInMilliseconds`, `mappingsOfPlayersToAgentsAtInitialization`, `mappingsOfPlayersToAgentsAtCompletion`, and `turnsOfPlayers`. Variant provenance uses `indexOfDeclaration`, `indexOfConfiguration`, and `indexOfCombination`; game metadata uses `countOfPlayers` and `countOfBoardSites`. When contract fields change, update producers, consumers, generated bindings, and tests together. Do not add legacy aliases.

### Ludii behavior verified against 1.3.14

The following findings come from runtime probes and inspection of the matching Ludii source archive. They describe the tested fixtures, not guarantees for every game or agent.

| Game | Tested behavior | Finding |
| --- | --- | --- |
| Tic-Tac-Toe | Alternating, deterministic | Same-seed controlled-agent and uniform-fallback traces replayed. |
| Gavalata | Stochastic, four players | Same-seed traces replayed; the tested different seed changed the trace. |
| Minesweeper | Randomized setup | Context seeding reproduced the initial state hash. |
| Rock-Paper-Scissors | Simultaneous decisions | Both active players received decisions in one step. |
| Broken Line | Player swap | Mapping changed from `1→1, 2→2` to `1→2, 2→1`. |

Different seeds can legitimately produce the same outcome. A differing trace in one experiment is evidence, not a guarantee.

Classpath scanning found 29 classes assignable to `other.AI`, but this is not the user-facing catalogue. Ludii's game-filtered registry is `AIRegistry.generateValidAgentNames(game)`; instantiate returned names with `AIRegistry.fromRegistry(name)`. Observed registry sizes were 26 for Tic-Tac-Toe, 20 for Gavalata, 17 for Minesweeper, 3 for Rock-Paper-Scissors, and 26 for Broken Line. Multiple registry entries can resolve to one implementation class with different configurations.

`State.playerToAgent(playerId)` maps a player position to the agent slot currently controlling it. A swap action changes that mapping. Ludii rankings are indexed by player ID (index zero is unused); rank `1.0` is best and shared ranks can be fractional. Map player outcomes to agent identities using recorded mappings.

`Move.toString()` is human-readable, not a structured trial format. `Move.toTrialFormat(null)` round-tripped through `Move(String)` for the five tested fixtures. Validate serialized moves with the exact Ludii version used to write and read them.

`AI.selectAction(Game, Context, maxSeconds, maxIterations, maxDepth)` exposes per-agent time and shared iteration/depth limits. `Model.startNewStep(...)` forwards configured limits. `Game.playout(...)` uses one shared thinking-time value and passes `-1` for iteration/depth limits. A simultaneous two-player probe confirmed independent time budgets and shared iteration/depth limits. A production runner that needs these controls should use `Model.startNewStep` or another verified execution loop rather than assume `Game.playout` honors AI defaults.

`Model.interruptAIs()` signals active agents through `wantsInterrupt` and waits for their threads to finish. It cannot forcibly stop an agent that ignores the signal. Ludii exposes `unpauseAgents()` but no matching public `pauseAgents()` API. Volvelle pauses between trials and uses process termination for forceful cancellation. A pool worker that is forcefully cancelled must be retired and replaced before reuse.

Ludii inspection/probe implementations live in `:diagnostics`, with separate diagnostic DTOs and tests. They are not included in either production application and are not exposed as RPC methods. Production agent discovery is implemented by `ListerOfLudiiAgents` in `:service`; Rust calls it for frontend discovery and again during simulation creation to validate assignments and snapshot runtime/seedability diagnostics. The Tauri read command is `list_ludii_agents_for_variant`.

## 9. Implementation milestones

This is the single authoritative implementation roadmap for the Simulation queue and parallel-trial redesign. Milestones may be developed in parallel where their dependencies permit, but the acceptance criteria are release gates.

### Milestone 1 — Simulation domain and database redesign

**Objective:** Represent independent experimental runs, multiple running trials, a persistent queue, and one global execution lease.

Work:

- Remove user-supplied seed and reproducibility selection from simulation creation.
- Generate a new OS-random master seed for every intentional creation and persist it immutably.
- Preserve versioned, deterministic per-trial child-seed derivation, independent of worker identity and execution order.
- Remove starting-player rotation and keep explicit player-to-agent assignments fixed across trials.
- Permit repeated algorithms in different player slots and create distinct AI instances.
- Edit `003_simulations.sql` directly: remove the one-running-trial-per-simulation index and guaranteed-configuration/seed deduplication index/trigger; add persistent queue ordering, a singleton active-simulation lease, and trial worker ownership.
- Preserve immutable simulation snapshots and stable trial identities.

Acceptance and tests:

- Identical visible configurations create different simulation IDs and independent master seeds.
- Database permits multiple running trials within one simulation.
- Database prevents more than one simulation from owning the lease.
- Queue order survives restart and supports pause/requeue/resume.
- Trial identity uniqueness and immutable configuration remain enforced.
- Migration tests cover fresh database creation and all constraints.

### Milestone 2 — Persistent global simulation scheduler — implemented

**Objective:** Replace independent simulation coordinators with one application-wide FIFO scheduler.

Implementation status: the Rust application starts one scheduler after startup recovery. Simulation creation wakes it; the scheduler atomically activates the FIFO head through the SQLite execution lease, runs that simulation's trial dispatcher, then advances the queue. Pause drains the currently dispatched trials and releases the lease; resume re-enqueues at the tail. The manual `start_simulation` Tauri command has been removed. `get_simulation_queue_status` reports the active simulation ID and queued count. The reusable worker pool and parallel dispatcher are implemented in Milestones 3 and 4.

Work:

- Introduce a scheduler responsible for selecting and activating simulations.
- Automatically enqueue new simulations and wake the scheduler.
- Acquire the SQLite execution lease transactionally before dispatch.
- On completion, stop, cancellation, or failure, resolve active work, release the lease, and activate the next queued simulation.
- Persist queue order and recover abandoned lease ownership on application startup.
- Keep paused simulations paused after restart; do not auto-resume them.

Acceptance and tests:

- Only one simulation owns the lease.
- Simulations are activated in FIFO order.
- Concurrent create/enqueue requests cannot corrupt queue order or grant two leases.
- Completion/failure/cancellation activates the next eligible simulation.
- Queue and lease recovery work after normal and abrupt application shutdown.

### Milestone 3 — Reusable Kotlin/JVM worker pool — implemented

**Objective:** Provide a bounded application-wide pool of isolated, reusable JVM processes.

Implementation status: Rust owns a lazy pool with a default capacity of two and configurable range of one to eight through `VOLVELLE_SIMULATION_WORKER_COUNT`. Each acquired lease exclusively owns one worker process. Workers are health-checked before reuse, retired after failed health checks or transport failures, replaced on the next acquisition, and terminated on application shutdown. Startup failures release their pool permits; shutdown racing with process startup terminates the newly created but not-yet-registered process. The Milestone 4 dispatcher leases multiple workers for one active simulation and returns each healthy worker to the pool after its trial response is persisted. Kotlin process integration tests exercise sequential reuse within one process and concurrent trial requests across two separate worker processes. Rust pool tests cover lazy creation, reuse, concurrent distinct leases, capacity enforcement, startup failure, health-check replacement, explicit retirement, and shutdown of idle and leased workers.

Work:

- Implement pool acquisition/release, lazy startup, health checks, timeouts, retirement, replacement, and shutdown in Rust.
- Reuse healthy worker processes across trials and simulations.
- Keep one active trial per worker and one JSON-RPC peer per process.
- Keep each trial's Ludii objects and agent instances fresh; never share mutable game state between requests.
- Retain the single-thread executor in each Kotlin worker initially.
- Start with a pool-size default of two and configurable range of one to eight; benchmark before adjusting.

Acceptance and tests:

- [x] Workers start only when work is dispatched.
- [x] A worker can execute multiple sequential trial requests without state leakage (real-process test).
- [x] Distinct workers can be leased independently within the configured pool capacity; actual simultaneous trial dispatch is verified in Milestone 4.
- [x] A worker that fails its health check or transport request is retired and replaced without reusing the failed process.
- [x] Pool shutdown terminates all registered idle and leased worker processes.
- [x] Shutdown racing with worker startup prevents an unregistered child process from escaping the pool.
- [x] Failed worker startup releases its capacity permit for a subsequent acquisition.
- [ ] Run the Rust and Kotlin integration suites in the full development toolchain and verify packaged app exit leaves no child JVMs.

### Milestone 4 — Parallel trial dispatcher — implemented

**Objective:** Keep all worker slots supplied with pending trials from the one active simulation.

Implementation status: the coordinator now fills the bounded worker pool with independently claimed pending trials. Each worker is registered against the active simulation before its trial is claimed, so a cancellation racing with claim/dispatch can find and terminate the process. The worker lease travels with the task and is returned only after the coordinator receives and persists the result. The dispatcher replenishes available capacity after each completion, supports out-of-order completion, and completes the simulation only after all requested trials have been claimed and resolved. The persistence layer now exposes `has_pending_trial` and `claim_next_pending_trial`; the latter uses `BEGIN IMMEDIATE`, selects the lowest-numbered pending trial and updates it to `running` with its worker identity in one transaction.

Work:

- [x] Atomically claim a pending trial and assign its worker before sending the RPC request.
- [x] Execute trial requests outside database transactions.
- [x] Persist each completion independently and immediately dispatch the next pending trial to the freed worker.
- [x] Support out-of-order completion while preserving stable trial numbering and deterministic seed derivation.
- [x] Aggregate results by trial identity, not completion order.
- [x] Track all workers leased by the active simulation for lifecycle signalling.

Acceptance and tests:

- [x] One simulation dispatches up to the configured worker capacity concurrently.
- [x] Worker slots are replenished as soon as a trial completes.
- [x] No trial can be claimed twice or assigned to two workers; atomic claim and worker ownership constraints enforce this.
- [x] Multiple trials can be `running` in SQLite for the same simulation.
- [x] Trial seed derivation remains independent of worker identity and scheduling order.
- [x] A Rust dispatcher test observes two blocked trials running simultaneously on distinct workers, completes them out of order, and verifies worker reuse for the next trial.
- [x] The Kotlin process integration suite contains a concurrent execution test using two separate worker JVMs.
- [ ] Run the full Rust and Kotlin integration suites in the required development toolchain and verify packaged app exit leaves no child JVMs.

### Milestone 5 — Lifecycle, cancellation, and recovery — implemented

**Objective:** Preserve correct lifecycle semantics when many trials are active.

Implementation status:

- **Pause:** the dispatcher stops claiming trials, drains every active execution, acknowledges `Paused`, and releases the simulation lease. The global scheduler can then activate the next queued simulation. Resume appends the paused simulation to the FIFO tail.
- **Stop:** the dispatcher stops claiming trials and drains active executions. Completed/truncated results are preserved; interrupted executions are recorded as failed. Finalization skips pending trials and changes the simulation to `Stopped` before releasing the lease.
- **Cancel:** the coordinator terminates only worker processes currently leased by that simulation. Idle workers and workers outside that simulation are not terminated. Running trials are recorded as cancelled, pending trials are skipped, and worker processes terminated by cancellation are retired and replaced on a subsequent acquisition.
- **Cancellation/result race:** trial finalization and lifecycle changes use SQLite write transactions. If `RequestCancel` commits before a worker response is persisted, the active trial becomes `Cancelled` and the late result is discarded. If the trial result commits first, it remains completed/truncated and is no longer active when cancellation takes effect.
- **Fail-fast:** the first trial failure disables further dispatch. Already-running trials are drained and their successful results are preserved; pending trials are skipped when the simulation is marked failed.
- **Recovery:** startup recovery resolves every persisted running trial without retrying it. Unexpected interruption of `running`/`pausing` simulations marks active trials failed and the simulation failed. An interrupted `stopping` simulation marks active trials failed, skips pending trials, and becomes stopped. An interrupted `cancelling` simulation marks active trials cancelled, skips pending trials, and becomes cancelled. Queued and paused simulations remain queued and paused.
- **Application shutdown:** the coordinator persists cancellation intent for the active simulation, signals and terminates its active workers, shuts down the pool (including idle workers), and joins the scheduler task for up to 15 seconds. If the scheduler does not stop within that bound, it is aborted and startup recovery resolves any remaining persisted state.
- **Lifecycle race protection:** stop/cancel intent cannot be overwritten by a late generic failure transition. Finalization reloads the persisted state and retries optimistic transitions after a concurrent lifecycle change.

Implemented regression coverage includes pause/stop with multiple active trials, cancellation of all active workers without terminating idle pool workers, cancellation winning over late worker failure and completion responses, fail-fast draining with preservation of other active results, stop/cancel/run startup recovery, and application shutdown joining the scheduler.

Acceptance and tests:

- [x] Pause/stop/cancel are handled with multiple active trials.
- [x] Cancellation does not terminate idle pool workers or unrelated worker processes.
- [x] Every interrupted/active trial is resolved to one terminal state without automatic retry.
- [x] A simulation cannot finalize while a trial is unresolved; SQLite finalization checks enforce this.
- [x] Fail-fast drains active work and preserves successful responses from other trials.
- [x] Stop and cancel intents survive finalization races and application restart.
- [x] Worker and application shutdown/recovery resolve active trial and execution-lease state.
- [x] Application shutdown joins the scheduler task, with a bounded abort fallback.
- [ ] Run the full Rust and Kotlin integration suites and packaged-app shutdown tests in the required development toolchain.

### Milestone 6 — Simulation API and frontend integration


**Objective:** Expose the queue and parallel execution model in the product UI.

Implemented:

- Creation form for name/notes, trial count, maximum turns, optional agent limits, and one compatible agent assignment per Ludii player.
- No user-facing seed or reproducibility option; the backend generates the master seed.
- The same registered agent may be assigned to multiple players; each player slot is displayed independently.
- Global Simulation route and sidebar navigation, plus a simulation list on variant details.
- Active simulation, FIFO waiting queue, queue positions, worker-slot occupancy/capacity, and automatic refresh.
- Simulation details, visually distinguished trial-state badges, player aggregate statistics, progress by trial state, failure details, and lifecycle controls.
- Variant context is retained when opening a simulation from a variant or returning to the queue, so creating another run does not require navigating back through the project hierarchy.
- React Query queries, polling, command response validation, and cache invalidation after mutations.
- Automatic queue insertion on creation; no manual start action.

Acceptance and tests:

- [x] Creation automatically enters the queue and opens the created simulation.
- [x] Player assignments match Ludii player positions and permit repeated algorithms.
- [x] The GUI does not display or accept the internal master seed.
- [x] Queue positions and trial progress refresh while simulations are active.
- [x] Worker-slot occupancy and configured pool capacity are visible.
- [x] Pause/resume/stop/cancel controls reflect backend lifecycle states.
- [x] Completed, truncated, running, pending, failed, cancelled, and skipped trials are distinguishable.
- [x] API schemas validate queue, worker utilization, simulation summary, agent discovery, and trial responses.
- [x] Query polling behavior is tested for transitional, active, paused, and terminal states.
- [ ] Run frontend check, type-check, and tests in the required Node/pnpm toolchain; perform a packaged desktop end-to-end test.

### Milestone 7 — End-to-end acceptance, stress tests, and benchmarks

**Objective:** Validate the complete application under real Ludii execution, parallel load, and failure conditions.

Work:

- Run an end-to-end scenario with multiple identical-configuration simulations queued independently.
- Execute a large trial set across a multi-process worker pool.
- Test pause/drain/release/requeue, stop, cancellation, worker failure, and application restart during execution.
- Benchmark pool sizes 1, 2, 4, and 8 using representative games/agents.
- Measure trials per second, per-trial duration, CPU, peak RSS, JVM startup, replacement overhead, and scaling efficiency.
- Keep concurrency assertions separate from measurements of actual parallel speedup.

Acceptance:

- Only one simulation is active at a time.
- Multiple trials of that simulation run concurrently and on separate JVM processes when pool capacity is available.
- The next simulation starts automatically when the active simulation releases the lease.
- Queue order, seed derivation, player assignments, trial identities, and historical results remain stable across restart.
- Performance results justify the chosen worker default and upper bound.

## 10. Deferred improvements after the queue/worker-pool redesign

These are not prerequisites for the core queue and parallel-trial architecture:

1. **Agent parameters:** discover supported Ludii parameter metadata, expose typed choices, and apply them to fresh AI instances.
2. **Companion `.lud` assets:** retain asset manifests/bytes with prototypes, snapshot asset digests, and materialize isolated trial workspaces.
3. **Richer mapping history:** record per-move player-to-agent mapping changes and attribute outcomes from mapping intervals.
4. **Partial cancellation diagnostics:** add cooperative cancellation/checkpoints where supported and preserve explicitly incomplete traces.
5. **Turn-cap semantics:** define counting for alternating, simultaneous, compound, and extra-turn moves, then add fixtures.
6. **Reproducibility diagnostics:** improve classification of uncontrolled Ludii random sources without modifying the Ludii JAR or excluding otherwise compatible agents.
7. **Variant catalogue scaling:** define candidate ceilings and progress/cancellation behavior.
8. **Overview metrics:** replace the placeholder only after its metrics have stable domain semantics.

## 11. Frontend and code map

The frontend is feature-oriented: `projects/`, `prototypes/`, `variants/`, and `simulations/`. The Simulation feature owns its API schemas, React Query hooks, creation form, queue, status, detail, and result components. Shared controls, API utilities, query helpers, and collection infrastructure live in `client/src/shared/`. The Overview remains a placeholder; replacing it is a deferred improvement.

```text
client/src/features/                         React feature modules
client/src/shared/                            Shared UI and API infrastructure
client/src-tauri/src/features/simulations/    Rust simulation domain, commands, lifecycle
client/src-tauri/src/integrations/            Kotlin process and JSON-RPC adapters
client/src-tauri/src/infrastructure/          SQLite initialization and logging
client/src-tauri/migrations/                  001 projects/prototypes, 002 variants, 003 simulations
ludii-service/modules/transport/               Production JSON-RPC contracts and DTOs
ludii-service/modules/service/                 Production Ludii adapters and one-trial executor
ludii-service/modules/diagnostics/             Diagnostic-only probes and tests
ludii-service/modules/sidecar/                 Long-lived production sidecar executable
ludii-service/modules/simulation-worker/       Reusable one-trial JVM worker executable
```
