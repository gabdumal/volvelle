# Engineering conventions

## Language and names

- Entity names are ordinary nouns in prose: write “a variant” mid-sentence and “A variant” at the beginning of a sentence. Do not capitalize a noun specially because it names a domain entity.
- Code symbols retain language casing: Rust/Kotlin types use PascalCase; Rust fields/functions use `snake_case`; Kotlin/TypeScript fields and functions use `camelCase`; TypeScript components/types use PascalCase; filenames use kebab-case.
- Prefer noun-first relationship names: `[noun][of/to/from/with/etc.][noun]`. Examples: `nameOfGame`, `countOfPlayers`, `slotOfAgent`, `indexOfDeclaration`, `totalThinkingTimeInMilliseconds`. Use the same semantic name at every boundary.
- Use `count` for quantities and `number` for an individual player's index. Do not invent synonyms for the same concept across layers.
- User-facing sentences use sentence case. Keep product names and actual type/API symbols in their defined casing.

## Boundaries and composition

- Keep domain-specific logic in its feature. Promote code to `shared/` only when it has multiple real consumers or is a stable cross-feature primitive.
- Keep React components presentational. Feature API/query/mutation modules own server-state access; Rust owns authoritative validation, lifecycle, and persistence policy.
- Extract shared components when behavior is genuinely shared, including validation display, descriptions, counters, accessibility wiring, and error presentation. Keep feature-specific interactions in the feature.
- Prefer small composed components over components with many feature flags. Avoid abstractions that only hide a few unrelated lines.
- Reuse the shared data-table engine and form primitives; do not reimplement sorting, filtering, pagination, or field-state presentation per entity.
- Rust entities use `build(attributes)` for new values and `reconstitute(id, attributes)` for persisted identity. Keep constructor attributes in named structs rather than long positional argument lists.

## Contracts and persistence

- Rust is authoritative for Tauri DTOs and application rules. Kotlin DTOs mirror the JSON-RPC contract exactly. Frontend schemas and call sites must match the generated TypeScript API.
- Use one current wire name. Do not add deserialization aliases, alternate field names, or compatibility annotations. When a serialized field changes, update every producer, consumer, and test in the same change.
- Keep JSON boundaries strict: reject unknown fields and use one field name per concept. Do not preserve runtime aliases. During active development, persisted JSON follows the current contract; reset the local database when a contract change invalidates old development records.
- Keep the active-development schema in three ordered feature migrations: `001_projects_and_prototypes.sql`, `002_variants.sql`, and `003_simulations.sql`. Because the application is pre-release, update/restructure these migrations directly when the schema changes; developers reset their local database instead of maintaining upgrades for discarded development data. Once the schema is released to users, switch to append-only migrations.
- Generate files with their owning tool. Specta TypeScript bindings, route trees, and other generated artifacts must not become independent sources of truth. Regenerate after changing their source contracts.

## Tests and documentation

- Test behavior at the owning boundary: domain validation in Rust, JSON shape in contract tests, real worker framing in the app-module process test, and user-visible behavior in frontend tests.
- Prefer fixtures and injectable boundaries over long sleeps, global state, or duplicated test implementations.
- Keep documentation to the canonical architecture, development, conventions, and roadmap guides. Put detailed experimental observations in the focused Phase 0 report; do not duplicate implementation briefs or handoff documents.
- Describe what is implemented separately from what has actually been built and tested. Never label an acceptance gate complete without running it on the supported toolchain.
