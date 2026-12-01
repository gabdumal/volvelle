# Architecture

This document describes the implementation in the repository, not an aspirational target architecture. Paths are relative to the repository root.

## System overview

Volvelle is a local desktop application with separate inspection and simulation execution processes:

```mermaid
flowchart LR
    UI[React and TypeScript UI] -->|Tauri commands| RUST[Rust application backend]
    RUST <--> DB[(SQLite database)]
    RUST <-->|Content-Length JSON-RPC| SIDECAR[Shared Kotlin sidecar]
    RUST <-->|One-Trial JSON-RPC| WORKER[Dedicated simulation JVM worker]
    SIDECAR --> LUDII[Ludii 1.3.14]
    WORKER --> LUDII
```

Ownership is deliberately split:

| Part | Responsibility | Primary location |
|---|---|---|
| React client | Routes, pages, forms, local UI state, rendering, query-cache coordination | `client/src/` |
| Rust/Tauri | Commands, authoritative validation, domain entities, persistence, simulation scheduling/lifecycle, process supervision | `client/src-tauri/src/` |
| SQLite | Durable projects, prototypes, variant catalogues, simulations, and trials | Tauri application-data directory; schema in `client/src-tauri/migrations/` |
| Shared Kotlin sidecar | Ludii source loading, inspection, single-configuration compilation, Phase 0 diagnostics, game-filtered agent discovery | `ludii-service/modules/` (`MainKt`) |
| Simulation JVM worker | Execute exactly one trial per JSON-RPC request; no application queue or persistence | `ludii-service/modules/` (`SimulationWorkerMainKt`) |
| Ludii | Interpretation and execution of `.lud` game descriptions | Local `Ludii-1.3.14.jar` dependency |

Rust is the sole owner of Volvelle's domain model and application workflow. Kotlin is a narrow Ludii adapter. It does not create variants, decide identity, deduplicate configurations, persist application data, schedule simulations, or aggregate trial outcomes.

## Frontend

The frontend uses React 19 and TypeScript. Vite Plus provides the development/build/test toolchain; Tailwind CSS 4 provides styling. TanStack Router owns navigation and route search state, TanStack Query owns server-state caching, TanStack Form owns form state, and TanStack Table powers collections. Zod validates command responses at the frontend boundary.

Code is organized by feature:

- `client/src/features/projects/` owns project pages, forms, tables, and API hooks.
- `client/src/features/prototypes/` owns prototype pages, forms, source-file import, and API hooks.
- `client/src/features/variants/` owns variant tables, detail/edit pages, annotation forms, workspace state, and API hooks.
- `client/src/shared/` owns reusable UI, forms, data-table infrastructure, API execution, query helpers, route helpers, and utilities.
- `client/src/routes/` contains the file-based route tree.

The Overview page currently renders placeholder text. No simulation creation or monitoring UI has been implemented. The Tauri command boundary is registered, but the frontend still needs a read command for game-filtered agent discovery before it can build the creation form. See the [Phase 2 → Phase 3 handoff](phase-2-to-phase-3-handoff.md).

## Rust/Tauri backend

The Rust backend is a feature-oriented modular monolith:

```text
client/src-tauri/src/
├── app/                  # Tauri setup, managed state, command registration, Specta export
├── features/
│   ├── projects/         # Project domain, commands, operations, persistence
│   ├── prototypes/       # Prototype domain, commands, operations, persistence
│   ├── variants/         # Variant domain, catalogue generation, commands
│   └── simulations/      # Simulation/Trial domain, DTOs, commands, coordinator, persistence
├── infrastructure/      # SQLite connection/migrations and logging
├── integrations/
│   ├── ludii.rs          # Shared and dedicated JVM process management, JSON-RPC transport
│   └── ludii_simulation.rs # Typed one-Trial request/response and async blocking-pool bridge
└── shared/               # IDs, text rules, canonical names, shared messages
```

The simulation command boundary is registered and exported through Specta. It currently exposes ten commands: creation, retrieval, listing by variant, trial listing, summary retrieval, and Start/Pause/Resume/Stop/Cancel. The Rust binding-export test verifies the simulation output in a temporary directory. The current source archive does not contain `client/src/shared/api/generated/simulations/`; generate it using the normal Tauri dev/build workflow or the `export_bindings` binary before adding frontend imports. Generated files must never be hand-edited. There is not yet a Tauri command to retrieve the agent catalogue before creation; current creation internally performs trusted agent discovery.

The Rust `CoordinatorOfSimulations` owns the async execution loop. It persists a trial as running before dispatch, awaits one blocking RPC call through Tokio's `spawn_blocking`, validates/persists the returned result, and schedules the next trial. The current global semaphore permits one active simulation worker until Ludii concurrency and memory behavior are verified. A paused simulation retains its worker process and global slot. Trial progress is durable and can be polled through `get_simulation_summary`; Kotlin does not stream business-level lifecycle notifications. The current code has unit/domain coverage, but the full Tauri → dedicated worker → SQLite process path remains an integration acceptance task.

The shared sidecar's `rpc-io` calls are blocking. Prototype catalogue generation executes in Tauri's blocking thread pool. Simulation requests use a longer worker-specific timeout and are likewise awaited away from Tokio runtime threads.

## Kotlin processes

The Gradle build has three modules:

| Module | Responsibility |
|---|---|
| `:app` | JVM executable and dependency composition; shared `MainKt` and isolated `SimulationWorkerMainKt` entry points |
| `:transport` | Public JSON-RPC interfaces and request/response DTOs |
| `:service` | Request handlers, source loader, probes, and Ludii execution adapter |

### Shared sidecar (`MainKt`)

The shared process serves:

- `ping`
- `game.inspect`
- `game.compile`
- `ludii.capabilities`
- `ludii.probeSimulation`
- `ludii.agentsForGame`
- `ludii.probeAgentControls`

The four `ludii.*` methods are temporary Phase 0 diagnostics, not the production simulation API. Their findings are consolidated in the [Phase 0 capability report](../ludii-service/docs/phase-0-capability-probe.md). The shared process remains responsible for inspection, compilation, and trusted game-filtered agent discovery. It is not killed when a simulation is cancelled.

### Dedicated simulation worker (`SimulationWorkerMainKt`)

A separate JVM process is started for an active simulation. It exposes only:

- `ping`
- `simulation.executeTrial`

The single request contains the immutable `.lud` source, effective option settings, expected runtime versions, trial number, deterministic seed fields, turn cap, and per-player agent assignments/settings. Kotlin loads the game, resolves registered agents through Ludii's `AIRegistry`, executes one trial with `Model.startNewStep`, and returns a structured result. It does not own a simulation queue, trial persistence, Pause/Stop/Cancel policy, retry decisions, or aggregates.

The executor records natural completion versus max-turn truncation, native rankings, setup/playout move counts, initial/final player-to-agent mappings, per-agent decision timing, per-player decision turns, and versioned move serialization. The execution adapter applies supported time/iteration/depth limits and leniency. Arbitrary non-empty agent parameter maps are currently rejected.

The RPC call can last much longer than an inspection/compile request; worker requests use a separate 24-hour upper timeout. A forceful Cancel terminates only that simulation's JVM process. Stop does not terminate the worker: Rust waits for the active trial response and then stops before scheduling another trial.

## Process lifecycle and packaging

Tauri starts the shared Kotlin process during application setup. It resolves Java from `JAVA_HOME` and then `PATH`, executes `java -version`, and requires Java 25 or newer. It resolves the staged `lib/` directory and launches `com.gabdumal.volvelle.app.MainKt`.

When a simulation is started, Rust starts a separate process with the same classpath and main class `com.gabdumal.volvelle.app.SimulationWorkerMainKt`. The child is placed in its own process group and configured to be killed on drop. The shared process remains alive through worker cancellation.

`client/prepare-ludii-service.sh` builds the Gradle `:app:installDist` distribution, verifies that `Ludii-1.3.14.jar` is present, recreates `client/src-tauri/resources/ludii-service/lib/`, and copies runtime JARs there. Tauri bundles that resource directory. The local Ludii JAR is intentionally excluded from source-only ZIPs and must be restored at `ludii-service/modules/service/libs/Ludii-1.3.14.jar` before building the Gradle distribution.

## Source and RPC boundary

Rust sends prototype and simulation source as `contentOfSource`, not an arbitrary filesystem path. Kotlin writes the exact text as UTF-8 into a uniquely created temporary directory and a controlled `.lud` file, passes it to Ludii's file-based loader, and removes the temporary directory after execution.

Only `.lud` source text and effective variant option settings are currently transferred. The protocol does not transfer relative images or other companion resources. Such assets are not yet included in execution identity; exact-data duplicate guarantees apply to the source and effective configuration available to Volvelle, not missing external files.

## Persistence and simulation semantics

The database file is `volvelle.sqlite3` in Tauri's application-data directory. The connection enables SQLite foreign keys and WAL journaling, uses a five-second busy timeout, and configures a pool with up to five connections. `trusted_schema` is disabled for each pool connection.

Migrations are in `client/src-tauri/migrations/`. `0001_initial_schema.sql` defines projects, prototypes, and variant catalogues. `0002_simulations.sql` adds simulation and trial tables, immutable-configuration/identity triggers, an atomic duplicate-policy trigger (including previous best-effort runs), a guaranteed-run unique index, and a one-running-trial-per-simulation index.

The policy is best-effort reproducibility. A new guaranteed simulation is rejected if the same execution identity and root seed were used previously by either a guaranteed or best-effort simulation. Best-effort repetitions are allowed. The seed is persisted and deterministic child seeds are derived by trial number and purpose; agents with unseeded internal randomness remain best-effort.

Simulation states are `queued`, `running`, `pausing`, `paused`, `stopping`, `cancelling`, `completed`, `stopped`, `cancelled`, and `failed`. Trial states are `pending`, `running`, `completed`, `truncated`, `cancelled`, `failed`, and `skipped`. Stop finishes the current trial; Cancel kills the dedicated worker; Pause takes effect between trials. A truncated trial has no winner/ranking and is excluded from outcome statistics. Completed trial rankings are preserved as player-indexed Ludii values, including fractional shared ranks.

See [simulation implementation status](simulations-implementation-status.md), the [simulation feature brief](../.agents/SIMULATION_FEATURE_BRIEF.md), and the [domain model](domain-model.md).

## Other known constraints

- No simulation frontend exists yet.
- Current executor records initial/final player-to-agent mapping, not every mapping change during the trial. Agent-level move attribution after a swap is not available.
- A paused simulation currently retains its worker process and the single global worker slot until resumed, stopped, or cancelled.
- A force-killed trial may have no partial result/trace; prior completed trials remain durable.
- Arbitrary agent parameters and `.lud` companion assets are not yet supported.
- Variant catalogue generation still lacks a practical candidate ceiling, progress stream, and cancellation command.
