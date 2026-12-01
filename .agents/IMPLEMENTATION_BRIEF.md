# Volvelle — Implementation Brief

> **Audience:** coding agents and engineers working anywhere in the Volvelle repository.  
> **Purpose:** provide the project-wide implementation context, architectural boundaries, current behavior, engineering rules, and recommended next work.  
> **Status:** describes the inspected repository implementation; it is not a release plan or a substitute for the canonical guides in `docs/`.

## 1. Product and scope

Volvelle is a local-first desktop workspace for tabletop and card-game design. It organizes work as:

- **project** — a designer's workspace and top-level grouping.
- **prototype** — a Ludii game description (`.lud`) imported into a project. Its source content is retained and immutable after creation; descriptive metadata can be edited.
- **variant** — a distinct compiled game configuration generated from a prototype. Variants carry configuration identity, provenance, activation state, and designer annotations.

The current product supports project and prototype management, Ludii inspection and compilation, and variant catalogue generation and management. Phase 1's Rust simulation domain, persistence, Tauri command boundary, trusted agent/randomness assessment during creation, aggregation, async coordinator, and dedicated process supervision are implemented. Phase 2's Kotlin one-trial executor and isolated worker entry point are implemented. Focused executor and worker-process tests are present; the full Tauri-to-worker-to-SQLite process path remains an explicit acceptance gate. The React simulation creation and monitoring workflow has not yet been built. Companion-asset import and a completed Overview dashboard also do not exist.

The repository is licensed `AGPL-3.0-only`; retain existing license and attribution notices.

## 2. System architecture and ownership

Volvelle is a desktop application with three cooperating parts:

| Part | Location | Technology | Owns |
|---|---|---|---|
| Desktop UI | `client/src/` | React, TypeScript, Vite Plus | Navigation, forms, tables, presentation, client state and query cache |
| Application backend | `client/src-tauri/src/` | Rust, Tauri 2, SQLx, SQLite | Domain rules, validation, identity, catalogue generation, persistence, commands and sidecar lifecycle |
| Ludii services | `ludii-service/modules/` | Kotlin/JVM, LSP4J, Ludii | Shared inspection/compilation sidecar plus isolated one-trial simulation workers |

**Rust is the application and domain authority.** Kotlin is a narrow adapter around Ludii. It must not own projects, prototypes, variants, application persistence, candidate enumeration, variant identity, provenance policy, or activation defaults.

The frontend must treat Rust commands as the authoritative application API. It uses generated Tauri/Specta bindings and runtime response validation; do not create a parallel business API or duplicate domain rules in React.

### Main data flow

1. The user creates a project and imports a `.lud` source file into a prototype.
2. The frontend sends source text and prototype attributes to a Rust Tauri command.
3. Rust validates the request and preflights relevant project/prototype naming constraints.
4. Rust calls Kotlin `game.inspect` to obtain game metadata, default options, option categories/choices, rulesets, and expanded ruleset configurations.
5. Rust builds candidate configurations from the default game, rulesets, and Cartesian products of option categories.
6. Rust calls Kotlin `game.compile` for each unique requested candidate.
7. Kotlin loads the source through Ludii, compiles the requested settings, and returns options in effect, metadata, success/failure and diagnostics.
8. Rust checks response consistency, fingerprints options in effect, deduplicates variants, merges provenance, and determines initial activation.
9. Rust atomically persists the prototype, successful variant catalogue, origins, activation records and diagnostics in SQLite.
10. The frontend reads the catalogue and lets the designer inspect, annotate and activate variants.

Compilation occurs before the SQLite write transaction. The prototype and catalogue are persisted together, so a failed persistence operation does not leave a partially inserted prototype/catalogue.

## 3. Domain invariants — preserve these

### Project

- Owns multiple prototypes.
- Project names are globally unique under the repository's canonical name comparison.
- Project name is required and limited to 40 graphemes.
- Notes are limited to 4,000 graphemes.

### Prototype

- Belongs to exactly one project.
- Stores a normalized source filename and the original source content.
- Source content is immutable after creation. Editable prototype attributes are name, notes and source filename only.
- Prototype names are unique within their project under canonical name comparison.
- Prototype name is required and limited to 40 graphemes.
- `.lud` import currently reads source text only. Referenced adjacent images or other companion resources are not transferred.

### Variant

- Belongs to a prototype's catalogue.
- Represents a distinct **effective** Ludii configuration, not merely a requested configuration.
- Identity is based on a versioned SHA-256 fingerprint of sorted options in effect.
- Fingerprints do not depend on request order, source text, display name, notes or provenance.
- Variant name is optional, limited to 40 graphemes, and unique within its prototype under canonical name comparison.
- Notes are limited to 4,000 graphemes.
- Designer annotations and activation are mutable; compiled configuration and provenance are not ordinary editable fields.

### Origins and activation

Supported origins:

1. Default game configuration — initially active.
2. Ruleset configuration — initially active.
3. Cartesian option combination — initially inactive unless the same effective variant also has an active-by-default origin.

Different requested configurations may compile to the same options in effect. They must resolve to one variant fingerprint with all applicable origins retained. Primary-origin precedence is default game, then ruleset, then Cartesian combination. Preserve declaration/order semantics when choosing among multiple rulesets.

Do not assign a ruleset heading as a variant name automatically. Provenance is not designer-authored naming.

### Validation and uniqueness

Rust is authoritative for domain validation. Names use Unicode normalization and full case folding, not simple ASCII/lowercase comparison. Keep database unique constraints as the final concurrency authority even when application-level preflight checks exist.

## 4. Repository map

| Path | Responsibility |
|---|---|
| `README.md` | Repository entry point |
| `docs/architecture.md` | Detailed system/process/persistence architecture |
| `docs/domain-model.md` | Detailed domain and catalogue rules |
| `docs/development.md` | Toolchains, setup, checks and run instructions |
| `docs/conventions.md` | Naming, Rust entity patterns, frontend composition and contract rules |
| `docs/roadmap.md` | Current status, review findings and recommended next work |
| `client/src/routes/` | TanStack Router route definitions |
| `client/src/features/` | Feature-owned UI and client API/state |
| `client/src/shared/` | Shared UI, forms, API, validation, query and utilities |
| `client/src-tauri/src/features/` | Rust domain features and commands |
| `client/src-tauri/src/integrations/ludii.rs` | Rust-side sidecar process/RPC integration |
| `client/src-tauri/src/infrastructure/` | Database and application infrastructure |
| `client/src-tauri/migrations/` | SQLite schema migrations |
| `ludii-service/modules/transport/` | Kotlin JSON-RPC interfaces and wire DTOs |
| `ludii-service/modules/service/` | RPC handlers and Ludii loading/inspection/compilation adapters |
| `ludii-service/modules/app/` | Kotlin executable and dependency composition |
| `client/src/shared/api/generated/` | Generated TypeScript contracts; never hand-edit |

Rust feature modules generally separate model, validation, rules, errors, DTOs, commands, operations and persistence. Follow the existing feature structure rather than introducing a new architectural layer without a demonstrated need.

## 5. Technology and runtime contracts

### Frontend

- React 19 and TypeScript.
- Vite Plus / Vite.
- TanStack Router, Query, Form and Table.
- Zod for runtime validation of API responses.
- Tailwind CSS 4.
- Tauri 2 API and generated Specta bindings.

TanStack Query owns server state. Mutation hooks own cache synchronization/invalidation. Put feature code in `client/src/features/<feature>/`; put genuinely shared behavior in `client/src/shared/`. Route search state should own shareable/navigation-relevant state; transient drafts belong to the nearest feature/workspace that owns their lifecycle.

### Rust/Tauri

- Rust edition 2024.
- Tauri 2.
- SQLx with SQLite.
- Specta/Tauri-Specta for generated TypeScript command bindings.
- Tokio for asynchronous command/process integration.

Rust owns all business decisions and durable application state. Keep domain operations testable independently of Tauri command wrappers and persistence adapters where the current architecture permits.

### Kotlin/Ludii

- Kotlin 2.4, Gradle, Java 25 toolchain.
- Ludii 1.3.14.
- Eclipse LSP4J JSON-RPC with Content-Length framing.
- Sidecar stdout is reserved for protocol frames; logs/diagnostics go to stderr.
- Ludii operations are dispatched away from the LSP4J reader thread and serialized on one worker because Ludii concurrency safety has not been established.
- `LoaderOfLudiiGame` is the gateway to Ludii's file-based `GameLoader` API.
- Ordinary Ludii exceptions are converted to service-specific failures; JVM `Error` values are not treated as ordinary game errors.

### RPC methods currently implemented

| Method | Contract |
|---|---|
| `ping` | Health check; returns `pong`. |
| `game.inspect` | Accepts source content; returns game metadata, default options in effect, option categories/choices, rulesets and expanded ruleset configurations. |
| `game.compile` | Accepts source content and one list of requested option settings; returns compilation success, echoed request settings, options in effect, metadata and diagnostics. Empty settings are valid. |
| `ludii.capabilities` | Temporary Phase 0 runtime reflection, AI class inventory, and random-source report. |
| `ludii.probeSimulation` | Temporary Phase 0 diagnostic playouts covering seed replay, randomized setup, stochastic/simultaneous play, player swaps, trial results, move serialization, and timing. |
| `ludii.agentsForGame` | Temporary Phase 0 game-filtered built-in agent catalogue from `utils.AIRegistry`, including conservative seedability classification. |
| `ludii.probeAgentControls` | Temporary Phase 0 checks for `Model.startNewStep` resource-limit forwarding, `Game.playout` limit behavior, and cooperative interruption. |
| `simulation.executeTrial` | Production worker method. Executes exactly one prepared trial and returns its outcome, ranking, mapping, timing, turns, and move trace. It is exposed only by `SimulationWorkerMainKt`, not the shared sidecar. |

`game.compile` checks whether requested selections appear in the compiled options in effect. Candidate compilation failure is represented as a normal response with `successOfCompilation: false`; malformed request shapes use JSON-RPC `InvalidParams`. Inspection failures use JSON-RPC errors with stable data codes (for example, `GAME_LOAD_FAILED`).

Requests carry source text, not an arbitrary client filesystem path. Kotlin writes UTF-8 content into an isolated temporary `.lud` file and removes the temporary directory after the operation. Relative companion resources are not included.

## 6. Persistence and cross-boundary rules

SQLite is stored in Tauri's application data directory. The schema includes projects, prototypes, variant catalogues, variants, origins, activation records and diagnostics. Database triggers protect compiled configuration/provenance invariants; activation and designer annotations are independently mutable.

- Treat SQL migrations as append-only once released. Never rewrite an already released migration; add a forward migration that preserves user data.
- `0001_initial_schema.sql` is the initial schema baseline. An experimental local database may not be upgraded by that baseline; deleting a database is acceptable only for disposable local development data, never as a user-data migration strategy.
- Keep Rust command DTOs, generated TypeScript bindings, frontend schemas/call sites, Kotlin JSON-RPC DTOs, error codes and SQL identifiers synchronized when changing a boundary.
- Regenerate Specta TypeScript files from Rust contracts; never edit files under `client/src/shared/api/generated/` manually.
- Do not make Kotlin the source of truth for variant identity or catalogue policy.

## 7. Engineering conventions

Read `docs/conventions.md` before broad refactors. In particular:

- Application-owned compound identifiers use **head noun + relationship preposition + subject** (for example, `FingerprintOfConfiguration`, `optionsInEffect`); do not force `Of` when another preposition is more accurate.
- Use sentence case for prose: domain names are common nouns and remain lowercase except at the start of a sentence or label; preserve proper names and external API/code symbols.
- TypeScript components/types use PascalCase; functions/hooks/values use lower camelCase; source filenames use kebab-case.
- Rust types use PascalCase; functions/values use snake_case while preserving the same word order.
- Kotlin application-owned identifiers follow the same word order; action-oriented functions remain verb-first.
- Use `PropsOf...` for component props and `DtoOf...` for DTOs.
- Persisted entities use named `AttributesOfEntity` for build/reconstitution and entity-specific `ChangesOfEntity` for multi-field changes. Validate a complete proposed change before mutating the entity.
- Keep immutable identity, relationships and prototype source content out of change objects.
- Use the shared DataTable engine for collection tables. Feature code supplies columns, filters and row rendering; do not fork table mechanics.
- Follow the semantic component roles documented in `docs/conventions.md` (`Page`, `HeadingBlock`, `Section`, description-list components).
- Keep external library/API names unchanged where they are defined by upstream contracts.

## 8. Development and verification

Canonical setup and commands are in `docs/development.md`, `client/README.md` and `ludii-service/README.md`. Check those files before running commands; do not guess toolchain versions.

Key requirements recorded in the repository:

- Node.js `^22.18.0 || ^24.11.0 || >=26.0.0`.
- pnpm `12.23.0`.
- Rust stable toolchain.
- Java/JDK 25 or newer.
- Local Ludii JAR at `ludii-service/modules/service/libs/Ludii-1.3.14.jar` (intentionally omitted from source-only archives).

Typical workflow from `client/`:

```sh
pnpm install
pnpm tauri dev
pnpm check
pnpm test
pnpm build
```

`pnpm dev` runs only the frontend server. The full Tauri workflow runs `prepare-ludii-service.sh`, exports Rust/Specta bindings, and starts Vite through Tauri's configured lifecycle.

Rust checks from `client/src-tauri/`:

```sh
cargo fmt --check
cargo test
cargo check
```

Kotlin checks/package from `ludii-service/`:

```sh
./gradlew test
./gradlew :app:installDist
```

Variant mock data is enabled only when running in development mode **and** `VITE_VARIANTS_DATA_SOURCE=mock` is explicitly set. With the variable unset, the variant API uses Tauri commands.

When changing a contract or workflow, run the narrowest relevant tests first, then the full frontend, Rust and Kotlin checks. For cross-process changes, verify the real process boundary, not only direct handler tests.

## 9. Current implementation status

### Implemented

- Project CRUD, validation and SQLite persistence.
- Prototype CRUD within a project.
- `.lud` text-file import, exact source retention, source immutability, and source download.
- Shared Kotlin sidecar lifecycle and `ping`, `game.inspect`, `game.compile`.
- Phase 0 Ludii discovery endpoints and the authoritative [capability report](../ludii-service/docs/phase-0-capability-probe.md).
- Rust simulation/trial domain, validation, immutable execution snapshots, best-effort reproducibility classification, guaranteed-run duplicate protection, deterministic child-seed derivation, lifecycle/result states, SQLite persistence, ten Tauri/Specta commands, summary aggregation, async coordinator, dedicated worker management, and restart recovery.
- Kotlin `simulation.executeTrial` implementation using `Model.startNewStep`, plus the isolated `SimulationWorkerMainKt` entry point.
- Ludii metadata, options and ruleset inspection.
- Rust candidate generation from default, ruleset and Cartesian sources.
- Requested-candidate deduplication; effective-options fingerprinting; variant deduplication and provenance aggregation.
- Atomic prototype/catalogue persistence with compilation diagnostics.
- Variant catalogue retrieval, designer annotation editing and transactional batch activation.
- Included and Manage variants views, search/filtering, staged activation changes, and variant detail/edit routes.
- Light, Dark and System theme selection.

### Not implemented or not yet fully accepted

- React simulation feature: no simulation API module, Zod schemas, query/mutation hooks, pages, forms, routes, or components.
- A pre-creation Tauri command to list game-filtered agents and trusted seedability/default-limit metadata. Current agent discovery occurs inside `create_simulation`.
- Generated TypeScript simulation bindings in the checked-in/source archive. The Rust binding test verifies temporary export; run the normal export workflow before frontend imports.
- Full process-level acceptance test from Tauri/Rust through the dedicated JVM JSON-RPC worker, Ludii execution, and SQLite result retrieval.
- Dedicated coordinator/process tests for lifecycle races, worker failures/timeouts, and shutdown/restart.
- Expanded agent parameter support, agent RNG adapters, per-step player-to-agent mapping history, and partial trial checkpoints during forceful Cancel.
- Companion-file/directory import for relative assets referenced by `.lud`.
- Candidate-count preflight UX, practical candidate ceiling, generation progress or cancellation.
- Functional Overview dashboard (current content is placeholder).

The authoritative simulation status and Phase 3 handoff are in `docs/simulations-implementation-status.md` and `docs/phase-2-to-phase-3-handoff.md`.

## 10. Known risks and recommended next steps

- Complete the real Tauri → dedicated JVM → Ludii → SQLite acceptance test and process-failure/lifecycle-race coverage before treating Phase 2 as fully accepted.
- Add the trusted game-filtered agent-discovery Tauri command needed by the simulation creation form.
- Regenerate and inspect `client/src/shared/api/generated/simulations/` before importing generated command types in React.
- Implement the simulation frontend API, variant detail collection, creation form, detail/trial pages, and polling workflow; use the [Phase 2 → Phase 3 handoff](../docs/phase-2-to-phase-3-handoff.md).
- Keep the one-global-worker limit until concurrency and memory behavior are tested; paused simulations currently retain their process and worker slot.
- Add mapping-change history if agent-level analytics after player swaps are required.
- Add managed companion-asset transfer and include companion asset digests in execution identity before claiming exact-data identity for asset-dependent games.
- Define a practical candidate ceiling and progress/cancellation for combinatorial variant catalogue generation.
