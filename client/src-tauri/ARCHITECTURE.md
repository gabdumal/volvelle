# Rust backend architecture (v2)

## Principles

- Functional modular monolith.
- Feature-oriented modules and vertical-slice operations.
- Functional composition; avoid class hierarchies and unnecessary service/repository frameworks.
- Rust is authoritative for validation, relationships and persistence.
- SQLite is the durable source of truth.
- Tauri commands are thin, typed IPC boundaries.
- Tauri Specta generates TypeScript bindings from Rust contracts.
- External integrations remain behind explicit integration modules.
- Reuse behavior through small functions and shared components without hiding feature-specific meaning.

## Naming

- Prefer noun-first names such as `NameOfProject`, `DtoOfSummaryOfPrototype` and `NAMES_OF_PROJECT`.
- Use `NamesOfEntity` to centralize singular/plural names and the phonetic indefinite article (`a` or `an`).
- Each feature defines its own `NAMES_OF_*` constant.
- Use those constants in shared message-formatting helpers and feature-specific error mapping.
- `ENTITY_KEY` is intentionally not part of the model.

## Module responsibilities

- `app/`: startup, Tauri-managed state and Specta registration.
- `features/projects/`: Project model, validation, operations, SQLx persistence, DTOs, errors, commands, rules and names.
- `features/prototypes/`: Prototype model, validation, operations, SQLx persistence, DTOs, errors, commands, rules and names.
- `infrastructure/`: database initialization and logging.
- `integrations/ludii.rs`: preserved LudiiService process and JSON-RPC bootstrap.
- `shared/domain/`: typed IDs, Unicode-aware canonical names, entity names and grapheme validation.
- `shared/messages.rs`: composable user-facing message formatting using `NamesOfEntity`.

## Generated TypeScript bindings

Bindings are generated into feature-specific directories:

```text
src/shared/api/generated/
  projects/
    commands.ts  # command wrappers and their DTO/error/request types
    rules.ts
    names.ts
    errors.ts

  prototypes/
    commands.ts  # command wrappers and their DTO/error/request types
    rules.ts
    names.ts
    errors.ts
```

There is no generated root `index.ts`. Each feature owns its command wrappers and exported constants in separate flat files. The Tauri `beforeDevCommand` and `beforeBuildCommand` invoke `export_bindings` before the frontend toolchain runs, so generated files are present before TypeScript/Vite resolves imports. Each command file contains the types referenced by that feature's commands, including request DTOs, response DTOs and command errors.

Error codes are exported as readonly constant objects, for example `ERROR_CODES_OF_PROJECT`, rather than string-union enums. Command error DTOs carry a `string` code whose values are selected from those constants.

## Domain and persistence rules

- A Project has a name and notes.
- A Prototype belongs to one Project and has a name, notes and exact source content.
- Names are trimmed and validated by grapheme count.
- Notes preserve whitespace and are validated by grapheme count.
- Prototype content is preserved exactly, except that all-whitespace content is rejected.
- Prototype metadata updates never include source content.
- Prototype get/update/delete operations are scoped by Project ID and Prototype ID.
- Summary DTOs follow the requested form: `DtoOfSummaryOfProject` and `DtoOfSummaryOfPrototype`.
- Prototype create requests accept source content; update requests reject unknown fields and do not contain a content field.
- IPC error codes are exported through `ERROR_CODES_OF_PROJECT` and `ERROR_CODES_OF_PROTOTYPE`.
- Project deletion cascades to its Prototypes.
- Project names are globally unique; Prototype names are unique within a Project.
- Canonical name keys use Unicode NFD normalization and full Unicode case folding.

## Error contracts

Rust internal errors use `thiserror` with descriptive variants such as `NameIsRequired`, `NameIsTooLong`, `NameIsDuplicate`, `NotesAreTooLong`, `ProjectWasNotFound` and `StorageError`.

IPC errors are serializable feature-specific contracts with a `code`, `message` and optional field. Error codes are stable strings exposed as generated `as const` objects. Storage diagnostics are logged internally and are not exposed to users. Shared message helpers use `NamesOfEntity` so singular and plural terminology remains consistent.

## Database migrations

- `0001_create_projects.sql`: initial Projects table.
- `0002_create_prototypes.sql`: initial Prototypes table and cascading Project foreign key.
- `0003_rename_description_and_ludeme_to_notes_and_content.sql`: forward-compatible column renames.
- `0004_protect_prototype_content.sql`: trigger preventing Prototype content mutation.

Do not edit already-applied migrations. Add a new migration for future schema changes.

## LudiiService

The existing Java process discovery, resource resolution, Tauri shell child process, RPC framing and shutdown logic are retained in `integrations/ludii.rs`. The service is started during application setup but is not invoked by v2 Project or Prototype operations. Keep its integration tests when modifying unrelated backend features.
