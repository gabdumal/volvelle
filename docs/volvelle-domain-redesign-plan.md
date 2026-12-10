# Volvelle Domain Redesign — Implementation Plan

## Overview

The redesign will be executed in exactly four sequential phases:

1. **Kotlin — Ludii integration and contracts**
2. **SQL — New database baseline**
3. **Tauri — Rust domain and application backend**
4. **Vite — Frontend and generated contracts**

Each phase must pass its own validation before the next begins. Kotlin establishes the inspection and compilation contracts; SQL establishes the persistence structure; Tauri implements the authoritative domain and APIs; Vite consumes the generated contracts and presents the new model.

## 1. Target Domain Model

```text
Project
└── Prototype
    ├── Immutable Ludii source
    └── Immutable inspection
        ├── Options
        │   └── Items
        ├── Origins
        │   ├── Default game
        │   │   └── Per-Option definitions
        │   └── Rulesets
        │       └── Per-Option definitions
        │           ├── Fixed
        │           └── Variation
        └── Variants
            ├── One selected Item per Option
            ├── Matching Origins
            └── Simulations
                └── Trials
```

The domain concepts are:

- **Option:** A named option declared in the Ludii description.
- **Item:** A possible choice belonging to an Option.
- **Origin:** Either the Default game or a named ruleset. It defines a base Item and the Items permitted for every Option.
- **Variant:** One complete selection of exactly one Item per Option, associated with every Origin that permits that selection.

### 1.1. Option

An Option has an ID, name, declaration order, and list of Items.

Volvelle must not model option categories, arguments, argument groups, tags, or argument expressions.

### 1.2. Item

An Item has an ID, owning Option ID, name, nullable description, and declaration order.

Only the Item's name and description are retained as Ludii-derived semantic information. Declaration order is structural metadata used to preserve source ordering. Item arguments, tags, priority, menu-heading paths, and other metadata are not stored or displayed.

### 1.3. Origin

An Origin represents either:

- The Default game.
- A named ruleset.

It has an ID, kind (`defaultGame` or `ruleset`), display name, declaration order, and exactly one definition for every Option.

Each per-Option definition contains:

| Property | Meaning |
|---|---|
| Selection mode | `fixed` or `variation` |
| Base Item | The Item selected by default for this Origin |
| Allowed Items | Every Item permitted by this Origin |

Rules:

- The Default game has one fixed base Item per Option.
- A fixed definition allows only its base Item.
- A variation definition allows its base Item and the Items declared by its variations.
- The base Item must always be included in its allowed set.

The base configuration and permitted variation choices are distinct information and both must be retained.

### 1.4. Variant

A Variant contains exactly one selected Item for every Option. It has no selection provenance such as default, fixed, or variable.

A Variant matches an Origin when every selected Item belongs to the corresponding Option and is allowed by that Origin's definition for that Option:

\[
V \matches O \iff \forall o \in Options(P),\ selection(V,o) \in allowed(O,o)
\]

A Variant can match zero, one, or multiple Origins. Matching is calculated from its complete selection, never manually selected by the user.

## 2. Concepts to Remove

Remove these concepts from Volvelle-owned domain types, persistence, contracts, and presentation:

| Existing concept | Treatment |
|---|---|
| `OptionCategory` | Replace with `Option` |
| `OptionCategoryOfPrototype` | Replace with `OptionOfPrototype` |
| `CategoryOfOriginDefinition` | Replace with `OptionDefinitionOfOrigin` |
| `idOfOptionCategory` | Replace with `idOfOption` |
| `categoriesOfOptions` | Replace with `options` |
| `headingsOfMenu` | Remove |
| `tagsOfArguments` | Remove |
| `ArgumentOfOptionItem` | Remove |
| Item arguments | Remove |
| Item priority | Remove |
| Option tags | Remove |
| Argument expressions | Remove |
| `optionsInEffect` | Remove |
| `options_in_effect` | Remove |
| Compiled selection strings as persisted data | Remove |
| Fixed/default provenance on Variant selections | Remove |

**Preserve:**

- `OriginDefinitionOfPrototype` (with simplified contents).
- `KindOfOriginDefinition`.
- `SelectionModeOfOriginDefinition`.
- Per-Option Origin definitions.
- Origin base Items and allowed Items.
- `OriginOfVariant` / `origins_of_variant`.
- Automatic base Variant generation.
- Variant-to-Origin matching and reconciliation.
- Origin badges, filters, and details in the UI.

The upstream Ludii API may expose category terminology. If that API requires it, keep the terminology isolated inside the Kotlin adapter; it must not leak into Volvelle-owned identifiers, DTOs, or contracts.

---

# Phase 1 — Kotlin

**Objective:** Make the Ludii integration speak the new domain language while preserving all Origin semantics. Kotlin remains an adapter to Ludii, not a second Volvelle backend.

## 1.1. Redesign inspection DTOs

Current location:

`ludii-service/modules/transport/src/main/kotlin/com/gabdumal/volvelle/transport/games/dto/`

Replace or remove:

- `OptionCategory` → `Option`
- `OptionChoice` → `Item`
- `OptionArgument` → delete
- `CategoryOfOriginDefinitionInLudiiInspection` → `OptionDefinitionOfOrigin`
- Preserve `OriginDefinitionInLudiiInspection` with simplified contents.

The contract should conceptually resemble:

```kotlin
data class Option(
    val name: String,
    val items: List<Item>,
)

data class Item(
    val name: String,
    val description: String?,
)

data class OptionDefinitionOfOrigin(
    val nameOfOption: String,
    val selectionMode: SelectionModeOfOriginDefinitionInLudiiInspection,
    val nameOfBaseItem: String,
    val namesOfAllowedItems: List<String>,
)

data class OriginDefinitionInLudiiInspection(
    val kind: KindOfOriginDefinitionInLudiiInspection,
    val displayName: String,
    val indexOfDeclaration: Int,
    val options: List<OptionDefinitionOfOrigin>,
)

data class ResponseOfLudiiGameInspection(
    val options: List<Option>,
    val originDefinitions: List<OriginDefinitionInLudiiInspection>,
)
```

Exact class names can be finalized during implementation, but the semantic contract must remain this minimal.

Remove argument expressions, argument tags, Item priority, and menu-heading paths from Volvelle-facing DTOs.

## 1.2. Rework inspection mappers

Relevant files:

- `MapperOfLudiiOptions.kt`
- `MapperOfLudiiRulesets.kt`
- `InspectorOfLudiiGame.kt`

`MapperOfLudiiOptions` extracts only Option names and Item names/descriptions.

`MapperOfLudiiRulesets` remains. It extracts:

- The Default game Origin.
- Every named ruleset.
- The base Item for each Option.
- Whether each Option is fixed or variable.
- All Items permitted by each Origin.

Preserve existing base-selection and variation-resolution semantics, including how Ludii defaults and ruleset declarations determine the base Item. Remove irrelevant priority and argument metadata.

## 1.3. Redesign compilation transport

Relevant files include:

- `RequestToCompileGame.kt`
- `ResponseOfLudiiGameCompilation.kt`
- `CompilerOfLudiiGame.kt`
- `HandlerOfGameCompilation.kt`

Compilation requests should use structured selections:

```text
Selection
├── nameOfOption
└── nameOfItem
```

Kotlin translates these pairs into Ludii's native representation internally. The conversion must not be exposed as a Volvelle domain value or persisted.

Remove `optionsInEffect` from `ResponseOfLudiiGameCompilation`. Return compilation success and diagnostics only. Keep internal verification that Ludii accepts the requested selections.

Apply the same structured-selection contract to agent discovery and simulation worker execution requests. They must not remain dependent on the old string-based configuration representation.

## 1.4. Kotlin tests

Add or adapt tests for:

- Option and Item extraction.
- Item descriptions.
- Ignoring arguments and unrelated metadata.
- Default game Origin.
- Every named ruleset.
- Fixed selections.
- Variation base Items and allowed Items.
- Conversion of structured selections into Ludii-native settings.
- Invalid or unresolvable selections.
- Successful and failed compilation.

### Phase 1 completion gate

Run from `ludii-service/`:

```bash
./gradlew ktlintFormat ktlintCheck detekt
./gradlew test
```

Verify JSON-RPC contracts are consistent across sidecar, host, and worker.

---

# Phase 2 — SQL

**Objective:** Replace the database baseline with a normalized representation of Options, Items, Origins, and Variants. The database will be dropped; there is no compatibility requirement.

Modify:

`client/src-tauri/migrations/001_initial_schema.sql`

Replace the baseline directly. Do not introduce transitional migrations or data-conversion migrations.

## 2.1. New database structure

| Table | Responsibility |
|---|---|
| `options_of_prototype` | Option names and declaration order |
| `items_of_option` | Item names, descriptions, and declaration order |
| `origin_definitions_of_prototype` | Default game and named rulesets |
| `options_of_origin_definition` | Base Item and fixed/variation mode for each Option |
| `items_allowed_by_origin_option` | Items permitted by each Origin's Option definition |
| `variants_of_prototype` | Variant identity, annotations, and fingerprint |
| `option_selections_of_variant` | Selected Item for every Option |
| `origins_of_variant` | All matching Origin associations |
| `activation_of_variant` | Existing activation state |

Existing project, prototype, simulation, execution queue, lease, and trial tables remain, with simulation configuration storage updated for structured Option–Item selections.

## 2.2. Constraints and relationships

Use composite foreign keys to guarantee:

- An Item belongs to its Option and Prototype.
- An Origin belongs to its Prototype.
- An Origin's Option definition references an Option of that Prototype.
- Its base Item belongs to that Option.
- Its allowed Items belong to that same Option.
- A Variant selection references an Item belonging to the selected Option.
- A Variant and associated Origin belong to the same Prototype.

Use the following primary key for Variant selections:

```sql
PRIMARY KEY (id_of_variant, id_of_option)
```

This enforces at most one selection per Option. Rust additionally guarantees complete selections at the creation transaction boundary.

Fixed Origin definitions must have exactly one allowed Item, equal to their base Item. Variation definitions must include their base Item in the allowed set.

Retain immutability triggers for inspection data, Variant selections, and Origin associations.

## 2.3. Preserve Origin attribution

`origins_of_variant` is fundamental and must remain.

Its contents represent the complete set of Origins that permit a Variant's selected configuration. An association must not represent a primary Origin or a manually assigned Origin.

## 2.4. Simulation persistence

Update the existing simulation configuration snapshot to contain structured Option–Item selections. It must not contain `optionsInEffect`.

All existing queue and lifecycle constraints remain unchanged.

## 2.5. SQL tests

Verify:

- Composite foreign-key ownership.
- Duplicate Option and Item prevention.
- One selection per Option.
- Fixed and variation definition consistency.
- Origin association uniqueness.
- Variant deletion preserves Origin definitions.
- Prototype deletion cascades correctly.
- Simulation deletion and execution safeguards remain intact.

### Phase 2 completion gate

Apply the new baseline to a fresh SQLite database and run schema integration tests. The database must initialize successfully without legacy migrations or data conversion.

---

# Phase 3 — Tauri

**Objective:** Rebuild the Rust application around the new domain and make Rust authoritative for Variant creation and Origin matching.

## 3.1. Rebuild domain identifiers and models

Relevant locations:

- `client/src-tauri/src/features/variants/`
- `client/src-tauri/src/features/prototypes/`
- `client/src-tauri/src/shared/domain/ids/`

Replace category-based identifiers and types:

- `IdOfOptionCategory` → `IdOfOption`.
- Category-based inspection models → Option-based models.
- Category-based selection models → Option–Item selection models.

A Variant must have complete selections, conceptually:

```rust
pub struct SelectionOfOption {
    pub id_of_option: IdOfOption,
    pub id_of_option_item: IdOfOptionItem,
}
```

It must also retain all matching Origin associations. Remove `options_in_effect` from the Variant model.

## 3.2. Rebuild inspection validation

Validate:

1. Exactly one Default game Origin exists.
2. Option names are unique within the Prototype.
3. Item names are unique within an Option.
4. Every Origin defines every Option exactly once.
5. Every base Item belongs to its Option.
6. Every allowed Item belongs to its Option.
7. Fixed definitions allow only their base Item.
8. Variation definitions include their base Item.

Preserve Origin declaration order for presentation.

## 3.3. Rebuild Variant identity and matching

Implement the canonical configuration fingerprint using Option–Item pairs. Use fingerprint version 2.

The fingerprint must:

- Be independent of selection ordering.
- Change when an Option–Item selection changes.
- Exclude Variant annotations.
- Exclude Origin attribution.
- Exclude simulation configuration.

Implement one authoritative function to calculate all matching Origins. A Variant matches an Origin only when every selected Item is permitted by that Origin.

Share this function between automatic materialization and manual creation.

## 3.4. Rebuild automatic Variant materialization

Preserve the existing module responsibility under `features/variants/materialization/`.

Prototype creation must:

1. Persist the complete inspection.
2. Build the base configuration of each Origin.
3. Deduplicate identical configurations.
4. Compile each distinct configuration through Kotlin.
5. Persist successfully compiled Variants.
6. Associate each Variant with every matching Origin.

Only base configurations are generated. Do not expand all variation combinations.

Compilation failures must not destroy an otherwise valid Prototype inspection.

Manual creation must use the same compilation, fingerprinting, deduplication, and Origin-reconciliation path.

No external Ludii compilation should run while holding a long-lived SQLite transaction.

## 3.5. Rebuild persistence

Update:

- `variants/persistence.rs`
- `prototypes/persistence.rs`
- `variants/operations.rs`
- `variants/validation.rs`
- `variants/fingerprint.rs`
- `variants/materialization/`
- Prototype creation and deletion operations.

Remove all category-based SQL queries and mappings. Preserve existing project and Prototype lifecycle guarantees.

## 3.6. Update Tauri commands and transport clients

Update Rust clients for the Kotlin sidecar and worker to use structured Option–Item selections.

Update relevant commands and response DTOs. Preserve:

- Variant creation and reuse.
- Variant annotations.
- Activation.
- Origin associations.
- Agent discovery filtered by actual Variant selections.
- Existing error semantics.

Regenerate Specta TypeScript bindings from authoritative Rust definitions using the documented generator. Do not manually edit generated files.

## 3.7. Rebuild simulation snapshots

Replace `options_in_effect` in `SnapshotOfVariant` with immutable structured Option–Item selections.

The snapshot must preserve:

- Original Ludii source.
- Source fingerprint.
- Variant fingerprint.
- Selected Option and Item names.

Kotlin translates these selections when loading the game for agent discovery or trial execution.

The simulation must not depend on default-game inference, ruleset inference, current form state, `optionsInEffect`, or reconstructing a Variant's selection from an Origin.

The simulation scheduler, worker pool, queue, trial persistence, and lifecycle behavior must not be redesigned as part of this work.

## 3.8. Rust validation

Run from `client/src-tauri/`:

```bash
cargo fmt
cargo check
cargo clippy --all-targets --all-features -- -D warnings
cargo test --all-features
```

Integration tests must use the real Kotlin sidecar and a fresh database.

### Phase 3 completion gate

A Prototype can be created; Origins persist; base Variants are generated and attributed; additional Variants can be created; and simulations can execute the resulting configurations.

---

# Phase 4 — Vite

**Implementation status:** The frontend models, API schemas, forms, workspace, Variant details, simulation snapshot display, development mocks/fixtures, tests, and architecture/development documentation have been migrated to the generated Option–Item contracts. Frontend automated checks and a fresh desktop end-to-end run remain validation tasks; see the delivery notes for environment limitations.

**Objective:** Make the entire frontend use the new vocabulary and domain contracts without introducing its own interpretation of Origin matching.

## 4.1. Update feature models and contracts

Relevant locations:

- `client/src/features/prototypes/`
- `client/src/features/variants/`
- `client/src/features/simulations/`

Update TypeScript definitions, Zod schemas, API adapters, queries, mutations, form schemas, development fixtures, and mock APIs.

All must consume regenerated Tauri contracts. No frontend-specific model should retain category terminology or the old effective-option representation.

## 4.2. Prototype configuration

Update the prototype configuration section to present two clear areas:

**Options:** Each Option shows its name and Items. Each Item shows only its name and description.

**Origins:** Show the Default game and every ruleset. For each Origin, display:

- Option name.
- Fixed or variation mode.
- Base Item.
- Allowed Items.

Remove argument details, priority, and other irrelevant Ludii metadata.

## 4.3. Variant creation

Update `variants/-shared/form-of-variant.tsx`.

Render one selection control per Option. The user must select exactly one Item for each Option.

Do not make the user choose an Origin. The backend determines all matching Origins automatically.

Remove category-based selectors and `optionsInEffect` form data.

## 4.4. Variant workspace

Update relevant components and utilities, including:

- `badges-of-variant.tsx`
- `columns-of-variant.tsx`
- `workspace-of-variants.tsx`
- `section-of-table-of-variants.tsx`
- `utilities-of-variant.ts`

Preserve:

- Origin badges.
- Origin filters.
- Variant search.
- Item filters.
- Activation filters.
- Multiple-Origin attribution.

Present selected Option–Item pairs directly. Origin badges must represent the complete associations returned by Rust, not locally calculated frontend matches.

## 4.5. Variant and simulation details

Variant details should show:

1. Selected Option–Item pairs.
2. Matching Origins.
3. Name and notes.
4. Fingerprint.

Simulation details should show the immutable Option–Item snapshot.

Remove all `optionsInEffect` rendering and fallback behavior.

## 4.6. Development scenarios and tests

Update the full frontend test and development-data surface:

- Variant fixtures.
- Prototype fixtures.
- Simulation fixtures.
- Populated workspace scenarios.
- Creation-requirements scenarios.
- Prototype configuration scenarios.
- Origin and Variant display tests.
- Variant form schema tests.
- API serialization tests.

Fixtures must cover:

- One Default game Origin.
- Multiple rulesets.
- Fixed and variation definitions.
- Several Variants matching the same Origin.
- A Variant with no matching Origin.
- Identical base configurations deduplicated across Origins.

## 4.7. Documentation and terminology audit

Update:

- `docs/architecture.md`
- `docs/development.md`
- README where necessary.

Search the entire repository for obsolete Volvelle terminology, including:

```text
OptionCategory
OptionCategoryOfPrototype
categoriesOfOptions
categories_of_options
OptionArgument
OptionChoice
idOfOptionCategory
id_of_option_category
optionsInEffect
options_in_effect
```

Also search for obsolete argument, category, and effective-option concepts in tests, messages, fixtures, generated contracts, and documentation.

Do not remove Origin definitions, matching, attribution, base materialization, or ruleset variation behavior.

## 4.8. Frontend validation

Run from `client/`:

```bash
pnpm check
pnpm test
pnpm build
```

Then run the full desktop application against a freshly initialized database.

### Phase 4 completion gate

The interface consistently expresses Options, Items, Origins, and Variants, and the complete creation-to-simulation workflow works. The source migration is implemented; mark this gate complete only after `pnpm check`, `pnpm test`, `pnpm build`, and a fresh desktop workflow have been run successfully.

---

# Final Integration Acceptance Checklist

## Domain invariants

- [ ] No Volvelle-owned `OptionCategory` concept remains.
- [ ] Options contain Items with only names and descriptions as semantic metadata.
- [ ] No option arguments are stored or displayed.
- [ ] Default game and all named ruleset Origins are preserved.
- [ ] Fixed and variation definitions are preserved.
- [ ] Every Variant contains one Item per Option.
- [ ] Every Variant has all of its matching Origin associations.

## Creation behavior

- [ ] One base Variant is generated per Origin.
- [ ] Identical configurations are deduplicated.
- [ ] Every deduplicated Variant retains all matching Origin associations.
- [ ] Variation combinations are not automatically expanded.
- [ ] Users can explicitly create additional valid Variants.

## Execution and persistence

- [ ] No `optionsInEffect` representation remains in Volvelle.
- [ ] Simulations preserve complete Option–Item snapshots.
- [ ] Kotlin correctly translates selections into Ludii configurations.
- [ ] Existing queue, worker, and trial guarantees remain intact.

## Quality

- [ ] Kotlin tests pass.
- [ ] SQLite schema and integration tests pass.
- [ ] Rust formatting, checks, Clippy, and tests pass.
- [ ] Vite checks, tests, and build pass.
- [ ] Fresh desktop startup and end-to-end workflow pass.

## Execution Discipline

The four phases must be delivered and reviewed independently, in the prescribed order. No later phase should compensate for an incomplete contract or incorrect domain model established earlier.

The repository's strict lint and type-check rules remain unchanged. Generated files must come from their authoritative generators. Documentation must reflect the final implementation rather than prematurely describe unfinished phases.

**Core invariant:** An Origin defines a base configuration and the Items permitted for each Option. A Variant records one complete selection and is associated with every Origin that permits that selection.
