# Architecture

This document describes the current implementation. Paths are relative to the repository root.

## Runtime and ownership

```mermaid
flowchart LR
    UI[React and TypeScript] -->|Tauri commands| APP[Rust application]
    APP <--> DB[(SQLite)]
    APP <-->|Content-Length JSON-RPC| SIDE[Shared Kotlin sidecar]
    APP <-->|One-trial JSON-RPC| WORKER[Dedicated JVM worker]
    SIDE --> LUDII[Ludii 1.3.14]
    WORKER --> LUDII
```

| Layer | Owns | Code |
|---|---|---|
| React/TypeScript | Routes, forms, rendering, UI state, query cache | `client/src/` |
| Rust/Tauri | Validation, domain rules, commands, persistence, scheduling, lifecycle, process supervision | `client/src-tauri/src/` |
| SQLite | Durable projects, prototypes, catalogues, variants, simulations, and trials | `client/src-tauri/migrations/` |
| Shared Kotlin process | Source inspection, compilation, agent discovery, diagnostic probes | `ludii-service/modules/` (`MainKt`) |
| Simulation JVM worker | Executes one trial per request | `ludii-service/modules/` (`SimulationWorkerMainKt`) |

Rust is authoritative for Volvelle state and workflow. Kotlin adapts Ludii; it does not create domain entities, schedule work, persist application data, or aggregate results.

## Domain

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
- A **simulation** snapshots the variant source, effective options, metadata, seed, trial count, and agent assignments. Trials execute sequentially under Rust coordination.

Rust validates names and notes by extended grapheme clusters. Project/prototype names are required and limited to 40 graphemes; variant names are optional with the same limit; notes allow 4,000 graphemes. Prototype source filenames are limited to 200 graphemes before normalization and 200 UTF-8 bytes afterward. Source text must be nonblank and is otherwise preserved exactly.

### Variant catalogue

The catalogue generator inspects a game once, creates Cartesian candidates and complete ruleset configurations, deduplicates requested settings, compiles each unique request, then deduplicates successful results by effective options. A variant can have multiple origins. Primary-origin order is default game, ruleset declaration/configuration order, then Cartesian-combination order. Default-game and ruleset origins contribute to initial activation; Cartesian origin alone does not.

A variant configuration fingerprint is a versioned SHA-256 digest of sorted, length-prefixed effective option strings. It excludes source text, requested options, annotations, metadata, and provenance. The fingerprint therefore identifies effective configuration, not the source file.

### Validation and persistence

Rust owns validation and uniqueness. Names are normalized to Unicode NFD, full case-folded, and normalized again for canonical uniqueness keys. SQLite foreign keys and indexes enforce ownership and uniqueness. Triggers protect immutable source, compiled variant data, provenance, and simulation configuration. Designer annotations and activation are stored separately from compiled variant identity. The schema is grouped by domain: `001_projects_and_prototypes.sql`, `002_variants.sql`, then `003_simulations.sql`. This is the active-development schema, not an upgrade path for existing local databases.

## Kotlin process boundary

Both processes use LSP4J JSON-RPC with Content-Length framing.

The shared sidecar exposes `ping`, `game.inspect`, and `game.compile`, plus four temporary `ludii.*` diagnostic methods retained from Phase 0. The dedicated worker exposes only `ping` and `simulation.executeTrial`.

Rust sends exact `.lud` source text, effective options, expected runtime versions, one trial number, seeds, turn cap, and agent assignments. Kotlin loads the game, resolves registered game-compatible agents, uses `Model.startNewStep`, and returns one structured result. It owns no queue or cancellation protocol. Cancel terminates only the dedicated worker; Stop waits for the current trial response and schedules no further trial.

The simulation JSON contract is strict and shared by Rust and Kotlin. It uses `numberOfPlayer`, `slotOfAgent`, `numberOfWinningPlayer`, `totalThinkingTimeInMilliseconds`, `mappingsOfPlayersToAgentsAtInitialization`, `mappingsOfPlayersToAgentsAtCompletion`, and `turnsOfPlayers`. Variant provenance uses `indexOfDeclaration`, `indexOfConfiguration`, and `indexOfCombination`; game metadata uses `countOfPlayers` and `countOfBoardSites`. Rust Serde DTOs reject unknown fields; Kotlin transport DTOs define only the current names and contract tests verify their serialized shape. Neither side declares legacy aliases. During active development, an incompatible local database is discarded and recreated from the current schema.

## Simulation lifecycle

Rust persists a simulation and preallocates its trials in one transaction. The coordinator starts a dedicated JVM worker, marks one trial running, derives child seeds, awaits one blocking RPC call through Tokio's blocking pool, validates and persists the result, then schedules the next trial.

Simulation states: `queued`, `running`, `pausing`, `paused`, `stopping`, `cancelling`, `completed`, `stopped`, `cancelled`, `failed`.

Trial states: `pending`, `running`, `completed`, `truncated`, `cancelled`, `failed`, `skipped`.

Pause takes effect between trials. Stop lets the current trial finish and skips pending trials. Cancel terminates the worker; a force-killed trial may have no partial result, but completed trials remain durable. A truncated trial has no winner or ranking and is excluded from outcome statistics.

The normal reproducibility policy is `bestEffort`: game-level child seeds are deterministic, but some built-in Ludii agents use random sources that cannot be seeded through the exposed API. A guaranteed run is deduplicated by configuration fingerprint and root seed, including against prior best-effort runs. Best-effort repetitions are allowed.

## Frontend and current limits

The frontend is feature-oriented: `projects/`, `prototypes/`, and `variants/`; shared controls, API utilities, query helpers, and collection infrastructure live in `client/src/shared/`. Feature folders own row data, columns, and domain filters. The shared DataTable owns TanStack state, search, sorting, pagination, controls, and responsive presentation; `DataTableOfEntities` composes the common Name/Notes columns for projects and prototypes. Variant-specific filtering and staged activation stay in the variants feature. Shared form fields own validation display, counters, and accessibility wiring, while feature forms own their interactions. The Overview remains a placeholder. Simulation domain commands exist, but there is no simulation creation or monitoring UI; game-filtered agent discovery also needs a dedicated read command for the form.

Other current limits: only one simulation worker runs globally; paused simulations retain their process/slot; arbitrary agent parameter maps and companion `.lud` assets are unsupported; only player-to-agent mappings at trial initialization and completion are recorded; force cancellation may lose the active trial trace; compound-move turn-cap semantics still need fixture coverage.

## Main code map

```text
client/src/features/                         React feature modules
client/src/shared/                            Shared UI and API infrastructure
client/src-tauri/src/features/                Rust domain modules
client/src-tauri/src/integrations/             Kotlin process and JSON-RPC adapters
client/src-tauri/src/infrastructure/           SQLite initialization and logging
client/src-tauri/migrations/                   001 projects/prototypes, 002 variants, 003 simulations
ludii-service/modules/transport/               Kotlin JSON-RPC contracts
ludii-service/modules/service/                 Ludii adapters and trial executor
ludii-service/modules/app/                     Shared and worker entry points
```
