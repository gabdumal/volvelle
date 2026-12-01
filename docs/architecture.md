# Architecture and implementation status

This document describes the current implementation and the Ludii behavior that constrains it. Paths are relative to the repository root.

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
| Kotlin sidecar | Source inspection, compilation, production agent discovery | `ludii-service/modules/sidecar/` (`com.gabdumal.volvelle.sidecar.MainKt`) |
| Simulation JVM worker | Executes one trial per request | `ludii-service/modules/simulation-worker/` (`com.gabdumal.volvelle.simulation.worker.MainKt`) |

Rust is authoritative for Volvelle state and workflow. Kotlin adapts Ludii; it does not create domain entities, schedule work, persist application data, or aggregate results.

## Domain model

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

Rust owns validation and uniqueness. Names are normalized to Unicode NFD, full case-folded, and normalized again for canonical uniqueness keys. SQLite foreign keys and indexes enforce ownership and uniqueness. Triggers protect immutable source, compiled variant data, provenance, and simulation configuration. Designer annotations and activation are stored separately from compiled variant identity.

The active-development schema is grouped into three feature migrations: `001_projects_and_prototypes.sql`, `002_variants.sql`, and `003_simulations.sql`. These files define the current local schema, not an upgrade path for existing pre-release databases. See the [development guide](development.md) for reset instructions.

## Kotlin process boundary

Both Kotlin processes use LSP4J JSON-RPC with Content-Length framing.

The production sidecar exposes `ping`, `game.inspect`, `game.compile`, and `ludii.agentsForGame`. The dedicated worker exposes only `ping` and `simulation.executeTrial`. Phase 0 capability probes are isolated in the `:diagnostics` Gradle module; they are not wired into either production process and have no production RPC endpoints.

Rust sends exact `.lud` source text, effective options, expected runtime versions, one trial number, seeds, turn cap, and agent assignments. Kotlin loads the game, resolves registered game-compatible agents, uses `Model.startNewStep`, and returns one structured result. It owns no queue or cancellation protocol. Cancel terminates only the dedicated worker; Stop waits for the current trial response and schedules no further trial.

The simulation JSON contract is strict and shared by Rust and Kotlin. It uses `numberOfPlayer`, `slotOfAgent`, `numberOfWinningPlayer`, `totalThinkingTimeInMilliseconds`, `mappingsOfPlayersToAgentsAtInitialization`, `mappingsOfPlayersToAgentsAtCompletion`, and `turnsOfPlayers`. Variant provenance uses `indexOfDeclaration`, `indexOfConfiguration`, and `indexOfCombination`; game metadata uses `countOfPlayers` and `countOfBoardSites`. Rust Serde DTOs reject unknown fields; Kotlin transport DTOs define only the current names and contract tests verify their serialized shape. Neither side declares legacy aliases.

## Simulation lifecycle

Rust persists a simulation and preallocates its trials in one transaction. The coordinator starts a dedicated JVM worker, marks one trial running, derives child seeds, awaits one blocking RPC call through Tokio's blocking pool, validates and persists the result, then schedules the next trial.

Simulation states: `queued`, `running`, `pausing`, `paused`, `stopping`, `cancelling`, `completed`, `stopped`, `cancelled`, `failed`.

Trial states: `pending`, `running`, `completed`, `truncated`, `cancelled`, `failed`, `skipped`.

Pause takes effect between trials. Stop lets the current trial finish and skips pending trials. Cancel terminates the worker; a force-killed trial may have no partial result, but completed trials remain durable. A truncated trial has no winner or ranking and is excluded from outcome statistics.

The normal reproducibility policy is `bestEffort`: game-level child seeds are deterministic, but some built-in Ludii agents use random sources that cannot be seeded through the exposed API. A guaranteed run is deduplicated by configuration fingerprint and root seed, including against prior best-effort runs. Best-effort repetitions are allowed.

## Ludii 1.3.14 behavior and constraints

The following findings come from runtime probes against the local Ludii 1.3.14 JAR and inspection of its matching source archive. They describe tested behavior, not guarantees for every game or agent.

### Fixtures and game behavior

| Game | Tested behavior | Finding |
|---|---|---|
| Tic-Tac-Toe | Alternating, deterministic | Same-seed controlled-agent and uniform-fallback traces replayed. |
| Gavalata | Stochastic, four players | Same-seed traces replayed; the tested different seed changed the trace. |
| Minesweeper | Randomized setup | Context seeding reproduced the initial state hash. |
| Rock-Paper-Scissors | Simultaneous decisions | Both active players received decisions in one step. |
| Broken Line | Player swap | Mapping changed from `1→1, 2→2` to `1→2, 2→1`. |

Different seeds can legitimately produce the same outcome. A differing trace in one experiment is evidence, not a guarantee.

### Agent discovery and reproducibility

Classpath scanning found 29 classes assignable to `other.AI`, but this is not the user-facing catalogue. Ludii's game-filtered registry is `AIRegistry.generateValidAgentNames(game)`; instantiate returned names with `AIRegistry.fromRegistry(name)`. Observed registry sizes were 26 for Tic-Tac-Toe, 20 for Gavalata, 17 for Minesweeper, 3 for Rock-Paper-Scissors, and 26 for Broken Line. Multiple registry entries can resolve to one implementation class with different configurations.

No built-in agent is certified as fully seedable. Restoring `Context.rng()` before `Game.start(context)` controls game/setup randomness. `Game.playout` accepts a separate seeded `Random` for its uniform-random fallback. However, built-in agents and search/playout strategies can call `ThreadLocalRandom`; seeding the context and playout argument does not control those paths. A reproducibility guarantee must cover the complete agent strategy path, not just the game seed. Treat unverified or non-seedable agents as best-effort.

### Execution limits

Ludii exposes `AI.selectAction(Game, Context, maxSeconds, maxIterations, maxDepth)` and `AI.initAI(Game, playerID)`.

| Execution path | Time budget | Iteration/depth limits |
|---|---|---|
| `Model.startNewStep(...)` | Per-agent `maxSeconds` values | Forwards supplied shared iteration and depth limits. |
| `Game.playout(...)` | One shared thinking-time value | Passes `-1` and `-1`; it does not forward configured AI defaults as explicit per-call limits. |

A simultaneous two-player probe confirmed independent time budgets and shared iteration/depth limits. A production runner that needs these controls should use `Model.startNewStep` or another verified execution loop rather than assume `Game.playout` honors them.

### Player mapping, rankings, and moves

`State.playerToAgent(playerId)` maps a player position to the agent slot currently controlling it. A swap action changes that mapping, so player identity and agent identity must not be treated as interchangeable. Production results retain mappings at trial initialization and completion as `mappingsOfPlayersToAgentsAtInitialization` and `mappingsOfPlayersToAgentsAtCompletion`.

Ludii rankings are indexed by player ID (index zero is unused); rank `1.0` is best and shared ranks can be fractional. Map player outcomes back to agents using the recorded mappings.

`Move.toString()` is human-readable, not a structured trial format. `Move.toTrialFormat(null)` round-tripped through `Move(String)` for the five tested fixtures. Validate serialized moves with the exact Ludii version used to write and read them.

### Interruption and diagnostics

`Model.interruptAIs()` signals active agents through `wantsInterrupt` and waits for their threads to finish. Cooperative test agents exited without changing the trial move count. It cannot forcibly stop an agent that ignores the signal, so interruption may block. Ludii exposes `unpauseAgents()` but no matching public `pauseAgents()` API. Volvelle therefore pauses between trials and uses the dedicated JVM worker process as its forceful cancellation boundary; cancellation latency for a non-cooperative agent is otherwise not guaranteed.

Phase 0 inspection and probe implementations now live in `:diagnostics`, with their own diagnostic DTOs and tests. They are not included in either production application and are not exposed as RPC methods. The only production agent-discovery endpoint is `ludii.agentsForGame`, implemented by `ListerOfLudiiAgents` in `:service` and called by Rust during simulation creation. The diagnostic module is retained as an isolated developer/test tool for future Ludii upgrades; it is not part of normal packaging.

## Frontend structure and current limits

The frontend is feature-oriented: `projects/`, `prototypes/`, and `variants/`; shared controls, API utilities, query helpers, and collection infrastructure live in `client/src/shared/`. Feature folders own row data, columns, and domain filters. The shared DataTable owns TanStack state, search, sorting, pagination, controls, and responsive presentation; `DataTableOfEntities` composes the common Name/Notes columns for projects and prototypes. Variant-specific filtering and staged activation stay in the variants feature. Shared form fields own validation display, counters, and accessibility wiring, while feature forms own their interactions.

The Overview remains a placeholder. Simulation domain commands exist, but there is no simulation creation or monitoring UI; game-filtered agent discovery also needs a dedicated read command for the form.

Other current limits:

- Only one simulation worker runs globally; paused simulations retain their process and worker slot.
- Arbitrary agent parameter maps and companion `.lud` assets are unsupported.
- Only player-to-agent mappings at trial initialization and completion are recorded.
- Force cancellation may lose the active trial trace.
- Compound-move turn-cap semantics still need fixture coverage.

## Implementation status and next work

### Completed

- **Phase 0 — Ludii capability discovery:** runtime probes covered the five fixtures, game modes, seeded replay, random sources, move counts and serialization, agent discovery, player swaps, execution limits, and interruption behavior.
- **Phase 1 — Rust simulation foundation:** typed simulation/trial domain, immutable configuration snapshots, versioned fingerprints, deterministic child-seed derivation, best-effort/guaranteed policy, SQLite persistence, Tauri commands, agent discovery during creation, coordinator, worker supervision, aggregation, and restart recovery.
- **Phase 2 — Kotlin one-trial worker:** `simulation.executeTrial`, `ExecutorOfLudiiTrial`, dedicated worker process, Rust JSON-RPC integration, real-process Kotlin tests, Rust coordinator/wire tests, and end-to-end acceptance through the desktop app.

Phase 2 acceptance verified real trial execution and persisted retrieval after restart, worker termination and recovery, RPC timeout propagation, and abrupt Tauri application shutdown. On abrupt shutdown, the simulation and active trial were marked failed and pending trials skipped. The worker briefly survived as a reparented process immediately after the Tauri process was killed, but no worker remained at the post-restart process check. The desktop acceptance sequence and project checks were reported successful in the development environment.

### Next — Phase 3: simulation frontend

1. Add a Tauri read command for trusted game-filtered agent discovery and defaults.
2. Regenerate Specta bindings; add frontend schemas, API wrappers, query/mutation hooks, and error mappings.
3. Add simulation creation to variant detail, with one assignment per player, trial count, seed, supported limits, and reproducibility details.
4. Add simulation detail, trial history, aggregate statistics, polling, and Pause/Stop/Cancel controls.
5. Test creation, lifecycle, progress, errors, and restart-visible history through the frontend.

### Deferred capabilities

Mapping-change history and agent-attributed analytics; wider agent parameter and seed-aware adapter support; companion-asset import and asset digests; move-history replay and richer metrics; parallel workers after concurrency and memory-safety verification. Other engineering work includes defining a practical variant-candidate ceiling and catalogue progress/cancellation, documenting a source-file size policy, and replacing the Overview placeholder after its metrics have defined semantics.

## Main code map

```text
client/src/features/                         React feature modules
client/src/shared/                            Shared UI and API infrastructure
client/src-tauri/src/features/                Rust domain modules
client/src-tauri/src/integrations/             Kotlin process and JSON-RPC adapters
client/src-tauri/src/infrastructure/           SQLite initialization and logging
client/src-tauri/migrations/                   001 projects/prototypes, 002 variants, 003 simulations
ludii-service/modules/transport/               Production JSON-RPC contracts and DTOs
ludii-service/modules/service/                 Production Ludii adapters and trial executor
ludii-service/modules/diagnostics/             Phase 0 probes and diagnostic-only DTOs/tests
ludii-service/modules/sidecar/             Long-lived production sidecar executable
ludii-service/modules/simulation-worker/   Dedicated one-trial worker executable
```
