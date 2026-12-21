# Architecture

Volvelle is a desktop monolith. The architecture follows the application's lifecycle and keeps each kind of state in the layer that already owns it.

## Application responsibilities

| Layer           | Owns                                                                                                                |
| --------------- | ------------------------------------------------------------------------------------------------------------------- |
| Tauri           | Application lifecycle, command/event transport, multiple native windows in one process, and JVM process integration |
| React           | Screens, local form state, and composition of route data                                                            |
| TanStack Router | URL state, route hierarchy, navigation, and loading data required by a route                                        |
| TanStack Query  | Server state from Rust commands: cache, request lifecycle, freshness, and invalidation                              |
| Tauri Store     | Durable application preferences, including interface preferences and the user-selected Trial-slot ceiling           |
| Rust            | Domain rules, durable state transitions, SQLite access, Simulation scheduling, and worker supervision               |
| SQLite / SQLx   | Durable application data and transactions                                                                           |
| Kotlin / Ludii  | Game inspection and execution of one Trial request                                                                  |

Do not add another state manager, repository framework, custom query lifecycle, event bus, cache, or service layer unless a requirement cannot be expressed by these existing components.

## API contracts

The desktop and worker are developed and shipped together against one current, unversioned internal contract. Rust owns the Tauri command DTOs and strictly rejects unknown request fields; Specta generates the TypeScript bindings from those definitions. Zod validates user-entered form data, not a duplicate copy of the IPC schema. Across the worker boundary, Kotlin strictly decodes JSON-RPC requests and Rust strictly decodes worker responses. Each receiving side validates its own boundary once; the sending side serializes its typed representation. There are no Volvelle API version fields, compatibility aliases, fallback readers, or older-format negotiation paths. During this early development stage, the database is created from one complete initial schema; architectural changes replace that schema and reset the local database rather than adding legacy-data migrations.

## Persistence

The application uses one Tauri Store, `preferences.json`, for durable application preferences. Rust creates the Store during setup with automatic saving disabled, and the frontend provider loads that same plugin-managed Store. The Store is authoritative; React keeps only a read-only snapshot for synchronous rendering and updates it from shared Store change events. Preference writes update the Store and explicitly call `save()`; the frontend provider maintains no additional persistence cache or write queue. Theme, sidebar expansion, and the last selected Prototype Details tab are interface preferences. The saved Prototype tab is the default when a route link does not specify a tab; an explicit URL tab remains authoritative for navigation that intentionally opens Overview or Variants. Links from the Project's Prototype collection and after Prototype creation leave the tab unspecified so the saved preference applies. The Prototype route loader reads the saved tab only to decide whether to preload Variant data; the Variant data itself remains in TanStack Query. These preferences are not domain records and do not belong in SQLite or TanStack Query.

The user's Trial-slot limit is stored in the same Tauri Store under the `machine.settings` key as its direct typed value, without a schema-version wrapper. The machine feature keeps the preference rules in `features/machine/model.rs` and Store access in `features/machine/persistence.rs`; host capability detection and telemetry remain in `infrastructure/machine_resources.rs`. Rust reads the Store during startup and reads or writes it directly in machine commands, without maintaining a second cached preference. A narrow write lock serializes the Store write/save pair; it does not hold preference data. If the Store key is absent or invalid, the preference defaults to all available CPU parallelism. The frontend accesses this execution setting through machine-settings Tauri commands and TanStack Query; it does not read or write the key directly. The detected process-available CPU parallelism is never persisted. At startup, Rust combines current available parallelism with the saved optional lower limit to create the execution semaphore.

The application has one SQLite database: `database/volvelle.sqlite3` in Tauri's application-data directory.

Projects, Prototypes, Variant definitions, Simulations, Trials, and Trial results are stored together. A Trial is a child entity of its Simulation, not an independent aggregate: Rust creates and transitions Trials through the Simulation coordinator, and there are no independent Trial mutations. Its model, persistence, operations, and commands therefore remain in the simulations feature; the nested Trial detail route reads a result by both Simulation and Trial IDs. Foreign keys express ownership and cascade deletion. Operations that change related records use ordinary SQLite transactions; there is no second database, cross-database mutex, distributed cleanup sequence, or second migration history.

A Simulation stores an immutable copy of the Variant configuration and source needed for execution. The foreign key to the Variant exists for ownership, navigation, and deletion; execution uses the stored snapshot and does not reread mutable Variant configuration. Deleting a Variant, Prototype, or Project first stops its active Simulation work, then deletes the owning row. SQLite removes dependent Simulation and Trial history through foreign-key cascades.

The database uses WAL mode and foreign-key enforcement. Rust is the only database owner; the Kotlin worker never opens SQLite. SQLite stores durable state and short transactions; the Rust coordinator and Tokio semaphore own runtime admission and Trial concurrency. The single-active-Simulation index is a durable integrity safeguard, not a scheduling queue or concurrency controller. The machine execution preference is stored in Tauri Store. While a Simulation is active, the frontend reads only compact progress counters and receives coalesced progress snapshots; it does not fetch player-result aggregates or Trial rows. The full Simulation result summary and compact Trial summaries are fetched only after the Simulation becomes inactive. The Trial table paginates, sorts, and filters its summaries locally. Memory use therefore scales with the number of Trial summary rows requested. Detailed result payloads are loaded only when a Trial is opened.

The application uses a new `database` data directory. Previous application data is intentionally unsupported. Startup does not import or migrate old application data.

## Frontend data flow

TanStack Router loaders fetch the data required to enter a route. Route loaders use `queryClient.query` for both entity and list data, so the route is entered with the required data and an invalidated cache entry is refreshed before the route is accepted. Route components and nested breadcrumbs read those same cache entries with `useSuspenseQuery`. Optional sections use ordinary `useQuery`. Query options define the key and Rust command; components do not issue ad hoc command calls for data already represented by a query.

Choose the read boundary from the data the screen actually needs:

| Data                                         | Read boundary                                                                                     |
| -------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| Project                                      | One Project by ID; all Projects for the workspace list                                            |
| Prototype                                    | One Prototype by Project and Prototype IDs; Prototypes by Project for the collection              |
| Variant                                      | One Variant by Prototype and Variant IDs; Variants by Prototype for the collection                |
| Simulation                                   | One Simulation by ID; Simulations by Variant for its collection; queued Simulations for the queue |
| Simulation progress                          | One compact progress snapshot while active; full result aggregates only while inactive              |
| Queue and worker resources                   | Active Simulation ID read on entry and invalidated by lifecycle events; leased-slot occupancy refreshed while active |
| Variant inspection and creation requirements | Separate Prototype-scoped reads, fetched by the screens that need those requirements              |
| Trial history                                | All compact Trial summaries for one inactive Simulation; search, sort, filter, and page locally   |
| Trial result                                 | One full result payload for the selected Trial, scoped to its Simulation and fetched when its detail route opens |

Collection tables sort locally. Projects and Prototypes default to Name ascending; Variants to Origin then Name; Simulations to lifecycle Status then newest creation date; and Trials to lifecycle Status then Trial number. Other sortable collection tables default to Name ascending. Shift-clicking a sortable column adds it as a secondary sort; ordinary clicks replace the current sort.

A detail route must not fetch a collection merely to find one entity. Collection routes continue using their list query, and detail routes use their ID-scoped query; both can coexist in the same Query cache. Aggregates, inspection requirements, and large payloads remain separate because they have different consumers and loading times.

TanStack Query owns request state and caching. Cached data stays fresh until explicitly invalidated (`staleTime: Infinity`). Tauri command Promises are not cancellable, so query functions do not consume TanStack's `AbortSignal` or pretend that leaving a route cancels an invocation. Route navigation changes which data is observed; it does not cancel an already-submitted Rust command.

React local state is reserved for unsaved form drafts and transient interaction. Machine settings are persisted by Rust in the `machine.settings` Tauri Store key and exposed through TanStack Query; the execution-resource preference form keeps only its unsaved draft in local state. Interface preferences remain in the application-preferences context backed by the same Tauri Store. The execution-resource preference form mounts its editable content only after settings have loaded, then initializes its local draft from that result once; it does not mirror Query data into local state through an effect. A successful save updates the Query cache from the command response.

Mutations call the corresponding Rust command and invalidate or update the affected query keys. Rust emits database-change events after committed Simulation changes. The frontend maps those domain changes to query invalidation. When Simulation event listeners reconnect, the application invalidates Simulation queries once to reconcile changes that may have occurred while disconnected. Active progress uses a compact progress query for its initial snapshot and a coalesced event carrying current counters while Trials execute. The event is emitted on the coordinator's 750 ms progress interval only while Trial executions are in flight; there is no frontend polling for progress. The full result-summary query is enabled only when the Simulation is inactive; the Trial-history query follows the same status boundary. The progress event updates only the progress query and does not duplicate Simulation lifecycle changes, which remain the responsibility of database-change events. Queue-status polling remains separate because it supplies live leased-slot usage, and stops when no Simulation is active. Lifecycle and activation events invalidate the active Simulation ID; while idle, leased-slot usage remains zero. Waiting queue rows come from the separate ordered queue-list query.

Use normal TanStack Router and Query APIs. Route loaders should await required data, and route-level not-found handling should translate domain not-found errors into Router not-found results. Do not add fire-and-forget loader helpers, cache-shape repair, generic resource loading frameworks, or custom query cancellation wrappers.

## Playtest model and identity

Volvelle studies how gameplay strategies interact with game rules and content, including advantages associated with Player roles. It is a playtesting tool, not a general benchmark of AI algorithms.

The domain model distinguishes six concepts:

- A **Player** is a role defined by Ludii (for example, Blue, Red, White, or Black). Player numbers identify game roles and remain the keys for role-based rankings and primary statistics.
- A **Participant** represents one contestant in the playtest. It has a stable Participant number and controls a Player role, but is not itself a game role or a software Agent. Ludii may change which Player role a Participant controls without changing the Participant's identity.
- An **Agent** is the technical automatic decision-maker. Each Participant is assigned a registered Agent strategy, which performs that Participant's play on its behalf during each Trial.
- A **registered Agent strategy** is a strategy implementation exposed by Ludii's registry. It is a selectable Agent definition, not a Participant identity.
- An **AI instance** is the fresh mutable Ludii `AI` object created from a registered strategy for one Participant in one Trial. Selecting the same registered strategy for two Participants creates two independent instances.
- A **Player-to-Participant mapping** identifies which Participant currently controls each Player role. Its effective value follows the active Ludii model's dispatch rule; it is not a universal inverse of `State.playerToAgent()` in every model.

Ludii owns role changes and participant dispatch. In an alternating phase, Ludii selects an AI through `State.playerToAgent(mover)`; in a simultaneous phase, its native model dispatches the AI indexed by Player. The Kotlin adapter reads the active subgame through `Context.currentInstanceContext()` and attributes the invocation using the same rule Ludii used. It uses the root context's active-player mask and Trial history, while reading the current instance's state and model. During execution it calls `startNewStep` on the root context model, allowing Ludii's `MatchModel` to delegate to the active subgame. It does not implement swaps, pie rules, or turn selection. ConHex is a useful GUI example of a colour swap.

Player-role outcomes are the primary measure of game dynamics. Participant outcomes and behavior are supplementary and are derived from the mapping in force at the relevant point. Decision history records both the acting Player and Participant. Each Trial captures the actual initialization and completion mappings after Ludii initializes and executes the game; there is no user-selectable or persisted `initialMover` setting. In alternating play, the first recorded decision identifies the first participant to act. Simultaneous play has no game-defined first participant; decision indices only record the order in which the worker observes AI invocations; simultaneous decision order is not defined by the game.

### Discovery and Simulation creation

Ludii discovery loads the selected game configuration and asks `AIRegistry` for compatible registered strategy names. It does not construct a `Context`, call `game.start()`, or sample an initial Player-to-Participant mapping. The creation form creates one Participant for each Player and asks the user to select an Agent strategy to perform that Participant's play. The same Agent strategy may be selected more than once; every Participant still receives an independent AI instance in each Trial.

The worker validates its request and checks the active Ludii model as each Trial runs. It supports alternating and simultaneous phases and rejects any other active model rather than emulating its dispatch rules. This check belongs in Kotlin, where the actual active model is available, not in a duplicated frontend or Rust interpretation of Ludii model metadata.

### Decision and turn observations

The adapter records a decision when Ludii invokes an AI instance, before its selected move is applied, together with the current Trial move count, acting Player, and Participant. Concurrent simultaneous invocations therefore share a `moveIndex`; `decisionIndex` is a contiguous per-Trial sequence assigned when the worker observes each invocation; it records callback-observation order, not an ordering defined by the game.

Volvelle's optional `maxTurnsPerPlayer` is a Player-role limit accumulated across one Trial. In alternating phases, a Player gains a turn when the mover changes to that Player in the Trial's move history; consecutive moves by the same Player remain one turn, and a Match context or phase change alone does not create a turn. Ludii uses mover `0` for native random/chance steps in an alternating model; these are executed by Ludii without an Agent decision or Player turn and reset the alternating mover comparison. In simultaneous phases, the active model's `lastStepMoves` slots identify the Players who participated in the completed step, including pass moves represented in those slots, and each such Player gains one turn. Returning from a simultaneous phase resets the alternating mover comparison. The count follows Ludii's completed moves rather than Agent callback counts or a Volvelle-predicted active-player sequence. A Player already at the limit may finish its current consecutive-move turn; the next turn is not started. A simultaneous model step is never partially executed: when any active Player has reached the limit, Volvelle stops before starting the next combined step.

### Match contexts

A Match has a root `Context` and an active subcontext. The root context owns the Match-wide `Trial` history and active-player mask; `Context.state()` delegates to the active subcontext. The adapter therefore reads the active model and state through `currentInstanceContext()`, checks active Players and Trial moves on the root context, and calls `startNewStep` on the root model. Ludii's `MatchModel` delegates that call to the active subgame model and exposes that model's last-step moves. Do not call the subgame model directly or reproduce Match transitions in Volvelle.

Player rankings are authoritative. Participant rankings and winner attribution are derived from the completion mapping, and are ordered by participant number for stable presentation. Player turns remain keyed by Player number; they are not transferred when a Player role changes hands.

## Simulation execution

Rust owns Simulation lifecycle, FIFO scheduling, Trial admission, persistence, and worker supervision. One Simulation is active at a time. Its Trials share one Tokio semaphore and one supervised, lazy Ludii JVM. Rust controls concurrency between independent Trials; within a Trial, Kotlin starts Ludii's native model step with the GUI's non-blocking threading policy: `block = false`, `forceThreaded = true`, and `forceNotThreaded = false`. It uses unlimited iteration and depth, zero minimum think time, and enables legal-move validation. The explicit overload is intentional: Ludii's convenience overload disables move validation, while the GUI enables it. Alternating and simultaneous models therefore execute their AI decisions in Ludii-managed thinking threads; simultaneous decisions are launched independently and combined by Ludii. The worker polls the root model's `isReady()` state with interruption checkpoints and checks for failures captured by the AI wrappers. If the Trial worker is interrupted or an AI decision fails while the model is not ready, it calls the root model's `interruptAIs()` so Ludii can interrupt and join its active thinking threads. The move-message callback reports when validation replaces an invalid Agent move with a legal one. A native random step (`mover = 0`) is completed through Ludii's `randomStep` method, without an Agent decision. For Match games, the root `MatchModel` delegates step execution, readiness, interruption, and last-step move access to the active subgame model; Volvelle continues to pass the root context. Worker calls never run inside SQLite transactions. Pause stops new admissions and drains admitted Trials before the Simulation becomes paused. Resume returns it to the queue tail. Startup recovery marks interrupted work failed and skips pending Trials.

The Trial-slot ceiling is the process-available CPU parallelism, optionally lowered by the user's saved machine setting. The JVM heap is configured separately with `VOLVELLE_JVM_MAX_HEAP_MIB` (default `1536`, accepted range `512`–`65536`). Available memory is telemetry; it does not currently control Trial admission.

### Trial execution independence

Execution independence is mandatory. Each Trial is a separate playtest match with a fresh configured Ludii `Game`, `Trial`, root `Context`, and a new AI instance for every Participant. Mutable game and AI-instance state must never be reused across Trials. Assigning the same registered Agent strategy to two Participants creates two instances. The Kotlin adapter wraps each Agent instance only to record Player/Participant attribution, AI-invocation observation order, and thinking time; it forwards Ludii's supplied move-selection limits unchanged.

Each AI instance retains its Ludii-native settings. Volvelle uses the AI's own maximum-seconds-per-move value as the model's time limit and does not override iteration count, search depth, or leniency. There is no generic Agent-limits form, agent-inspection RPC, or forced `wantsCheatRNG` setting.

The loader may cache immutable source and option metadata, but not configured Games or other mutable execution objects. Custom agents and future procedural personas must keep mutable session and search state in their per-Trial instances, never in process-wide mutable state.

One supervised JVM serves concurrent Trial requests. One JVM per Trial is rejected because its memory cost can exhaust the host. Trial independence is defined by ownership of mutable game and AI-instance state, not by process isolation.

### Randomness

Volvelle does not promise reproducible Trials and does not manage random-number generation. It must not generate, persist, transmit, or restore game seeds. Every Trial lets Ludii initialize its root RNG through the ordinary `Context(game, Trial(game))` constructor. Game stochasticity remains descriptive game metadata; seedability assessments and seed controls are not part of the product.

Random-stream independence between concurrent Trials is desirable but not required. Ludii's standard search-context copy path may use a process-wide RNG, so search draws in one Trial can affect the sequence observed by another. This accepted coupling does not permit sharing Game, Trial, root Context, or agent state.

Volvelle must not force `AI.wantsCheatRNG`; the wrapper preserves the selected strategy's setting and Ludii's default. Do not add per-Trial JVMs or Volvelle seed management to isolate random streams. If shared RNG access presents a concrete correctness or thread-safety problem, prefer an upstream fix. Any distributed Ludii adaptation requires prior permission; see [Licensing](licensing.md).

### Persistence and transaction boundaries

SQLite write transactions are kept short. In particular, Trial-result validation against the immutable Simulation snapshot, JSON serialization, and derived summary-value calculation happen before acquiring the writer reservation. The transaction then rechecks the current lifecycle and Trial/attempt state and atomically persists the compact summary, detailed payload, player outcomes, and attempt completion. The database does not coordinate runtime slots or worker calls. A Simulation's stored configuration is the execution snapshot; later workspace edits do not change it.

The Kotlin worker uses the JDK `CompletableFuture` and `ExecutorService` boundary required by LSP4J and supervises Ludii's non-blocking model steps on Trial worker threads. It does not schedule Trials, own concurrency policy, or introduce Kotlin coroutines.

## Startup and shutdown

The single-instance plugin keeps one backend process as the owner of the shared database, scheduler, and JVM supervisor. Launching Volvelle again opens another native window in that process instead of starting a second backend or merely focusing the existing window. All windows share Rust-managed state and receive application events. Independent backend processes are not supported because startup recovery and Simulation scheduling are process-owned. Startup opens a fresh database from the single initial schema, initializes machine settings and the lazy JVM supervisor, and recovers interrupted Simulation work before starting the scheduler. Previous database layouts are unsupported; reset the local database when the initial schema is replaced.

Shutdown stops the scheduler and its Trial work, shuts down the supervised JVM, and closes the database pool. Resource ownership follows this order; there is no cross-database shutdown coordination.

## Development transport

Native Tauri uses local IPC directly. The optional external-browser development mode uses the dev-invoke bridge and waits for its metadata-selected webview before mounting backend-dependent UI. This development-only transport does not alter native runtime behavior or use browser internet connectivity as a proxy for IPC readiness.
