# Architecture

## Product boundaries

Volvelle is a modular desktop monolith organized around the work users perform:

- **Projects** organize design work and related resources.
- **Games / Prototypes** import, inspect, and manage Ludii definitions.
- **Configurations / Variants** represent concrete option selections and settings.
- **Agents** expose available Ludii agents and their configurable parameters.
- **Simulations** freeze a game configuration, assignments, execution parameters, and requested Trial count.
- **Execution** schedules independent Trials, reports progress, and handles pause, cancellation, failure, shutdown, and recovery.
- **Results** provide paginated compact Trial summaries and detailed individual Trial results.
- **Machine and settings** report effective hardware information and expose genuine runtime settings, including an optional lower concurrency preference.

These are ownership boundaries, not a requirement for one abstraction, repository, DTO, mapper, and service per operation.

## Technology and ownership

| Area | Responsibility |
|---|---|
| Tauri 2 | Desktop lifecycle, single-instance ownership, native dialogs, commands/events, and worker-process supervision |
| React 19 + TypeScript | UI, route composition, and transient editor state |
| TanStack Router | Route organization |
| TanStack Query | Loading, caching, mutations, and invalidation for Rust-owned data |
| Rust + Tokio | Domain/application operations, persistence ownership, execution coordination, cancellation, and process supervision |
| SQLx + SQLite | Asynchronous persistence and migrations |
| Kotlin/JVM + Ludii | Thin adapter for inspection, compilation, agent discovery, and an individual Trial |
| JSON-RPC over stdio | Small typed worker request/response contract |
| Serialization | Rust uses Serde. Kotlin uses the Gson builder exposed by LSP4J's JSON-RPC launcher. |
| tracing | Structured lifecycle and failure diagnostics |

Do not introduce Redux, Zustand, an ORM, a custom event bus, a custom queue framework, PostgreSQL, an HTTP worker server, or additional module layers without a concrete requirement. Prefer existing Tokio, Tauri, React, TanStack Query, Serde, and the serialization API already provided by the selected RPC transport.

## Machine resource policy

Use `std::thread::available_parallelism()` as the execution concurrency ceiling and `sysinfo` for host hardware information and informational CPU/memory telemetry. If `sysinfo` cannot initialize, hardware and telemetry measurements are unavailable (`null` in the API), not zero; process-available parallelism remains available independently. The application uses `u32` as its Trial-slot capacity representation and converts to `usize` only at the Tokio semaphore boundary. Do not maintain a separate cgroup parser, memory-pressure admission controller, per-Trial memory estimate, or runtime memory reservation.

The supervised Ludii JVM has one bounded Java heap. `VOLVELLE_JVM_MAX_HEAP_MIB` configures its maximum heap in MiB (default `1536`, accepted range `512`–`65536`). This bounds the Java heap, not total process resident memory: native allocations, thread stacks, and other process memory remain outside `-Xmx`. Host memory readings are informational and do not resize or gate Trial concurrency.

## Repository structure

The Kotlin code is one Gradle application module, `ludii-service/ludii-worker`. It keeps the Ludii adapter, JSON-RPC contract, and process entry point together. Tests and game fixtures live in the module's test source set. The previous `transport`, `service`, `runtime`, `diagnostics`, and `test-fixtures` production Gradle modules were collapsed.

Rust remains a feature-oriented desktop monolith. Domain rules belong with the relevant feature; application operations coordinate behavior; infrastructure contains concrete SQL, filesystem, process, and IPC implementations. Do not add forwarding interfaces or duplicate boundary models when there is only one implementation and no meaningful validation or representation change. A thin CRUD operation layer is still appropriate when it gives a feature a consistent public entry point, keeps command handlers small, or makes workspace operations read uniformly across Projects and Prototypes. Do not remove such a layer solely because it forwards a call; remove it only when it obscures ownership or duplicates behavior without improving the feature's structure.

## Persistence target

The approved persistence design uses two SQLite databases in WAL mode:

### `workspace.sqlite3`

Projects, imported game definitions and Prototypes, inspection metadata, Configurations/Variants, preferences, and other stable design-time data belong here. Normal Simulation execution does not write to this database.

### `simulation-runs.sqlite3`

Simulation lifecycle, immutable execution snapshots, requested Trial counts, compact Trial rows, and detailed Trial result payloads belong here. Store the complete result in a separate payload table keyed by Trial ID. Simulation history reads only compact columns and is paginated; opening one Trial fetches its full payload.

The Simulation snapshot must be self-contained. After creation, execution must not read mutable workspace rows, and later Prototype/Variant edits must not change an existing Simulation. The two files have no cross-database foreign keys or distributed transactions. Rust owns both databases; the worker never opens them.

The repository implements this split with independent SQLx migration sets. A Simulation is validated against workspace data, then stored with a self-contained snapshot in the execution database. Execution does not reread mutable workspace rows. Trial history reads compact, paginated rows; full result JSON is stored in `trial_result_payloads` and fetched only for an individual Trial. Summary and player-outcome views are calculated with SQL aggregates. The previous single-database migration is deleted and replaced by two initial schemas. New data lives under Tauri application data in `volvelle-v1/`; the old `volvelle.sqlite3` and settings remain untouched and are not automatically migrated.

Volvelle acquires Tauri's single-instance plugin before registering other plugins or opening application data. A second launch is forwarded to the existing window rather than opening a second set of SQLite pools. The existing in-process `workspace_execution_lock` remains responsible for serializing Simulation snapshot creation, cross-database deletion, and backup snapshots; it is not a substitute for process ownership.

## Execution target

Rust is the sole authority for Simulation scheduling and Trial-slot admission. The intended coordinator contains one durable pending-work source, one Tokio Semaphore, one supervised Ludii worker, a small record of currently running Trial tasks, and one completion-persistence path. It persists each Trial as it finishes and never holds a database transaction or connection while Ludii executes.

The maximum concurrency is based on process-available CPU parallelism and an optional user preference that can only lower that maximum. The application starts one supervised JVM with a bounded Java heap; it does not estimate per-Trial memory, reserve a notional process-memory envelope, or adapt the scheduler from system-memory samples. CPU utilization, system memory, and Trial latency are informational telemetry, not automatic performance-control inputs. Do not use benchmark catalogues, game/agent identity, or per-workload calibration to make admission decisions.

The Kotlin worker handles an individual Trial and returns its result. It does not allocate execution slots or maintain a second admission policy. It must not access either database. Its request/response methods, framing, serialization boundary, and DTO grouping are documented in [`worker-protocol.md`](../ludii-service/docs/worker-protocol.md).

The coordinator derives pending work from durable Simulation/Trial status, admits work through one Tokio Semaphore, supervises one worker process, and persists each completed Trial through one execution-database path. The former Simulation execution-lease table and slot-index allocator are gone. A compact Trial-attempt record remains to fence stale worker responses and identify Trials interrupted by a process crash; it is recovery state, not a second scheduler or slot allocator.

## UI data and progress

Durable data is requested through Tauri commands and cached by TanStack Query. Application operations invalidate only affected query keys. Live execution progress is emitted as compact events, coalesced while work is active; events must not carry full result payloads. Cached progress counters are updated only when their values change. A meaningful Trial-status change refreshes only loaded history pages that contain running Trials and the first loaded page containing pending Trials. The terminal cancelled/failed/completed progress event refreshes every loaded page once because cancellation/failure may skip all remaining pending Trials; an already-fetching history query is reconciled through TanStack Query instead of racing manual page updates. Inactive history queries are marked stale without a background fetch. Full infinite-query history refreshes remain reserved for durable lifecycle/data-change events and these terminal/busy-query correctness cases. Summary/player aggregates are recalculated only when terminal Trial counts change, coalesced with progress updates. Each completed Trial is persisted immediately. Fetch the detailed payload only when an individual Trial is opened.

Trial history is paginated and initially displayed in ascending Trial-number order, matching FIFO execution. Search and status filters operate on the pages currently loaded in the UI; users load additional pages to include more records. This is an explicit UI-side filtering boundary, not a claim that the entire Simulation history has been searched.

The generic SQLite filesystem watcher has been removed. The application owns all database writes, so its own commits do not need to be rediscovered by watching WAL/database files. Keep explicit simulation-scoped events and coordinator-local queue/lifecycle notifications. If independent external writers are introduced later, add a narrowly scoped external-change mechanism with explicit ownership.

## Headless development transport

Native Tauri runs use the WebView's normal local IPC and do not depend on browser connectivity. When the frontend is opened in an external browser during development, the dev-invoke HTTP bridge is a separate transport lifecycle: the frontend waits for `GET /metadata` and verifies that the metadata-selected webview exists before mounting the router or global Simulation event provider. This matters because the plugin can start its HTTP listener before the host webview exists. The frontend periodically checks the same readiness contract, unmounts backend-dependent consumers while the bridge is unavailable, and reconnects with bounded exponential backoff. The Simulation event provider registers its progress and data-change listeners as one lifecycle operation; partial registration is cleaned up, registration failures are retried, and successful registration reconciles all Simulation data scopes to cover commits made while disconnected. This development-only lifecycle does not change native Tauri IPC or use browser online status as a proxy for local IPC readiness.

## Backup and restoration

The Settings page provides user-selected backup and restore operations. A backup is a new directory containing `manifest.json`, `workspace.sqlite3`, `simulation-runs.sqlite3`, and `machine-settings.json`. SQLx executes SQLite `VACUUM INTO` for each live database, so each file is a consistent SQLite snapshot that includes committed WAL content; no live database file is copied directly. Both database snapshots are taken while holding the existing workspace/execution coordination lock, preventing Simulation creation or destructive cleanup from crossing the backup boundary. The manifest records the format/application version, successful migration versions, file sizes, and SHA-256 hashes. Backups are not encrypted; hashes detect accidental corruption, not malicious modification.

Restore validates the manifest and hashes, machine settings, SQLite `integrity_check`, database ownership, and schema versions before staging anything. It then copies the validated backup into the application's data directory and restarts the app. Startup applies staged files before opening either SQLite pool. A small rollback directory with a prepared marker makes installation restartable if the process is interrupted; the staged backup is retained until both installed databases and settings pass validation. On startup, the existing interrupted-Trial recovery policy reconciles execution that was in progress when the restore was requested. Restore intentionally requires the same database schema version; it is not a migration mechanism.

## Tests and performance work

Test domain rules, real SQLite transactions and read paths, the pinned Ludii adapter, execution lifecycle and restart recovery, important frontend workflows, and a small number of end-to-end paths. Prefer product behavior and data-integrity boundaries over private helper structure or duplicated validation.

Performance campaigns and benchmarks belong in a separate tooling project. They are not production dependencies or runtime admission policy. Do not use their results to define, inform, revise, or calibrate a concurrency default or limit; the ceiling is based only on process-available CPU parallelism and the explicit user preference. The engine must not read benchmark metadata at runtime.
