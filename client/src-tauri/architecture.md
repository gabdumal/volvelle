# Rust backend architecture

## Principles

- Functional modular monolith with feature-oriented modules and vertical-slice operations.
- Rust owns validation, relationships, and persistence; SQLite is the source of truth.
- Tauri commands are thin typed IPC boundaries; Specta generates the TypeScript contracts.
- Keep external integrations in explicit modules. Reuse small functions without hiding feature-specific behavior.

## Modules

- `app/`: startup, managed state, and Specta registration.
- `features/projects/`: Project model, validation, operations, persistence, DTOs, errors, commands, rules, and names.
- `features/prototypes/`: corresponding Prototype behavior.
- `infrastructure/`: database setup and logging.
- `integrations/ludii.rs`: retained LudiiService process and JSON-RPC bootstrap.
- `shared/domain/`: typed IDs, canonical names, entity names, and grapheme validation.
- `shared/messages.rs`: user-facing messages composed from `NamesOfEntity`.

## Naming and generated contracts

Use noun-first names such as `NameOfProject`, `DtoOfSummaryOfPrototype`, and `NAMES_OF_PROJECT`. Each feature defines its own `NAMES_OF_*`; shared message helpers consume `NamesOfEntity`. `ENTITY_KEY` is not part of the model.

Specta writes feature-specific bindings to `src/shared/api/generated/{projects,prototypes}/`. Each feature exports flat `commands.ts`, `rules.ts`, `names.ts`, and `errors.ts` files; there is no generated root index. Tauri's dev/build commands run `export_bindings` before the frontend toolchain. Do not edit generated files manually. Error codes are stable strings exposed as readonly constant objects.

## Domain and persistence rules

- A Project has a name and notes. A Prototype belongs to a Project and has a name, notes, and exact source content.
- Names are trimmed; notes preserve whitespace. Both are validated by grapheme count. Prototype content is preserved exactly, except all-whitespace content is rejected.
- Prototype metadata updates cannot change content. Prototype get/update/delete operations require both Project and Prototype IDs.
- List/create/update Prototype commands return summary DTOs without content; only Prototype get returns the full DTO.
- Project deletion cascades to Prototypes. Project names are globally unique; Prototype names are unique within a Project.
- Name uniqueness uses NFD normalization and full Unicode case folding. SQLite unique indexes remain authoritative.

## Errors and schema

Internal errors use `thiserror`. IPC errors are feature-specific serializable contracts containing a stable code, message, and optional field. Storage diagnostics are logged internally, not exposed to users.

The canonical pre-release schema is defined in `migrations/0001_initial_schema.sql`. It creates both entity tables, required columns, primary keys, Unicode-aware uniqueness indexes, the cascading Project foreign key, and the trigger that makes Prototype source content immutable. Name length and other domain validation are enforced by Rust value objects and feature operations, not duplicated in SQL. This is a deliberate pre-release baseline reset, not an in-place upgrade. Delete any existing `volvelle.sqlite3` database and its `-wal`/`-shm` sidecar files before first launch with this schema. Future released schema changes should use additive migrations.

## LudiiService

The service is started during app setup but is not used by v2 Project or Prototype operations. Keep its Java discovery, resource resolution, child-process, JSON-RPC framing, output, shutdown, and integration-test behavior when changing unrelated features.
