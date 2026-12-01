# Volvelle — Implementation Brief

> **Audience:** coding agents and engineers working anywhere in the Volvelle repository.  
> **Purpose:** provide the project-wide implementation context, architectural boundaries, current behavior, engineering rules, and recommended next work.  
> **Status:** describes the inspected repository implementation; it is not a release plan or a substitute for the canonical guides in `docs/`.

## 1. Product and scope

Volvelle is a local-first desktop workspace for tabletop and card-game design. It organizes work as:

- **Project** — a designer's workspace and top-level grouping.
- **Prototype** — a Ludii game description (`.lud`) imported into a Project. Its source content is retained and immutable after creation; descriptive metadata can be edited.
- **Variant** — a distinct compiled game configuration generated from a Prototype. Variants carry configuration identity, provenance, activation state, and designer annotations.

The current product supports Project and Prototype management, Ludii inspection and compilation, Variant catalogue generation and management. A Phase 1 Rust foundation for Simulation configuration, Trial persistence, lifecycle and a typed Kotlin execution boundary is present, but production execution, Tauri commands, Agent-selection UI, aggregation and Simulation pages do not yet exist. Do not imply those workflows are user-accessible. Companion-asset import and a completed Overview dashboard also do not exist.

The repository is licensed `AGPL-3.0-only`; retain existing license and attribution notices.

## 2. System architecture and ownership

Volvelle is a desktop application with three cooperating parts:

| Part | Location | Technology | Owns |
|---|---|---|---|
| Desktop UI | `client/src/` | React, TypeScript, Vite Plus | Navigation, forms, tables, presentation, client state and query cache |
| Application backend | `client/src-tauri/src/` | Rust, Tauri 2, SQLx, SQLite | Domain rules, validation, identity, catalogue generation, persistence, commands and sidecar lifecycle |
| Ludii sidecar | `ludii-service/modules/` | Kotlin/JVM, LSP4J, Ludii | Loading, inspecting and compiling Ludii game descriptions; returns engine facts and diagnostics |

**Rust is the application and domain authority.** Kotlin is a narrow adapter around Ludii. It must not own Projects, Prototypes, Variants, application persistence, candidate enumeration, Variant identity, provenance policy, or activation defaults.

The frontend must treat Rust commands as the authoritative application API. It uses generated Tauri/Specta bindings and runtime response validation; do not create a parallel business API or duplicate domain rules in React.

### Main data flow

1. The user creates a Project and imports a `.lud` source file into a Prototype.
2. The frontend sends source text and Prototype attributes to a Rust Tauri command.
3. Rust validates the request and preflights relevant Project/Prototype naming constraints.
4. Rust calls Kotlin `game.inspect` to obtain game metadata, default options, option categories/choices, rulesets, and expanded ruleset configurations.
5. Rust builds candidate configurations from the default game, rulesets, and Cartesian products of option categories.
6. Rust calls Kotlin `game.compile` for each unique requested candidate.
7. Kotlin loads the source through Ludii, compiles the requested settings, and returns options in effect, metadata, success/failure and diagnostics.
8. Rust checks response consistency, fingerprints options in effect, deduplicates Variants, merges provenance, and determines initial activation.
9. Rust atomically persists the Prototype, successful Variant catalogue, origins, activation records and diagnostics in SQLite.
10. The frontend reads the catalogue and lets the designer inspect, annotate and activate Variants.

Compilation occurs before the SQLite write transaction. The Prototype and catalogue are persisted together, so a failed persistence operation does not leave a partially inserted Prototype/catalogue.

## 3. Domain invariants — preserve these

### Project

- Owns multiple Prototypes.
- Project names are globally unique under the repository's canonical name comparison.
- Project name is required and limited to 40 graphemes.
- Notes are limited to 4,000 graphemes.

### Prototype

- Belongs to exactly one Project.
- Stores a normalized source filename and the original source content.
- Source content is immutable after creation. Editable Prototype attributes are name, notes and source filename only.
- Prototype names are unique within their Project under canonical name comparison.
- Prototype name is required and limited to 40 graphemes.
- `.lud` import currently reads source text only. Referenced adjacent images or other companion resources are not transferred.

### Variant

- Belongs to a Prototype's catalogue.
- Represents a distinct **effective** Ludii configuration, not merely a requested configuration.
- Identity is based on a versioned SHA-256 fingerprint of sorted options in effect.
- Fingerprints do not depend on request order, source text, display name, notes or provenance.
- Variant name is optional, limited to 40 graphemes, and unique within its Prototype under canonical name comparison.
- Notes are limited to 4,000 graphemes.
- Designer annotations and activation are mutable; compiled configuration and provenance are not ordinary editable fields.

### Origins and activation

Supported origins:

1. Default game configuration — initially active.
2. Ruleset configuration — initially active.
3. Cartesian option combination — initially inactive unless the same effective Variant also has an active-by-default origin.

Different requested configurations may compile to the same options in effect. They must resolve to one Variant fingerprint with all applicable origins retained. Primary-origin precedence is default game, then ruleset, then Cartesian combination. Preserve declaration/order semantics when choosing among multiple rulesets.

Do not assign a ruleset heading as a Variant name automatically. Provenance is not designer-authored naming.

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
| `ludii.probeSimulation` | Temporary Phase 0 diagnostic playouts covering seed replay, randomized setup, stochastic/simultaneous play, player swaps, Trial results, move serialization, and timing. |
| `ludii.agentsForGame` | Temporary Phase 0 game-filtered built-in agent catalogue from `utils.AIRegistry`, including conservative seedability classification. |
| `ludii.probeAgentControls` | Temporary Phase 0 checks for `Model.startNewStep` resource-limit forwarding, `Game.playout` limit behavior, and cooperative interruption. |

`game.compile` checks whether requested selections appear in the compiled options in effect. Candidate compilation failure is represented as a normal response with `successOfCompilation: false`; malformed request shapes use JSON-RPC `InvalidParams`. Inspection failures use JSON-RPC errors with stable data codes (for example, `GAME_LOAD_FAILED`).

Requests carry source text, not an arbitrary client filesystem path. Kotlin writes UTF-8 content into an isolated temporary `.lud` file and removes the temporary directory after the operation. Relative companion resources are not included.

## 6. Persistence and cross-boundary rules

SQLite is stored in Tauri's application data directory. The schema includes Projects, Prototypes, Variant catalogues, Variants, origins, activation records and diagnostics. Database triggers protect compiled configuration/provenance invariants; activation and designer annotations are independently mutable.

- Treat SQL migrations as append-only once released. Never rewrite an already released migration; add a forward migration that preserves user data.
- `0001_initial_schema.sql` is the initial schema baseline. An experimental local database may not be upgraded by that baseline; deleting a database is acceptable only for disposable local development data, never as a user-data migration strategy.
- Keep Rust command DTOs, generated TypeScript bindings, frontend schemas/call sites, Kotlin JSON-RPC DTOs, error codes and SQL identifiers synchronized when changing a boundary.
- Regenerate Specta TypeScript files from Rust contracts; never edit files under `client/src/shared/api/generated/` manually.
- Do not make Kotlin the source of truth for Variant identity or catalogue policy.

## 7. Engineering conventions

Read `docs/conventions.md` before broad refactors. In particular:

- Application-owned compound identifiers use **head noun + relationship preposition + subject** (for example, `FingerprintOfConfiguration`, `optionsInEffect`); do not force `Of` when another preposition is more accurate.
- TypeScript components/types use PascalCase; functions/hooks/values use lower camelCase; source filenames use kebab-case.
- Rust types use PascalCase; functions/values use snake_case while preserving the same word order.
- Kotlin application-owned identifiers follow the same word order; action-oriented functions remain verb-first.
- Use `PropsOf...` for component props and `DtoOf...` for DTOs.
- Persisted entities use named `AttributesOfEntity` for build/reconstitution and entity-specific `ChangesOfEntity` for multi-field changes. Validate a complete proposed change before mutating the entity.
- Keep immutable identity, relationships and Prototype source content out of change objects.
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

Variant mock data is enabled only when running in development mode **and** `VITE_VARIANTS_DATA_SOURCE=mock` is explicitly set. With the variable unset, the Variant API uses Tauri commands.

When changing a contract or workflow, run the narrowest relevant tests first, then the full frontend, Rust and Kotlin checks. For cross-process changes, verify the real process boundary, not only direct handler tests.

## 9. Current implementation status

### Implemented

- Project CRUD, validation and SQLite persistence.
- Prototype CRUD within a Project.
- `.lud` text-file import, exact source retention, source immutability, and source download.
- Kotlin sidecar lifecycle and `ping`, `game.inspect`, `game.compile`.
- Temporary Phase 0 Ludii discovery endpoints (`ludii.capabilities`, `ludii.probeSimulation`, `ludii.agentsForGame`, `ludii.probeAgentControls`); findings and limitations are documented in `ludii-service/docs/phase-0-capability-probe.md`.
- Phase 1 internal Rust Simulation/Trial foundation: immutable configuration snapshots, best-effort reproducibility classification, guaranteed-run duplicate protection, deterministic child-seed derivation, lifecycle/result states, SQLite persistence, and the typed one-Trial Kotlin contract. This is not yet exposed as a user workflow.
- Ludii metadata, options and ruleset inspection.
- Rust candidate generation from default, ruleset and Cartesian sources.
- Requested-candidate deduplication; effective-options fingerprinting; Variant deduplication and provenance aggregation.
- Atomic Prototype/catalogue persistence with compilation diagnostics.
- Variant catalogue retrieval, designer annotation editing and transactional batch activation.
- Included and Manage variants views, search/filtering, staged activation changes and Variant detail/edit routes.
- Light, Dark and System theme selection.

### Not implemented

- Production Simulation execution, job scheduling, dedicated worker process supervision, Tauri commands, aggregate metrics, and Simulation UI. Current `ludii.*` endpoints are temporary diagnostics, not the production runner.
- Companion-file/directory import for relative assets referenced by `.lud`.
- Candidate-count preflight UX, practical candidate ceiling, generation progress or cancellation.
- Functional Overview dashboard (current content is placeholder).

## 10. Known risks and recommended next steps

These are source-review findings and engineering recommendations, not reproduced runtime incidents or committed delivery dates.

### Priority 1 — Establish reproducible end-to-end verification

Restore the Ludii JAR and use the declared toolchains. Add/maintain CI that verifies:

1. Tauri/Rust launches the packaged Kotlin sidecar.
2. `ping` succeeds over Content-Length-framed JSON-RPC.
3. `game.inspect` and `game.compile` serialize exact wire names and DTO shapes.
4. Prototype creation compiles candidates and persists the catalogue atomically.
5. Catalogue reads reproduce Variant fingerprints, origins, activation and diagnostics.
6. Sidecar startup, crash, timeout and shutdown paths produce actionable errors and do not corrupt application state.

A prior inspection environment did not have the required Node/pnpm/Rust/JDK/Ludii dependencies, so a complete test run was not established by that inspection. Do not represent tests as passing unless they have actually been run.

### Priority 2 — Bound catalogue generation

The candidate space grows multiplicatively. Rust checks arithmetic overflow, supported `u32` ranges and allocation reservation failures, but there is no practical product ceiling. Compilation is sequential and uses one RPC request per unique candidate, with a fixed 30-second request timeout.

- Estimate and display candidate count before compilation.
- Define a practical maximum and explicit behavior when exceeded.
- Add progress reporting and cancellation.
- Test large candidate spaces, partial failures, timeout and cancellation.
- Measure inspection, candidate generation, source transfer and per-candidate compilation.
- Consider a source/session or batch RPC to avoid repeatedly transferring and materializing the same source, while keeping candidate enumeration and identity in Rust.

### Priority 3 — Define managed companion-asset import

The current import transfers only `.lud` text. Before claiming general compatibility with games that reference relative images/resources:

- Establish which asset forms Ludii supports.
- Define a controlled directory/archive contract.
- Validate paths against traversal and absolute-path attacks.
- Enforce file-count and total-size limits.
- Materialize assets in an isolated temporary workspace and clean it reliably.
- Add integration fixtures that exercise relative resources.

### Priority 4 — Set a source import size policy

The frontend reads the selected file into memory and Rust currently has no explicit source-byte ceiling. Define a maximum and validate it in both the frontend and Rust command boundary. Ensure errors are clear and do not leave partial records.

### Priority 5 — Complete the Simulation feature from the Phase 1 foundation

The Phase 0 Ludii 1.3.14 investigation is complete. The Phase 1 Rust domain/persistence foundation has started. Read the [Simulation feature brief](SIMULATION_FEATURE_BRIEF.md) for the current policy and exact state semantics.

Remaining work:

- Add Specta DTOs and Tauri commands for Simulation creation, retrieval, listing, controls, Trial listing and aggregates.
- Connect the live game-filtered `AIRegistry` and randomness assessments to Rust creation validation.
- Add aggregate queries using only naturally completed Trial outcomes.
- Implement the Rust async coordinator, durable restart recovery, sequential scheduling, and dedicated per-Simulation worker process management.
- Implement the Kotlin adapter as one Trial per request. Keep its responsibilities limited to loading, configuring, executing and extracting Ludii data.
- Keep the shared inspect/compile sidecar alive when a Simulation is cancelled; forceful cancellation must terminate only that Simulation's dedicated worker.
- Implement Pause between Trials, cooperative Stop, and forceful Cancel, preserving all finished Trial rows.
- Implement and test per-player decision-turn limits, including simultaneous and compound moves.
- Add Frontend creation, status, controls and result analysis after the application API is stable.

Duplicate protection applies only when a new Simulation is classified `guaranteed`. It is keyed by execution identity plus root seed, excluding database Variant ID and display annotations. A prior best-effort run with the same source/configuration and seed also blocks a later guaranteed duplicate. Best-effort repeats remain allowed.

### Priority 6 — Improve designer-facing workflows

- Replace Overview placeholder content after defining useful metrics and query semantics.
- Present import candidate/success/failure counts and diagnostics in a clear result experience; diagnostics are already persisted.
- Make long-running catalogue generation understandable and recoverable.

### Additional observation

Project/Prototype name preflight occurs before expensive Ludii generation, while database uniqueness remains the final authority. A concurrent duplicate can still cause completed compilation work to be discarded at insert time. Keep the database constraint; consider a reservation or post-generation recheck only if concurrent creation becomes a demonstrated concern.

## 11. Instructions to coding agents

Before changing code:

1. Read this brief and the relevant canonical guide under `docs/`.
2. Trace the existing implementation and tests. Treat source code and executable contracts as authoritative over stale comments or historical notes.
3. Identify which layer owns the behavior. Keep domain policy in Rust, Ludii mechanics in Kotlin, and presentation in React.
4. Search all consumers of a changed type, DTO, command, RPC method, error code, SQL field or generated binding before editing.
5. Preserve the domain invariants in Section 3 and persistence guarantees in Section 6.
6. Add/update tests at the layer where the behavior is owned. Cross-boundary changes need tests on both sides and, where practical, an end-to-end test.
7. Regenerate generated bindings using the repository workflow; never patch generated output manually.
8. Add a forward SQL migration for schema changes; do not rewrite released migrations.
9. Update the relevant canonical docs and this brief when behavior, architecture, setup, status or roadmap changes.
10. Report exactly what was changed and which checks were actually run. Distinguish static reasoning from executed verification.

Do not silently expand scope, introduce a second source of truth, bypass validation, weaken database constraints, or claim planned functionality is implemented.

## 12. Documentation map

Use this brief for project-wide agent context, then consult the focused guide for detail:

- [Repository overview](../README.md)
- [Architecture](../docs/architecture.md)
- [Domain model](../docs/domain-model.md)
- [Development](../docs/development.md)
- [Engineering conventions](../docs/conventions.md)
- [Implementation status and roadmap](../docs/roadmap.md)
- [Desktop client](../client/README.md)
- [Ludii sidecar](../ludii-service/README.md)
- [Ludii 1.3.14 Phase 0 capability report](../ludii-service/docs/phase-0-capability-probe.md)
- [Simulation feature brief](SIMULATION_FEATURE_BRIEF.md)
