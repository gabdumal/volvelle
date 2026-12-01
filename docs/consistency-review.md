# Consistency review

This review records the repository structure and the cleanup applied to the current source snapshot.

## Structure retained

The existing feature-first organization is sound and was kept intact:

- `client/src/features/<feature>/` owns feature APIs, queries, mutations, routes/pages, forms, tables, and local state.
- `client/src/shared/` owns cross-feature primitives, form infrastructure, API transport, reusable UI, and the TanStack DataTable engine.
- `client/src-tauri/src/features/<feature>/` owns Rust domain models, DTOs, validation, operations, persistence, commands, and feature errors.
- `client/src-tauri/src/integrations/` owns process/RPC adapters; these should not take over domain policy.
- `ludii-service/modules/transport` owns the Kotlin/RPC contracts, while `modules/service` implements the Ludii adapter and `modules/app` owns process entry points.

No broad folder moves were made: most proposed moves would change discoverability without improving ownership boundaries. Generated API and route-tree files remain generator-owned.

## Changes made

- Added a repository-root `.editorconfig` for consistent UTF-8, LF, final-newline, and language-specific indentation rules. The Ludii service's more specific Kotlin settings remain authoritative in its nested `.editorconfig`.
- Added the sentence-case entity-name rule and noun-first identifier rule to `docs/conventions.md`.
- Normalized ordinary prose references to domain entities (`project`, `prototype`, `variant`, `simulation`, `trial`, `agent`, `player`, and `game`) across Markdown guides and application messages. Entity nouns are capitalized only when they naturally begin a sentence or label. Proper names and external library/API symbols remain unchanged.
- Corrected the variant provenance error to `A variant must have at least one provenance origin.` and added a regression test. Shared not-found messages now have assertions for lowercase entity nouns, and project/prototype name-validation schemas pass lowercase common nouns so their validation messages do too.
- Project and prototype name-validation schemas now pass lowercase common nouns into the shared schema factory, so generated validation messages follow the same sentence-case rule.
- Extracted duplicated text-input and textarea field mechanics into `FieldForString`. The wrappers retain their specific public props and the input's trimmed grapheme-count behavior; the prototype file picker remains specialized and feature-owned.
- Renamed application-owned diagnostic fields to noun-first names across Kotlin DTOs, their producers, and tests. The matching Rust Ludii-discovery DTO now emits `nameOfGame`/`countOfPlayers` and accepts `gameName`/`playerCount` as legacy input aliases.
- Renamed variant table count values and the generic DataTable result-count props to explicit noun-first names.
- Added SQLite migration `0003_sentence_case_entity_names.sql` to update trigger error messages without rewriting the existing `0002` migration. Added a schema test for the messages.
- The old `0002_simulations.sql` trigger literals remain in migration history by design; migration `0003` recreates the active triggers with sentence-case entity nouns for both fresh and existing databases.
- Restored PascalCase declarations for the Rust `Project`, `Prototype`, `Variant`, `Simulation`, and `Trial` domain types. Type declarations must follow Rust type casing even though natural-language prose uses lowercase entity nouns.

## Deliberate non-changes

- The React project/prototype forms already share `useFormForEntity`, `FieldForText`, and `FieldForTextarea`; the variant table already uses the shared DataTable engine. These were not replaced with a more generic configurable form/table framework.
- The `.lud` file picker remains a feature component because file reading, cancellation, race protection, and source-filename synchronization are specific to prototype creation/editing.
- SQL table and column names already follow the repository's noun-first convention. Existing migrations are immutable; changes to schema behavior or error strings go through forward migrations.
- Phase 2 JSON fields `playerNumber`, `agentSlot`, `winnerPlayerNumber`, and `totalThinkingTimeMilliseconds` remain unchanged in the production one-trial wire contract and its generated TypeScript representation. Renaming them safely requires a coordinated Kotlin/Rust/SQLite/Specta migration, including compatibility for persisted result JSON. They are documented as compatibility debt rather than changed on only one side of the boundary.
- Renamed the internal Rust trial-seed purpose field to `slot_of_agent`; it does not cross the wire contract and therefore needed no compatibility layer. Updated application-owned player-to-agent prose to use lowercase `agent` mid-sentence.
- Extended shared-message tests to assert that dynamic entity names remain lowercase within sentences (for example, `The variant was not found.`).

## Validation limits

The source tree was inspected statically. This environment does not contain Cargo/rustfmt, pnpm or `node_modules`, and it provides Java 21 while the Ludii Gradle build requires Java 25. Therefore Rust, frontend, and full Kotlin build/test suites were not executed here. The added/updated tests must be run in the project's supported toolchains before merging.
