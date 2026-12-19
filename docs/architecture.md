# Architecture

Volvelle is a desktop monolith. The architecture follows the application's lifecycle and keeps each kind of state in the layer that already owns it.

## Application responsibilities

| Layer | Owns |
|---|---|
| Tauri | Application lifecycle, native dialogs, command/event transport, single-instance ownership, and JVM process integration |
| React | Screens, local form state, and composition of route data |
| TanStack Router | URL state, route hierarchy, navigation, and loading data required by a route |
| TanStack Query | Server state from Rust commands: cache, request lifecycle, freshness, and invalidation |
| Rust | Domain rules, durable state transitions, SQLite access, Simulation scheduling, and worker supervision |
| SQLite / SQLx | Durable application data and transactions |
| Kotlin / Ludii | Game inspection and execution of one Trial request |

Do not add another state manager, repository framework, custom query lifecycle, event bus, cache, or service layer unless a requirement cannot be expressed by these existing components.

## Persistence

The application has one SQLite database: `volvelle-v2/volvelle.sqlite3` in Tauri's application-data directory.

Projects, Prototypes, Variant definitions, Simulations, Trials, and Trial results are stored together. Foreign keys express ownership and cascade deletion. Operations that change related records use ordinary SQLite transactions; there is no second database, cross-database mutex, distributed cleanup sequence, or second migration history.

A Simulation stores an immutable copy of the Variant configuration and source needed for execution. The foreign key to the Variant exists for ownership, navigation, and deletion; execution uses the stored snapshot and does not reread mutable Variant configuration. Deleting a Variant, Prototype, or Project first stops its active Simulation work, then deletes the owning row. SQLite removes dependent Simulation and Trial history through foreign-key cascades.

The database uses WAL mode and foreign-key enforcement. Rust is the only database owner; the Kotlin worker never opens SQLite. Trial summaries remain compact and paginated, while detailed result payloads are loaded only when a Trial is opened.

The application uses a new `volvelle-v2` data directory. Previous application data and backup formats are intentionally unsupported. Startup does not import or migrate old application data.

## Frontend data flow

TanStack Router loaders fetch the data required to enter a route. Route loaders use `queryClient.query` for both entity and list data, so the route is entered with the required data and an invalidated cache entry is refreshed before the route is accepted. Route components and nested breadcrumbs read those same cache entries with `useSuspenseQuery`. Optional sections use ordinary `useQuery`. Query options define the key and Rust command; components do not issue ad hoc command calls for data already represented by a query.

TanStack Query owns request state and caching. Cached data stays fresh until explicitly invalidated (`staleTime: Infinity`). Tauri command Promises are not cancellable, so query functions do not consume TanStack's `AbortSignal` or pretend that leaving a route cancels an invocation. Route navigation changes which data is observed; it does not cancel an already-submitted Rust command.

Mutations call the corresponding Rust command and invalidate the affected query keys. Rust emits database-change events after committed Simulation changes. The frontend maps those domain changes to query invalidation. When Simulation event listeners reconnect, the application invalidates Simulation queries once to reconcile changes that may have occurred while disconnected. Live progress is a separate event carrying current counters; it is not a second cache or data store.

Use normal TanStack Router and Query APIs. Route loaders should await required data, and route-level not-found handling should translate domain not-found errors into Router not-found results. Do not add fire-and-forget loader helpers, cache-shape repair, generic resource loading frameworks, or custom query cancellation wrappers.

## Simulation execution

Rust owns Simulation lifecycle and Trial scheduling. One Tokio semaphore admits Trial work, and one supervised, lazy Ludii JVM serves game inspection and Trial execution. The JVM heap is configured independently with `VOLVELLE_JVM_MAX_HEAP_MIB` (default `1536`, accepted range `512`–`65536`). Host CPU and memory information is telemetry only.

The scheduler derives pending work from durable Simulation and Trial rows, acquires a semaphore permit before dispatch, and persists each Trial result after execution. It never holds a SQLite transaction while Ludii runs. A Simulation's stored configuration is the execution snapshot; later workspace edits do not change it.

The Kotlin worker uses the JDK `CompletableFuture` and `ExecutorService` boundary required by LSP4J and synchronous Ludii execution. It does not schedule Trials, own concurrency policy, or introduce Kotlin coroutines.

## Startup and shutdown

Startup acquires single-instance ownership, applies a staged restore if present, opens the one database, applies its migration, initializes machine settings and the lazy JVM supervisor, and recovers interrupted Simulation work before starting the scheduler.

Shutdown stops the scheduler and its Trial work, shuts down the supervised JVM, and closes the database pool. Resource ownership follows this order; there is no cross-database shutdown coordination.

## Backups

A backup contains one SQLite snapshot, machine settings, and a manifest with migration versions and SHA-256 hashes. SQLite `VACUUM INTO` creates the database snapshot. Restore validates the database and settings, stages a replacement application-data directory, and restarts the application so installation occurs before SQLite opens. Backups are not encrypted; hashes detect accidental corruption, not malicious modification.

## Development transport

Native Tauri uses local IPC directly. The optional external-browser development mode uses the dev-invoke bridge and waits for its metadata-selected webview before mounting backend-dependent UI. This development-only transport does not alter native runtime behavior or use browser internet connectivity as a proxy for IPC readiness.
