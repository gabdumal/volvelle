# Client architecture

This document describes the implemented client and its ownership boundaries. Paths are relative to this repository.

## System boundaries

- **React client (`src/`):** routes, page composition, forms, local interaction state, and query-cache coordination.
- **Rust/Tauri (`src-tauri/src/`):** application commands, domain validation, entity relationships, and persistence. Rust is the sole owner of the Volvelle domain model.
- **SQLite:** durable Project, Prototype, and generated Variant catalogue data.
- **Kotlin Ludii sidecar (`../ludii-service/`):** a separate JVM process supervised by Tauri. It provides Ludii-specific inspection and configuration-compilation operations; simulation is not implemented.

The Kotlin process is an execution integration, not a second Volvelle backend. Variant identity, catalogue rules, provenance, activation defaults, and persistence belong to Rust.

## Frontend organization

Feature-owned code lives under `src/features/`. Projects, Prototypes, and Variants own their API adapters, runtime schemas, query keys, mutations, forms, and feature-specific table definitions. Cross-feature behavior lives under `src/shared/`.

- **Routing:** TanStack Router owns route loading, route errors, and URL search state. Project collections use URL-backed `searchTerm`; Prototype detail uses `?tab=overview|variants`. Variant Detail and Edit routes are nested under their owning Prototype.
- **Server data:** TanStack Query owns server-state caching. Feature mutation hooks synchronize or invalidate caches using the backend DTOs.
- **Forms:** shared form components own common field and submission behavior; feature schemas and fields remain feature-owned.
- **Pages and sections:** `Page` provides page layout inside the application `<main>` landmark. `HeadingBlock` renders a heading and optional subtitle; it is presentational and does not create a section. `Section` creates a semantic `<section>` with its own `<header>` and an H2 default heading level.
- **Resource details:** `SectionOfResourceDetails` consistently presents Notes, including an explicit empty value. `ListOfDescriptions` and `ItemOfListOfDescriptions` render read-only key/value metadata using `<dl>`, `<dt>`, and `<dd>`.
- **Collections:** all collection tables use the shared TanStack DataTable engine. `DataTableOfEntities` is the adapter for common entity tables; feature tables provide their columns, filters, and mobile-row renderers. See the [DataTable guide](../src/shared/components/collections/data-table/README.md).
- **Naming:** application-owned compound identifiers put the head noun first, followed by a relationship preposition and its subject (for example, `DataTableOfEntities`, `SectionOfResourceDetails`, and `columnsOfProject`). See [Naming conventions](naming-conventions.md).

## Entity capabilities and data rules

### Projects

A Project has a name and notes. Project names are globally unique. A Project can own Prototypes; deleting it cascades to its Prototypes and their Variant catalogues.

### Prototypes

A Prototype belongs to one Project and has a name, notes, a normalized source filename, and immutable source content. Creation reads a selected `.lud` file as text and sends its text and original filename to Rust. Rust normalizes the filename and enforces the authoritative input limits.

Prototype source content is preserved exactly and cannot be changed after creation. During creation, Rust asks the Kotlin sidecar to inspect the source and compile unique option/ruleset configurations. The Prototype and its successfully compiled catalogue (including origins, activation defaults, and candidate diagnostics) are inserted in one SQLite transaction. A Prototype is not persisted if no configuration compiles successfully. Editing Prototype metadata does not regenerate the catalogue. Prototype names are unique within their Project.

### Variants

Variants are generated configurations belonging to one Prototype. Compiled configuration, fingerprints, metadata, and provenance are immutable; designer names, notes, and activation are mutable under separate rules. Variant reads come from the owning Prototype catalogue. The [Variant frontend guide](../src/features/variants/README.md) documents the UI workflow; the [Rust Variant guide](../src-tauri/src/features/variants/README.md) documents catalogue generation, domain rules, and persistence.

## Validation, persistence, and generated contracts

- Project and Prototype names are required, trimmed, and limited to 40 extended grapheme clusters. Variant names use the same rules when present.
- Notes preserve whitespace and are limited to 4,000 extended grapheme clusters.
- Rust validation is authoritative. Generated TypeScript rules and frontend counters mirror the limits for immediate feedback.
- SQLite enforces entity relationships and uniqueness constraints. The Prototype content trigger prevents source updates.

SQLite schema changes live under `src-tauri/migrations/`; migration history and local database reset guidance are documented in the [Rust Variant guide](../src-tauri/src/features/variants/README.md). Released migrations should be additive and immutable.

Specta generates frontend contracts under `src/shared/api/generated/{projects,prototypes,variants}/`. Each feature exports command, rule, name, and error bindings. Treat these files as generated output: change the Rust contract and regenerate the bindings instead of editing generated TypeScript manually.

## Rust organization and conventions

Rust is organized as a feature-oriented modular monolith. `src-tauri/src/features/projects/`, `prototypes/`, and `variants/` are sibling domain features. Prototype creation orchestrates catalogue generation, while Variant catalogue rules and persistence are owned by the Variants feature.

`src-tauri/src/app/` registers commands, manages application state, and exports Specta bindings. `src-tauri/src/infrastructure/` owns database setup and logging. `src-tauri/src/integrations/ludii.rs` owns sidecar startup, process I/O, JSON-RPC framing, Ludii inspection/compilation adaptation, and shutdown.

Persisted feature entities use named attribute objects for construction and typed change objects for multi-field updates. See [Entity construction and change conventions](../src-tauri/src/features/conventions-of-entity-api.md).

## Development-only feedback controls

Local route-state and query-state overrides live under `src/app/development/`. They exercise the real route/query loading and error boundaries and are disabled outside development builds. Keep changes to those local files out of production behavior.
