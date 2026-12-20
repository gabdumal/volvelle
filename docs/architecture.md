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

The desktop and worker are developed and shipped together against one current, unversioned internal contract. Rust owns the Tauri command DTOs and strictly rejects unknown request fields; Specta generates the TypeScript bindings from those definitions. Zod validates user-entered form data, not a duplicate copy of the IPC schema. Across the worker boundary, Kotlin strictly decodes JSON-RPC requests and Rust strictly decodes worker responses. Each receiving side validates its own boundary once; the sending side serializes its typed representation. There are no Volvelle API version fields, compatibility aliases, fallback readers, or older-format negotiation paths. SQLx migrations remain ordered because they evolve the database schema; they are not an API versioning mechanism.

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
| Agent configuration                          | Only the unique registered agent names selected for the current assignments                       |
| Trial history                                | All compact Trial summaries for one inactive Simulation; search, sort, filter, and page locally   |
| Trial result                                 | One full result payload for the selected Trial, scoped to its Simulation and fetched when its detail route opens |

Collection tables sort locally. Projects and Prototypes default to Name ascending; Variants to Origin then Name; Simulations to lifecycle Status then newest creation date; and Trials to lifecycle Status then Trial number. Other sortable collection tables default to Name ascending. Shift-clicking a sortable column adds it as a secondary sort; ordinary clicks replace the current sort.

A detail route must not fetch a collection merely to find one entity. Collection routes continue using their list query, and detail routes use their ID-scoped query; both can coexist in the same Query cache. Aggregates, inspection requirements, and large payloads remain separate because they have different consumers and loading times.

TanStack Query owns request state and caching. Cached data stays fresh until explicitly invalidated (`staleTime: Infinity`). Tauri command Promises are not cancellable, so query functions do not consume TanStack's `AbortSignal` or pretend that leaving a route cancels an invocation. Route navigation changes which data is observed; it does not cancel an already-submitted Rust command.

React local state is reserved for unsaved form drafts and transient interaction. Machine settings are persisted by Rust in the `machine.settings` Tauri Store key and exposed through TanStack Query; the execution-resource preference form keeps only its unsaved draft in local state. Interface preferences remain in the application-preferences context backed by the same Tauri Store. The execution-resource preference form mounts its editable content only after settings have loaded, then initializes its local draft from that result once; it does not mirror Query data into local state through an effect. A successful save updates the Query cache from the command response.

Mutations call the corresponding Rust command and invalidate or update the affected query keys. Rust emits database-change events after committed Simulation changes. The frontend maps those domain changes to query invalidation. When Simulation event listeners reconnect, the application invalidates Simulation queries once to reconcile changes that may have occurred while disconnected. Active progress uses a compact progress query for its initial snapshot and a coalesced event carrying current counters while Trials execute. The event is emitted on the coordinator's 750 ms progress interval only while Trial executions are in flight; there is no frontend polling for progress. The full result-summary query is enabled only when the Simulation is inactive; the Trial-history query follows the same status boundary. The progress event updates only the progress query and does not duplicate Simulation lifecycle changes, which remain the responsibility of database-change events. Queue-status polling remains separate because it supplies live leased-slot usage, and stops when no Simulation is active. Lifecycle and activation events invalidate the active Simulation ID; while idle, leased-slot usage remains zero. Waiting queue rows come from the separate ordered queue-list query.

Use normal TanStack Router and Query APIs. Route loaders should await required data, and route-level not-found handling should translate domain not-found errors into Router not-found results. Do not add fire-and-forget loader helpers, cache-shape repair, generic resource loading frameworks, or custom query cancellation wrappers.

## Playtest model and identity

Volvelle simulates tabletop-game playtest sessions. Its purpose is to study how gameplay strategies interact with game rules and content, and how the roles defined by a game affect observed outcomes. It is not intended to benchmark or rank AI algorithms by general playing strength.

Keep these concepts distinct:

| Concept | Meaning in a playtest |
| --- | --- |
| Player role | A role defined by the Ludii game, such as Blue, Red, White, Black, or a player position. |
| Agent slot / participant | The participant identity assigned to a player role for a Trial. It persists when Ludii changes which agent controls a role. |
| Registered agent / strategy | The implementation and configuration that determines how an agent instance makes decisions. Future procedural personas are strategies, not player roles. |

The Simulation configuration defines the **initial** player-to-agent assignment. The user controls that assignment; Volvelle does not automatically rotate or rebalance seats. Assigning the same registered strategy to two player roles still creates two independent agent instances, one for each agent slot. An agent slot represents a participant identity for the duration of that Trial; it is not synonymous with the Ludii player number.

After initialization, Ludii owns the player-to-agent mapping. Its `State.playerToAgent(player)` mapping is authoritative, and Ludii's model uses that mapping when selecting the agent for a player. Volvelle must not implement its own swap, pie-rule, turn-selection, or role-ownership logic. For example, in ConHex, the second player may use the swap rule to exchange colours after the opening move. The opening move remains an action by the original participant, while the Blue/Red roles become controlled by the opposite agent slots. Hex is another useful Ludii example of this behavior.

Player-role outcomes are the primary perspective for assessing game dynamics and role advantage. Participant/agent outcomes and behavior are supplementary perspectives that help explain who controlled a winning role and how a strategy behaved. When a player swap occurs, a winning player number must be interpreted through the player-to-agent mapping at the relevant time; the player number alone does not identify the participant who won.

The current Trial result records player-to-agent mappings at initialization and completion, decision timing by agent slot, turn counts by player number, the winning player number, and serialized Ludii moves. It does not yet store a structured acting-agent/player-role attribution for every decision or the initial mover as an explicit result field. Those are implementation targets described in [Playtest execution plan](playtest-execution-plan.md). In particular, action attribution must be captured from Ludii's current mapping immediately before the corresponding decision step; it must not be reconstructed from the final mapping.

## Simulation execution

Rust owns Simulation lifecycle and Trial scheduling. The scheduler activates one Simulation at a time; that Simulation's Trials share one application-wide Tokio semaphore and one supervised, lazy Ludii JVM. Other queued Simulations remain queued until the active Simulation finishes or pauses. The Simulation queue page shows queued Simulations in FIFO order followed by paused Simulations, which are waiting for an explicit resume and are not eligible for automatic activation. Process-effective CPU parallelism determines the maximum Trial-slot capacity, subject to the user's lower configured limit. Sampled CPU usage and memory measurements are telemetry; available memory does not currently constrain Trial admission. The JVM heap is configured independently with `VOLVELLE_JVM_MAX_HEAP_MIB` (default `1536`, accepted range `512`–`65536`).

The scheduler derives pending work from durable Simulation and Trial rows, acquires a semaphore permit before dispatch, and persists each Trial result after execution. A Trial claim rechecks that its Simulation is still running inside the same short write transaction that marks the Trial running and creates its attempt row. A pause committed during worker startup therefore prevents another claim without a second lifecycle read. The worker call itself never runs inside a SQLite transaction.

Pause is cooperative: Rust changes `running` to `pausing`, stops admitting new Trials, drains already-admitted worker calls, commits their results, and only then changes the Simulation to `paused`. Resume returns it to the FIFO queue tail. User cancellation is allowed only after pause has released the active Simulation slot. Parent-resource deletion holds the scheduler activation lock while it pauses and cancels dependent Simulations, preventing queued descendants from starting during deletion. Application shutdown stops queue activation, requests the active Simulation to pause, waits for the scheduler to drain its work, then shuts down the JVM before closing SQLite. On startup, any Simulation left `running` or `pausing` is recovered as failed; its in-flight attempts are recorded as interrupted and its still-pending Trials are skipped.

### Trial execution independence

Execution independence is a mandatory Trial invariant. Every Trial is a separate playtest match and must have its own mutable game execution state and participant instances. The normal worker path therefore creates a fresh configured Ludii `Game`, a fresh Ludii `Trial`, and a fresh root `Context` for each request. It also resolves and creates a separate AI instance for every assigned agent slot in that Trial. Assigning the same registered strategy to two slots means two instances of that strategy, not one mutable AI shared by two players. Mutable game, Context, Trial, and agent state must never be reused across Trials.

The source-metadata cache in the Ludii loader may reuse immutable option metadata; it must not cache or return a mutable configured `Game` to multiple Trials. Custom agents and future procedural personas must keep mutable session/search state on their per-Trial agent instances. They must not put mutable gameplay state in process-wide static objects or shared singletons. Rust's semaphore and the worker executor may share scheduling infrastructure, but that infrastructure must not become shared game state.

Volvelle deliberately uses one supervised JVM and a bounded set of worker threads. One JVM per Trial is rejected: its memory cost is disproportionate and can exhaust the host. Process-level isolation is not the definition of Trial independence; ownership of mutable game and agent state is.

### Randomness

Volvelle does not promise reproducible Trials and does not own game or agent random-number generation. The target behavior is to let Ludii initialize a fresh root Context RNG through its normal `Context(game, Trial(game))` construction. Volvelle must not generate, persist, transmit, or restore a game seed. Game stochasticity metadata remains useful to describe the rules, but seedability assessments and seed controls are not part of the product model.

Randomness independence between concurrent Trials is desirable but is not a required guarantee. In Ludii's standard behavior, Context copies used during search can draw from a process-wide `Context.sharedRNG`. Volvelle accepts this native search-randomness behavior for now: random draws in one Trial may affect the sequence of search random draws observed by another Trial. This accepted coupling does **not** permit sharing a Trial's Game, root Context, Trial history, or agent state. It is not a reproducibility guarantee.

Volvelle must not force `AI.wantsCheatRNG`. The wrapper must preserve each underlying Ludii agent's own setting and the normal Ludii default. Enabling cheat-RNG copying changes how search contexts obtain random state and can affect stochastic MCTS behavior; it is not an isolation mechanism Volvelle should impose.

The shared search RNG's concurrency behavior may be reviewed for basic thread-safety, but per-Trial random-stream isolation is not a release requirement. Do not introduce per-Trial JVMs, custom Volvelle seed management, or a private Ludii modification solely to isolate random sequences. If a concrete correctness problem is found in Ludii's concurrent RNG access, prefer an upstream fix or obtain explicit permission for a distributable adaptation before changing Ludii.

### Persistence and transaction boundaries

SQLite write transactions are kept short. In particular, Trial-result validation against the immutable Simulation snapshot, JSON serialization, and derived summary-value calculation happen before acquiring the writer reservation. The transaction then rechecks the current lifecycle and Trial/attempt state and atomically persists the compact summary, detailed payload, player outcomes, and attempt completion. The database does not coordinate runtime slots or worker calls. A Simulation's stored configuration is the execution snapshot; later workspace edits do not change it.

The Kotlin worker uses the JDK `CompletableFuture` and `ExecutorService` boundary required by LSP4J and synchronous Ludii execution. It does not schedule Trials, own concurrency policy, or introduce Kotlin coroutines.

## Startup and shutdown

The single-instance plugin keeps one backend process as the owner of the shared database, scheduler, and JVM supervisor. Launching Volvelle again opens another native window in that process instead of starting a second backend or merely focusing the existing window. All windows share Rust-managed state and receive application events. Independent backend processes are not supported because startup recovery and Simulation scheduling are process-owned. Startup opens the database, applies its migration, initializes machine settings and the lazy JVM supervisor, and recovers interrupted Simulation work before starting the scheduler.

Shutdown stops the scheduler and its Trial work, shuts down the supervised JVM, and closes the database pool. Resource ownership follows this order; there is no cross-database shutdown coordination.

## Development transport

Native Tauri uses local IPC directly. The optional external-browser development mode uses the dev-invoke bridge and waits for its metadata-selected webview before mounting backend-dependent UI. This development-only transport does not alter native runtime behavior or use browser internet connectivity as a proxy for IPC readiness.
