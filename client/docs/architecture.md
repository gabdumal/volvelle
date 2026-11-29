# Client architecture

Paths in this document are relative to the repository root. This describes what is implemented today. Remaining Variant interface work and future simulation design are documented in [the Ludii implementation brief](../../ludii-service/.agents/LUDII_SERVICE_IMPLEMENTATION_BRIEF.md).

## System boundaries

- **React client (`client/src/`):** routes, pages, forms, local interaction state, and query-cache coordination.
- **Rust/Tauri (`client/src-tauri/src/`):** application commands, domain validation, relationships, and persistence.
- **SQLite:** durable Project, Prototype, and generated Variant catalogue data. Rust is the only owner of the Volvelle domain model.
- **Kotlin Ludii sidecar (`ludii-service/`):** a separate JVM process started by Tauri. Its RPC surface supports game inspection and single-configuration compilation; simulation is not implemented yet.

The Kotlin process is an execution integration, not a second Volvelle backend. Volvelle entities, Variant identity, catalogue rules, and persisted workflows belong in Rust. Kotlin should expose Ludii-specific operations through transport DTOs.

## Current capabilities and data rules

### Projects

A Project has a name and notes. Project names are globally unique.

### Prototypes

A Prototype belongs to one Project and has a name, notes, a normalized source filename, and source content. Creation reads a selected `.lud` file with the browser `File.text()` API and sends the text and original filename to Rust. The frontend trims the filename and limits the input to 200 graphemes. Rust applies the same input limit, normalizes filesystem-unsafe characters and reserved names, ensures the `.lud` extension, and limits the final filename to 200 UTF-8 bytes without splitting grapheme clusters. The normalized filename is persisted as Prototype metadata, returned by the detail DTO, displayed in Edit and Detail, and used when downloading the source.

Prototype source content is preserved exactly and cannot be changed after creation. During creation, Rust sends the source to the Kotlin Ludii sidecar, inspects options/rulesets, compiles the unique Cartesian and ruleset configurations, deduplicates by effective options, and builds a Variant catalogue. The Prototype and the complete successful catalogue (including origins, activation defaults, and candidate diagnostics) are inserted in one SQLite transaction. A Prototype is not persisted if no configuration compiles successfully. Editing Prototype metadata does not regenerate the catalogue. Prototype names are unique within their Project. Deleting a Project cascades to its Prototypes and their Variant catalogues.

### Validation and uniqueness

- Project and Prototype names are trimmed, required, and limited to 40 extended grapheme clusters. Variant names use the same rules when present, but a generated Variant may remain unnamed (`NULL`) until a named Ludii ruleset supplies its heading or the designer enters a name.
- Notes preserve whitespace and are limited to 4,000 extended grapheme clusters.
- The Rust domain layer is authoritative. Generated TypeScript rules and frontend counters mirror its limits for immediate feedback.
- Project and Prototype uniqueness keys use NFD normalization and full Unicode case folding. Rust creates each canonical key; SQLite unique indexes enforce those entity-name constraints. Variant name keys are non-unique because different configurations can inherit the same ruleset heading.
- SQLite enforces structural integrity, not grapheme limits. The Prototype content trigger prevents source updates.

The current SQLite schema starts with `client/src-tauri/migrations/0001_initial_schema.sql` and adds Variant catalogue persistence through `0002_variant_catalogue.sql`, then makes Variant names optional and non-unique through `0003_optional_variant_names.sql`. The initial schema is not an in-place upgrade from the earlier pre-release migration history. Before using this migration chain with a database created by that earlier history, remove `volvelle.sqlite3` and its `-wal` / `-shm` sidecars from Tauri's application data directory. Future released migrations should be additive and immutable.

## Frontend organization

Feature-specific code lives under `client/src/features/`. Projects and Prototypes own their API adapters, runtime response schemas, query keys, mutations, forms, tables, and breadcrumbs. Shared behavior lives under `client/src/shared/`.

- **Routing:** TanStack Router owns route loading, route errors, and URL search state. Project collections use URL-backed `searchTerm`; Prototype detail uses `?tab=overview|variants`.
- **Data:** TanStack Query owns server-state caching. Feature mutation hooks synchronize or invalidate caches according to the DTO returned by the backend.
- **Forms:** shared form components handle common field and submission behavior; feature schemas and fields remain feature-owned.
- **Collections:** `EntityDataTable` and the shared `DataTable` provide the common desktop table and compact mobile-row presentation.
- **Pages:** `Page`, `HeadingSection`, `Section`, and resource components provide shared page composition. `Page` is a named container; its responsive page-level adaptations use `@md/page` and `@2xl/page`.
- **Navigation:** the sidebar contains application destinations, while resource breadcrumbs express Project/Prototype ancestry. History navigation remains separate from parent navigation.

The Prototype detail page has Overview and Variants tabs. `?tab=` is authoritative when present. When absent, the last selected tab is restored from local storage, defaulting to Overview, and written to the URL with `replace`. The Variants tab provides Included and Manage variants views. Selecting a Variant opens its nested Detail route (`/variants/$idOfVariant`); its Edit route (`/variants/$idOfVariant/edit`) updates the optional name and notes through the Variant annotations command. The catalogue query remains scoped to the parent Prototype, so Variant route loaders resolve the requested Variant from that Prototype catalogue rather than introducing a separate Variant read command. The Prototype route layout owns the Variant workspace state provider, so switching to a Variant Detail/Edit route and returning preserves the selected Included/Manage view and any staged activation changes.

## Rust backend

Rust is organized as a feature-oriented modular monolith:

- `client/src-tauri/src/features/projects/`, `client/src-tauri/src/features/prototypes/`, and `client/src-tauri/src/features/variants/` are sibling domain features. They contain feature-owned models, validation, operations/persistence, DTOs, and errors as required. Prototype creation orchestrates catalogue generation, while Variant catalogue rules and persistence belong to the Variants feature.
- `client/src-tauri/src/app/` registers commands, manages application state, and exports Specta bindings.
- `client/src-tauri/src/infrastructure/` owns database setup and logging.
- `client/src-tauri/src/integrations/ludii.rs` owns sidecar startup, process I/O, JSON-RPC framing, inspection/compilation adaptation, and shutdown.
- `client/src-tauri/src/shared/` contains shared domain types and messages.

Specta generates the frontend contracts in `client/src/shared/api/generated/{projects,prototypes}/`. Each feature has generated `commands.ts`, `rules.ts`, `names.ts`, and `errors.ts`. Treat these files as generated output; change the Rust contract and regenerate them instead of editing them by hand.

Project list returns summary DTOs; Project create/get/update return the full Project DTO. Prototype list/create/update return summaries without source content; only Prototype get returns the full DTO. Prototype commands are scoped by both the Project ID and Prototype ID.

## Ludii sidecar: current status

Tauri starts and supervises the Kotlin sidecar and exposes it to Prototype creation through managed `LudiiRuntime` state. Rust calls `game.inspect` once per Prototype and `game.compile` once per unique requested candidate. Ludii compilation is performed on Tauri's blocking thread pool and never while a SQLite write transaction is open. Kotlin reports effective options and candidate diagnostics; Rust owns Variant identity, deduplication, provenance, naming, initial activation, and persistence. Simulation remains unimplemented. See the [sidecar README](../../ludii-service/README.md) for build/runtime details and the [implementation brief](../../ludii-service/.agents/LUDII_SERVICE_IMPLEMENTATION_BRIEF.md) for the full Ludii contract and experimental notes.

## Development-only feedback controls

Local route-state overrides are configured in `client/src/app/development/route-state-overrides.local.ts`; query-state overrides are configured in `client/src/app/development/query-state-overrides.local.ts`. They exercise the real route/query loading and error boundaries and are disabled outside development builds. Keep changes to those local files out of production behavior.
