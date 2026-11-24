# Volvelle

A local-first workspace for tabletop game designers to organize a game and its immutable `.lud` prototypes.

## Current v2 scope

- **Project:** a game design, with a name and notes.
- **Prototype:** an immutable version of a game's `.lud` source content, with editable name and notes. The selected `.lud` file is read by the frontend; only its UTF-8 text content is sent to and stored by Rust. The original file is never copied into application storage.
- **Future scope:** Variants, simulation execution, simulation results and analysis charts are deliberately not implemented in v2.

## Architecture

- **Desktop:** Tauri 2.
- **Backend:** Rust, organized as a functional modular monolith with feature-oriented modules and vertical-slice operations.
- **Persistence:** SQLite + SQLx, with embedded migrations.
- **IPC contracts:** Tauri Specta generates TypeScript commands and types from Rust.
- **Frontend:** React + TypeScript + Vite. The existing frontend files in this archive are retained as a visual/source reference; they still use the previous API shape and will be restructured separately.
- **Development:** Tauri Dev Invoke remains enabled only for debug builds.
- **LudiiService:** the existing independent Kotlin/JVM process and JSON-RPC bootstrap is retained. It is initialized at application startup but is not used by Project or Prototype features in v2.

## Development setup

Requirements:

- Node.js version accepted by `package.json`.
- pnpm version specified by `package.json`.
- Rust stable toolchain with Cargo.
- Tauri 2 platform prerequisites.
- Java 25+ to start the optional LudiiService runtime.

```sh
pnpm install
pnpm tauri:bindings
```

`pnpm tauri:bindings` compiles the Rust Specta exporter and writes generated contracts to `src/shared/api/generated/`. Do not edit generated files manually.

**Frontend transition note:** the existing `src/` tree is included as a visual and styling reference. It still consumes the previous API and has not yet been rewritten for the v2 contracts. Consequently, `pnpm dev`, `pnpm build` and the Tauri dev/build commands are not expected to work until the React client is rebuilt in the next step. The Rust backend and binding exporter are the focus of this archive.

Tauri's before-dev and before-build hooks invoke `prepare-ludii-service.sh`. The script looks for the sibling `../ludii-service` project. When it is absent, packaging is skipped and the core Project/Prototype application remains available; the runtime reports LudiiService as unavailable.

## Backend checks

Run from `src-tauri/`:

```sh
cargo fmt --check
cargo test
cargo check
```

The Rust test suite includes pure validation/model tests, integration tests against isolated temporary SQLite databases, Specta contract tests, and the retained Ludii Java-version parser tests. The uploaded lockfile is retained to preserve existing resolved versions; because the manifest now adds `tracing-subscriber` and removes unused dependencies, run `cargo check` once to refresh `Cargo.lock` and commit the updated lockfile.

## Data and migrations

The SQLite database is stored in Tauri's application data directory as `volvelle.sqlite3`.

Existing databases are migrated forward:

- `0003` renames Project/Prototype `description` columns to `notes` and Prototype `ludeme` to `content`.
- `0004` adds a database trigger that rejects changes to Prototype content.

Project names are globally unique using Unicode normalization and full Unicode case folding. Prototype names are unique within their parent Project. The database unique indexes remain authoritative.

## Important contracts

- Project create/update requests contain `name` and `notes`.
- Prototype create requests contain `idOfProject`, `name`, `notes` and `content`.
- Prototype update requests contain `idOfProject`, `idOfPrototype`, `name` and `notes`; unknown fields are rejected, and content cannot be updated.
- Prototype get operations are scoped by both Project and Prototype identifiers.
- Project list commands return `SummaryOfDtoOfProject`.
- Prototype list, create and metadata-update commands return `SummaryOfDtoOfPrototype`, which intentionally excludes content. Only the detail command returns `DtoOfPrototype` with source content.

## LudiiService preservation

The LudiiService bootstrap is located at `src-tauri/src/integrations/ludii.rs`. It retains Java discovery/version checks, resource resolution, child-process startup, Content-Length JSON-RPC framing, stdout/stderr processing and shutdown. The service distribution is staged under `src-tauri/resources/ludii-service/` by `prepare-ludii-service.sh`.
