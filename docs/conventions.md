# Engineering conventions

These conventions apply to application-owned code and contracts across TypeScript, Rust, Kotlin, and SQL. External framework/library names remain as defined by their owners.

## Naming

Use **head noun + relationship preposition + subject** for application-owned compound identifiers. Put the concept being defined first, then express its relationship accurately. `Of`, `For`, `From`, `To`, `With`, `By`, and `In` are all valid; do not force `Of` where another preposition is clearer.

| Purpose | Preferred | Avoid |
|---|---|---|
| Table for entities | `DataTableOfEntities` | `EntityDataTable` |
| Button for an entity name | `ButtonForEntityName` | `EntityNameButton` |
| Link to a Variant | `LinkToVariant` | `VariantNameLink` |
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

## Rust entity construction and changes

Persisted feature entities use named attribute objects for construction and named change objects for multi-field mutations:

- `Entity::build(attributes)` creates an entity and assigns a new identifier.
- `Entity::reconstitute(id, attributes)` restores an entity with its stored identifier.
- Both paths consume the same `AttributesOfEntity` type and apply the same validation.
- Multi-field edits use an entity-specific `ChangesOfEntity`; the entity validates the complete proposed change before mutating state.
- Immutable identity, relationships, and Prototype source content are excluded from change objects.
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
