# Architecture

This document describes the implementation in the repository, not an aspirational target architecture. Paths are relative to the repository root.

## System overview

Volvelle is a local desktop application with four main runtime parts:

```mermaid
flowchart LR
    UI[React and TypeScript UI] -->|Tauri commands| RUST[Rust application backend]
    RUST <--> DB[(SQLite database)]
    RUST <-->|Content-Length JSON-RPC| KOTLIN[Kotlin sidecar]
    KOTLIN --> LUDII[Ludii 1.3.14]
```

Ownership is deliberately split:

| Part | Responsibility | Primary location |
|---|---|---|
| React client | Routes, pages, forms, local UI state, rendering, query-cache coordination | `client/src/` |
| Rust/Tauri | Commands, authoritative validation, domain entities, catalogue generation, persistence, sidecar lifecycle | `client/src-tauri/src/` |
| SQLite | Durable Projects, Prototypes, Variant catalogues, and the Phase 1 Simulation/Trial domain | Tauri application-data directory; schema in `client/src-tauri/migrations/` |
| Kotlin sidecar | Ludii source loading, inspection, single-configuration compilation, and temporary Phase 0 diagnostics | `ludii-service/modules/` |
| Ludii | Interpretation and compilation of `.lud` game descriptions | Local `Ludii-1.3.14.jar` dependency |

Rust is the sole owner of Volvelle's domain model and application workflow. Kotlin is an execution adapter for Ludii; it is not a second Volvelle backend. In particular, Kotlin does not create Volvelle Variants, decide their identity, deduplicate configurations, assign provenance, or persist application data.

## Frontend

The frontend uses React 19 and TypeScript. Vite Plus provides the development/build/test toolchain; Tailwind CSS 4 provides styling. TanStack Router owns navigation and route search state, TanStack Query owns server-state caching, TanStack Form owns form state, and TanStack Table powers collections. Zod validates command responses at the frontend boundary.

Code is organized by feature:

- `client/src/features/projects/` owns Project pages, forms, tables, and API hooks.
- `client/src/features/prototypes/` owns Prototype pages, forms, source-file import, and API hooks.
- `client/src/features/variants/` owns Variant tables, detail/edit pages, annotation forms, workspace state, and API hooks.
- `client/src/shared/` owns reusable UI, forms, data-table infrastructure, API execution, query helpers, route helpers, and utilities.
- `client/src/routes/` contains the file-based route tree.

Project collection search is URL-backed and filtered client-side. The Prototype detail route stores its selected `overview` or `variants` tab in route search state and remembers the last selected tab. The Variant Included/Manage workspace state is owned by the parent Prototype route so staged activation choices and the selected workspace view survive navigation to a Variant detail page and back.

All collection tables use the shared DataTable engine under `client/src/shared/components/collections/data-table/`. The shared engine owns sorting, pagination, column filters, search state, toolbar composition, and responsive table presentation. Feature code supplies row data, columns, domain-specific filters, and mobile-row renderers. `DataTableOfEntities` is a thin adapter for entity tables that share Name/Notes columns.

The Overview page currently renders placeholder text. Settings currently expose Light, Dark, and System appearance modes, stored in browser local storage.

## Rust/Tauri backend

The Rust backend is a feature-oriented modular monolith:

```text
client/src-tauri/src/
├── app/                  # Tauri setup, managed state, command registration
├── features/
│   ├── projects/         # Project domain, commands, operations, persistence
│   ├── prototypes/       # Prototype domain, commands, operations, persistence
│   ├── variants/         # Variant domain, catalogue generation, commands, persistence
│   └── simulations/      # Simulation/Trial domain, validation, operations, persistence
├── infrastructure/      # SQLite connection/migrations and logging
├── integrations/
│   ├── ludii.rs          # Shared JVM process, JSON-RPC transport, inspect/compile adapter
│   └── ludii_simulation.rs # Typed one-Trial request/response contract
└── shared/              # IDs, text rules, canonical names, shared messages
```

Each feature owns its models, validation/rules, errors, DTOs, operations, and persistence. Prototype creation orchestrates Variant catalogue generation. The Variant feature owns the generator because Variant identity, provenance, and catalogue invariants are Variant-domain concerns.

Tauri commands are registered and exported through Specta. The generated TypeScript command/type/rule/name/error files live under `client/src/shared/api/generated/{projects,prototypes,variants}/`. They are build artifacts of the Rust contracts and must be regenerated, not hand-edited.

The Rust sidecar adapter implements `ServiceForLudiiGame` with typed `game.inspect` and `game.compile` requests. Its `rpc-io` calls are blocking, so the Prototype creation operation runs the catalogue generator inside Tauri's blocking thread pool via `spawn_blocking`.

## Kotlin sidecar

The Gradle build has three modules:

| Module | Responsibility |
|---|---|
| `:app` | JVM executable and dependency composition; entry point `com.gabdumal.volvelle.app.MainKt` |
| `:transport` | Public JSON-RPC interfaces and serializable request/response DTOs |
| `:service` | Request handlers and the adapter to Ludii APIs |

The service composition root is `modules/app/.../ServiceApplication.kt`. The `:service` module keeps Ludii calls under `service/ludii/`, including source loading, option/ruleset inspection, metadata extraction, and configuration compilation.

The current public RPC methods are:

| Method | Request | Result |
|---|---|---|
| `ping` | Empty | Health response (`pong`) |
| `game.inspect` | `contentOfSource` | Game metadata, default options in effect, option categories/choices, rulesets, and expanded ruleset configurations |
| `game.compile` | `contentOfSource`, `settingsOfOptions` | One candidate's success, echoed request options, options in effect, game metadata, and diagnostics |
| `ludii.capabilities` | Empty | Temporary Phase 0 runtime/API and RNG inventory |
| `ludii.probeSimulation` | `contentOfSource`, `seed`, optional `maxActions` | Temporary seeded playout, Trial result, move-trace, player-agent mapping, serialization, and timing probe |
| `ludii.agentsForGame` | `contentOfSource` | Temporary game-filtered built-in AI catalogue and seedability classification |
| `ludii.probeAgentControls` | `contentOfSource`, `seed` | Temporary agent-limit forwarding and cooperative-interruption probe |

The four `ludii.*` operations are temporary Phase 0 diagnostics, not a production Simulation API. Their tested behavior and request/response details are consolidated in the [Phase 0 capability report](../ludii-service/docs/phase-0-capability-probe.md). A Phase 1 typed Rust contract for one-Trial execution is in `integrations/ludii_simulation.rs`; the Kotlin production handler and dedicated worker process are not implemented yet. The contract has one `simulation.executeTrial` operation. Rust awaits the blocking sidecar call through `execute_ludii_trial_on_blocking_pool()` (`tokio::task::spawn_blocking`), so a Trial never blocks a Tokio runtime thread. Stop is coordinated by Rust between Trial requests; forceful Cancel terminates only the dedicated Simulation worker process and is not sent as a Kotlin lifecycle RPC. The worker supervisor itself remains future Phase 1 work.

The wire protocol uses LSP4J JSON-RPC with Content-Length framing over the process's stdin/stdout. Kotlin captures the protocol output stream and redirects ordinary `System.out` output to stderr. stdout must remain protocol-only. Rust reads stderr for logs and diagnostics.

The service uses a single-thread executor for Ludii inspection and compilation because safe concurrent access to Ludii internals has not been established. Rust also compiles candidates sequentially. A Rust-side RPC request timeout is currently 30 seconds.

## Process lifecycle and packaging

Tauri starts the Kotlin process once during application setup and manages it for the desktop application's lifetime. It resolves Java from `JAVA_HOME` and then `PATH` (with `/usr/bin/java` also considered on macOS), executes `java -version`, and requires Java 25 or newer. The sidecar is launched with a wildcard classpath over the staged `lib/` directory and the main class `com.gabdumal.volvelle.app.MainKt`.

`client/prepare-ludii-service.sh` builds the Gradle `:app:installDist` distribution, verifies that `Ludii-1.3.14.jar` is present, recreates `client/src-tauri/resources/ludii-service/lib/`, and copies the runtime JARs there. Tauri bundles that resource directory. If the service cannot start, Rust retains an `Unavailable` runtime state and logs the reason; Project operations remain separate from Ludii-dependent Prototype creation.

## Source and RPC boundary

Rust sends Prototype source text as `contentOfSource`. For each inspection or compile request, Kotlin writes that exact text as UTF-8 to a uniquely created temporary directory and a controlled `prototype.lud` file, passes the file to Ludii's file-based loader, and removes the temporary directory afterward.

The current protocol transfers only the `.lud` text. It does not transfer a source filename as a path, a directory tree, images, or other companion resources referenced by relative paths. A description that depends on adjacent assets is therefore not supported by the current import contract.

`game.inspect` loads the source without overrides. It reports the options Ludii has in effect for that default-loaded game, option-category declaration order and choice metadata, and every ruleset declaration with its raw and completed configurations. `game.compile` loads exactly one requested selection list. An empty list is valid. It reports both `optionsOfRequest` and `optionsInEffect`; a requested selection that Ludii does not apply is returned as a failed compilation with `OPTIONS_NOT_IN_EFFECT`.

Expected candidate compilation failures are normal RPC results and do not terminate the sidecar. Invalid request shapes are JSON-RPC `InvalidParams` errors. Inspection load errors are protocol errors with stable error data codes such as `GAME_LOAD_FAILED`. Kotlin catches ordinary `Exception` values from Ludii at the adapter boundary and preserves the cause; JVM `Error` values are not converted into candidate failures.

## Persistence

The database file is `volvelle.sqlite3` in Tauri's application-data directory. The connection enables SQLite foreign keys and WAL journaling, uses a five-second busy timeout, and configures a pool with up to five connections. `trusted_schema` is disabled for each pool connection.

Migrations are in `client/src-tauri/migrations/`. `0001_initial_schema.sql` defines Projects, Prototypes, and Variant catalogues. `0002_simulations.sql` adds the Phase 1 Simulation and Trial tables, immutable-configuration/identity triggers, a trigger enforcing the guaranteed-run duplicate policy (including previous best-effort runs), a partial unique index for guaranteed rows, and a partial unique index allowing at most one running Trial per Simulation. See [Domain model](domain-model.md) and the [Simulation brief](../.agents/SIMULATION_FEATURE_BRIEF.md).

Simulation rows retain a JSON configuration snapshot, its versioned execution fingerprint, root seed, reproducibility classification, name/notes, and lifecycle timestamps. Trial rows retain explicit execution state, termination reason, optional result JSON, and failure detail. The Simulation feature currently exposes internal Rust operations; Tauri commands and frontend bindings are still future work.

## Simulation boundary: Phase 1 foundation versus production work

- Rust has an initial Simulation/Trial domain, validation, persistence operations, lifecycle transitions, result states, and a typed one-Trial RPC contract. The contract exposes only `simulation.executeTrial`; worker termination remains a Rust process-supervision responsibility.
- The Kotlin production single-Trial executor, Rust async coordinator, dedicated Simulation worker process, Tauri commands, application-level Agent discovery integration, aggregation, and Simulation UI are not implemented yet.
- Kotlin Phase 0 diagnostics remain temporary and must not become the production job scheduler.
- External companion assets for `.lud` source are not included in source transfer; current execution identity hashes the exact `.lud` text plus effective Variant settings.
- Catalogue generation has no application-level candidate limit, progress stream, or cancellation command. It checks integer overflow and allocation reservation failures, but those checks do not establish a practical upper bound for large Cartesian spaces.
