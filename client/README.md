# Volvelle

A local-first workspace for tabletop game designers to organize a game and its immutable `.lud` prototypes.

## v2 scope

- **Project:** a game design with a name and notes.
- **Prototype:** the backend model for an immutable version of a game's `.lud` source, with editable name and notes. The planned import flow stores UTF-8 text, not the original file.
- **Not included:** Variants, simulation execution, simulation results, and analysis charts.

## Architecture

- **Desktop:** Tauri 2.
- **Backend:** Rust functional modular monolith, SQLite, and SQLx migrations.
- **IPC:** Tauri Specta generates TypeScript commands and DTOs from Rust contracts.
- **Frontend:** React, TypeScript, Vite+, TanStack Router, Query, and Form. Project and Prototype collections, detail pages, creation, editing, and deletion are implemented; Variants, simulations, and analysis remain out of scope.
- **UI:** Base UI, shadcn components, Tailwind CSS, Atkinson Hyperlegible fonts, and Tabler icons.
- **LudiiService:** the independent Kotlin/JVM process and JSON-RPC bootstrap is retained and initialized at startup, but is not used by Project or Prototype operations.

## Development

Requirements: Node.js and pnpm versions supported by `package.json`, Rust stable with Cargo, Tauri 2 platform prerequisites, and Java 25+ for the optional LudiiService runtime.

```sh
pnpm install
pnpm tauri dev
```

Tauri's dev/build commands regenerate bindings in `src/shared/api/generated/`; do not edit generated files. `pnpm dev` starts the frontend without regenerating bindings. `pnpm build` runs frontend checks and builds; use `pnpm tauri build` for a desktop build.

Development lifecycle states are configured in `src/app/development/route-state-overrides.local.ts` and `query-state-overrides.local.ts`. Route overrides test route loading and error boundaries. Query overrides hold a shared resource query before its API call; for example, set `projects:list` to `pending` to show the list's Suspense fallback. These overrides are disabled in production. A query with successful cached data may need its cache cleared or the app restarted before a pending override takes effect.

## Checks

Run frontend checks from the repository root:

```sh
pnpm check
pnpm test
pnpm build
```

Run backend checks from `src-tauri/`:

```sh
cargo fmt --check
cargo test
cargo check
```

The Rust tests include validation and model tests, SQLite integration tests, Specta contract tests, and Ludii Java-version parser tests.

## Data and contracts

The database lives in Tauri's application data directory as `volvelle.sqlite3`. The current pre-release schema is consolidated in `src-tauri/migrations/0001_initial_schema.sql`; it creates Projects and Prototypes, their primary keys and uniqueness indexes, required columns, the cascading Project foreign key, and the immutable Prototype content trigger. Name-length validation belongs to the Rust domain layer, not SQL. Future released migrations should be additive and immutable. This intentionally resets the pre-release migration history; remove any existing `volvelle.sqlite3` and its `-wal`/`-shm` sidecar files from Tauri's application data directory before running this schema. It is not an in-place upgrade and does not preserve records created by the previous migration set.

Project names are globally unique. Prototype names are unique within their parent Project. Both use Unicode normalization and full Unicode case folding for uniqueness.

- Project create/update requests contain `name` and `notes`; list commands return summary DTOs, while create/get/update return the Project DTO.
- Prototype create requests contain `idOfProject`, `name`, `notes`, and `content`. Update requests contain `idOfProject`, `idOfPrototype`, `name`, and `notes`; unknown fields are rejected and content cannot be updated.
- Prototype operations are scoped by the parent Project. List/create/update return summary DTOs without content; only get returns the full DTO.

## LudiiService

The bootstrap in `src-tauri/src/integrations/ludii.rs` handles Java discovery, resource resolution, process startup, Content-Length JSON-RPC framing, output processing, and shutdown. `prepare-ludii-service.sh` stages the service distribution under `src-tauri/resources/ludii-service/`.
