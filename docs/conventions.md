# Engineering conventions

These conventions apply to application-owned code and contracts across TypeScript, Rust, Kotlin, and SQL. External framework/library names remain as defined by their owners.

## Naming

Use **head noun + relationship preposition + subject** for application-owned compound identifiers. Put the concept being defined first, then express its relationship accurately. `Of`, `For`, `From`, `To`, `With`, `By`, and `In` are all valid; do not force `Of` where another preposition is clearer.

| Purpose | Preferred | Avoid |
|---|---|---|
| Table for entities | `DataTableOfEntities` | `EntityDataTable` |
| Button for an entity name | `ButtonForEntityName` | `EntityNameButton` |
| Link to a variant | `LinkToVariant` | `VariantNameLink` |
| Configuration fingerprint | `FingerprintOfConfiguration` | `ConfigurationFingerprint` |
| Project construction attributes | `AttributesOfProject` | `ProjectAttributes` |
| Metadata of a game | `MetadataOfGame` | `GameMetadata` |
| Count of candidates | `countOfCandidates` | `candidateCount` |
| Options in effect | `optionsInEffect` | `effectiveOptions` |

Casing and filenames:

- TypeScript components, classes, and types use PascalCase. Functions, hooks, and values use lower camelCase.
- TypeScript source filenames use kebab-case and reflect the exported concept, such as `data-table-of-entities.tsx`.
- Rust types use PascalCase; functions and values use snake_case while preserving the same word order.
- Kotlin application-owned types and local values follow the same word order. Action-oriented functions remain verb-first.
- Constants use the repository's uppercase-underscore convention.
- Use `PropsOf...` for component props, `DtoOf...` for DTOs, and the repository's established domain contract names.

Keep external names such as TanStack's `queryKey` and Ludii methods such as `gameOptions()` unchanged. Use one canonical term for one concept across Rust, Kotlin, generated TypeScript, API schemas, and SQL. Legacy serialized keys may remain as explicit deserialization aliases or negative compatibility tests, but must not be emitted as canonical output.

### Prose and interface copy

Domain entity names are ordinary common nouns in prose, not product names or honorifics. Capitalize them only when normal sentence capitalization requires it; do not title-case an entity merely because it is a domain type. Prefer `A variant must have at least one provenance origin.` and `The project was not found.`, not `A Variant...` or `The Project...`. Keep proper product and library names such as `Volvelle`, `Ludii`, and `SQLite` capitalized. Use sentence case for messages, descriptions, placeholders, and navigation labels; reserve title case for proper names and externally defined labels.

### Naming order

For application-owned compound identifiers, put the concept being named first and its relationship next: `[head noun]Of/For/From/To/With/In[related noun]`. Preserve that order across casing styles (`DtoOfVariant`, `dto_of_variant`, `DtoOfVariant`). Use verb-first names only for actions and lifecycle operations (`createProject`, `create_project`, `createProject()`); do not reverse a type or value name to imitate an action.

## Rust entity construction and changes

Persisted feature entities use named attribute objects for construction and named change objects for multi-field mutations:

- `Entity::build(attributes)` creates an entity and assigns a new identifier.
- `Entity::reconstitute(id, attributes)` restores an entity with its stored identifier.
- Both paths consume the same `AttributesOfEntity` type and apply the same validation.
- Multi-field edits use an entity-specific `ChangesOfEntity`; the entity validates the complete proposed change before mutating state.
- Immutable identity, relationships, and prototype source content are excluded from change objects.
- Narrow domain operations may use a more specific object, such as `AnnotationsOfVariant`.
- Single scalar controls such as `Variant::set_active(bool)` remain scalar operations.

Current entities follow this pattern:

| Entity | Construction attributes | Editable operations |
|---|---|---|
| `Project` | `AttributesOfProject` | `ChangesOfProject` |
| `Prototype` | `AttributesOfPrototype` | `ChangesOfPrototype` (name, notes, source filename only) |
| `Variant` | `AttributesOfVariant` | `AnnotationsOfVariant` and activation |

Persistence adapters use the same attribute objects when reconstituting stored entities. Application operations and transport DTOs map external values into these domain objects.

## Frontend composition

- Feature-owned code belongs in the corresponding `client/src/features/<feature>/` directory. Shared behavior belongs in `client/src/shared/`.
- `Page` provides the page layout inside the application `<main>` landmark.
- `HeadingBlock` is presentational; it renders a heading and optional subtitle but does not create a semantic section.
- `Section` creates a semantic `<section>` with its own header and an H2 default heading level.
- `SectionOfResourceDetails` renders Notes consistently, including an explicit empty value.
- `ListOfDescriptions` and `ItemOfListOfDescriptions` use semantic `<dl>`, `<dt>`, and `<dd>` markup for read-only key/value metadata.
- TanStack Query owns server-state caching. Mutation hooks are responsible for the relevant cache synchronization/invalidation.
- Route search state should own shareable/navigation-relevant state. Keep transient drafts in the nearest feature/workspace that owns their lifecycle.

## Collection tables

All collection tables use the shared TanStack DataTable engine in `client/src/shared/components/collections/data-table/`.

- `core/` owns the table instance, enabled features, state, and shared types.
- `columns/` contains reusable column factories and sortable headers.
- `controls/` contains search, filters, bulk actions, results, and pagination.
- `views/` renders the table, optional mobile-card representation, and loading skeletons.
- `layout/` contains the bordered, width-constrained, horizontally scrollable frame.

The shared DataTable owns sorting, pagination, column filters, and local or controlled search. Search is represented by a hidden `search` column so it participates in the same filtering model as feature filters. Feature code provides visible columns, hidden filter columns, domain-specific filter functions, and row rendering. `DataTableOfEntities` is the adapter for entity tables that share Name/Notes columns and a mobile-row renderer.

## Generated contracts and migrations

Specta-generated TypeScript files under `client/src/shared/api/generated/` must be regenerated from Rust contracts; do not edit them manually.

Rust Tauri command DTOs, Kotlin JSON-RPC DTOs, frontend schemas/call sites, error codes, and persisted SQL identifiers are coordinated contracts. When changing one, update both sides of the boundary and their tests together.

Do not rewrite a released SQL migration. Add a forward migration that preserves existing data. The current `0001_initial_schema.sql` is the repository's initial schema baseline.

## Component boundaries and duplication

- Keep domain-specific behavior in its feature folder. Promote code to `shared/` only when it has more than one real consumer or represents a stable cross-feature primitive.
- Shared components own repeated presentation mechanics and accessibility behavior; feature components provide domain labels, data, columns, filters, and callbacks.
- Extract repeated form-field behavior into shared controls when validation state, error presentation, descriptions, counters, and ARIA wiring are the same. Keep specialized inputs (such as the `.lud` file picker) feature-owned when their interaction model is unique.
- Prefer small composed components over a single component with many feature-specific flags. Do not create a generic abstraction merely to remove a few lines when the underlying behavior is not actually shared.
- Keep server-state access in feature API/query/mutation modules, domain policy in Rust, and presentation in React. Components should not independently duplicate command invocation, cache invalidation, validation rules, or persistence policy.
- Prefer a shared pure helper for repeated transformations. Keep orchestration in the owning hook/service rather than copying it into each caller.

## Contract and generated-code changes

Use noun-first names for new application-owned DTO fields and values (`countOfPlayers`, `nameOfGame`, `slotOfAgent`). When changing an existing serialized field, update every producer and consumer in the same change. Preserve legacy input only with explicit deserialization aliases where compatibility is required. Regenerate Specta TypeScript output and route-tree output with their owning generators; never patch generated files manually.

Some established Phase 2 trial JSON names (`playerNumber`, `agentSlot`, `winnerPlayerNumber`, and `totalThinkingTimeMilliseconds`) remain in the current wire contract. They are intentionally not renamed in an isolated cleanup: Rust persists parts of this result and Specta generates the frontend contract. Renaming them requires one coordinated Rust/Kotlin/SQLite/Specta migration, including compatibility for existing persisted result JSON, regenerated frontend types, and updated worker fixtures. Internal names that do not cross this boundary should still follow the noun-first convention.
