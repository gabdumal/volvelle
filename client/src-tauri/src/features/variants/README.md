# Variants: domain and catalogue generation

This feature is a sibling of `projects` and `prototypes`. A Variant belongs to a
Prototype through `id_of_prototype`, but its domain model and catalogue rules
are owned by `features/variants`.

## Domain model

`model::Variant` contains the generated identity, owning Prototype ID, designer
annotations (`name` and `notes`), effective-option fingerprint, effective
options, primary/all provenance origins, Ludii game metadata, and activation
state. The compiled configuration and provenance have no mutation methods.
Only annotations and activation can be changed by later application operations.

Construction uses a `VariantAttributes` parameter object. `Variant::build`
creates a new Variant with a fresh identifier, while `Variant::reconstitute`
accepts the persisted identifier plus the same attributes object. This keeps
constructor signatures short and makes the complete set of construction data
explicit at call sites.

`ConfigurationFingerprint` is a versioned SHA-256 digest over the sorted,
length-prefixed effective option strings. The source text, requested options,
name, notes, metadata, and provenance are deliberately excluded.

## Initial naming policy

Variant names are optional designer annotations. A generated Variant has no
name by default (`name = None`). In particular, Volvelle does not invent names
such as `Default`, `Variant`, or option-summary labels for unnamed configurations.

A Variant receives an initial name only when at least one of its provenance
origins is a named Ludii ruleset:

1. Select the earliest named ruleset origin by ruleset declaration index, then
   configuration index. This applies even when the same effective configuration
   also has the default-game origin.
2. Use that origin's original Ludii heading without adding option summaries,
   variation labels, or disambiguating suffixes.
3. Normalize the heading through the shared imported-name normalizer: trim
   surrounding whitespace and truncate to the 40-grapheme limit without
   splitting Unicode grapheme clusters. The resulting value is then validated
   by `NameOfVariant`, just like a designer-entered name.
4. If no non-blank named ruleset heading exists, leave the Variant unnamed.
5. Before naming generated Variants, order name candidates by ruleset declaration
   index and configuration index. This ordering is independent of primary-origin
   precedence, so a default-game origin cannot take a heading from an earlier
   declared ruleset on another configuration.
6. Claim the normalized name only if no earlier sibling Variant has the same
   canonical name key. If the name is already claimed, leave this Variant unnamed.
7. The database enforces the same per-Prototype uniqueness rule, and designer
   edits are rejected when they would duplicate a sibling's name.

Names must be unique among sibling Variants within the same Prototype. The
uniqueness comparison uses the shared canonical name key (Unicode canonical
equivalence and full case folding), while names in different Prototypes may be
the same. When multiple generated Variants normalize to the same ruleset heading,
the earliest declared ruleset configuration receives the name and later
siblings remain unnamed. No suffixes or invented option summaries are added.
Fingerprints—not names—identify Variants.

Designers can assign, edit, or clear a name at any time. Clearing a name stores
`None` and does not affect the compiled configuration or provenance. Notes are
also empty initially and remain independently editable.

## Initial activation policy

`activation::is_active_by_default()` defines the initial selection rule:

- A Variant with a `DEFAULT_GAME` origin starts active.
- A Variant with a `RULESET` origin starts active, even when it is not the
  default configuration.
- A Variant with only a `CARTESIAN_COMBINATION` origin starts inactive.
- Activation checks the complete origin collection, not only primary origin.

The resulting state is stored on the generated domain Variant. Subsequent
activation changes are designer decisions and do not trigger compilation.

## Catalogue generation

`catalogue::generate_variant_catalogue()` performs the in-memory import flow:

1. Call `game.inspect` once.
2. Generate the Cartesian product of all option categories. Zero categories
   still produce one empty configuration.
3. Add every complete ruleset configuration, preserving its declaration and
   configuration indexes.
4. Deduplicate identical requested configurations and aggregate their origins.
5. Call `game.compile` once for each unique requested configuration.
6. Treat the successful compilation's effective options as the Variant identity.
7. Deduplicate by fingerprint and aggregate all origins.
8. Match the default effective options from inspection to a successfully
   compiled Cartesian candidate and attach `DefaultGame` to that Variant. No
   synthetic default Variant is created.
9. Choose primary provenance using Default, Ruleset declaration/configuration
   order, then Cartesian order. Apply the optional ruleset-heading naming policy
   and initial activation policy.

A normal `game.compile` response with `successful: false` becomes a candidate
diagnostic, and later candidates continue to be processed. A source-materialization
failure or JSON-RPC/transport request failure aborts generation because those
failures affect the service/source boundary rather than one option candidate;
this avoids repeating a likely failure or long timeout for every remaining
configuration. An inspection failure or structurally invalid inspection also
prevents catalogue generation. `GeneratedVariantCatalogue`
retains the full inspection DTO (option/ruleset metadata) for downstream Volvelle
persistence, and exposes candidate/success/failure counts and diagnostics;
`is_complete()` is false when any candidate failed or an error diagnostic was
recorded. The candidate generator orders categories, rulesets, and ruleset
configurations by their explicit declaration indexes, validates duplicate
indexes, and checks Cartesian-product size overflow and allocation failures.
Provenance indexes and candidate counters use `u32` in the persisted/domain
contract so Specta can safely export them as JavaScript `number` values; the
Ludii inspection adapter retains `usize` for local collection indexing and
checks conversions at the boundary. Candidate catalogues larger than the
supported `u32` range are rejected explicitly. Those failures return structured
errors rather than panicking. A
fingerprint collision between different effective configurations aborts
catalogue generation instead of silently dropping a configuration. `into_parts()`
exposes owned catalogue data for the later persistence/application layer.

## Kotlin sidecar adapter

`integrations::ludii::LudiiRuntime` implements `LudiiGameService` by issuing
typed JSON-RPC calls to `game.inspect` and `game.compile`. Request DTO field
names use Serde's camelCase mapping to match the Kotlin transport DTOs. The
compile request always sends a non-null list, including an empty list for games
without option categories.

Catalogue generation is synchronous because the existing `rpc-io` call waits
for the sidecar response. Application code invoking it from Tauri's async
executor should run it in `tauri::async_runtime::spawn_blocking`.

## Persistence and Prototype creation

`persistence.rs` stores the generated catalogue in SQLite. The
`0002_variant_catalogue.sql` migration creates:

- `prototype_variant_catalogues`: the complete Ludii inspection DTO and candidate
  success/failure counts for each Prototype.
- `prototype_variants`: one row per unique effective configuration, including
  name, notes, versioned fingerprint, effective options, primary origin, and
  compiled game metadata.
- `variant_origins`: every immutable provenance origin, with stable ordering.
- `variant_activation`: the mutable active/inactive state, separate from compiled
  Variant data.
- `variant_diagnostics`: candidate compilation warnings and failures.

Compiled configuration, provenance, and record identities are protected by
SQLite triggers. Direct deletion of individual catalogue records is rejected;
records can only be removed through deletion of their owning Prototype. Optional
Variant names and notes remain editable. A partial unique index enforces unique
non-null names within each Prototype using the canonical `name_key`; names may
be reused in different Prototypes, and multiple unnamed Variants are allowed.
Activation is independently mutable. All catalogue records cascade when their
owning Prototype is deleted.

`get_catalogue_of_prototype()` reconstructs and validates a persisted catalogue.
It recomputes each fingerprint, checks normalized name keys, verifies origin
ordering and primary-origin consistency, and rejects missing activation or
provenance rows instead of silently repairing corrupt data. The persistence
boundary also exposes `update_variant_annotations()` and
`update_variant_activation()` for later application operations; those functions
change only the editable fields and keep compiled data untouched.

Prototype creation now performs this workflow:

1. Validate the Prototype and preflight its Project/name relationship.
2. Generate the full in-memory catalogue using the persistent Kotlin Ludii
   sidecar on Tauri's blocking thread pool.
3. Abort without inserting a Prototype when no candidate compiled successfully.
4. Preserve successful Variants and candidate diagnostics when the catalogue is
   partial.
5. Open one SQLite transaction and insert the Prototype, inspection metadata,
   Variants, origins, activation defaults, and diagnostics.
6. Commit all records together. Any insertion/serialization/database failure
   rolls the entire creation back.

Ludii inspection and compilation never run while a SQLite write transaction is
open. Editing Prototype metadata does not trigger catalogue regeneration.

## Current milestone boundary

The Rust domain, naming, activation, persistence, and Prototype-creation
integration are implemented. Tauri Variant read/update commands, frontend
management UI, progress reporting, and companion asset materialization remain
separate follow-up work.

## Tauri and frontend API

The feature exposes the persisted catalogue through the typed Tauri commands:

- `variants_get_catalogue`: loads every generated Variant, origin, diagnostic, and count for a Prototype.
- `variants_update_activation`: applies a batch of staged active/inactive changes in one SQLite transaction, then returns the updated catalogue.
- `variants_update_annotations`: updates only the optional name and notes for one Variant and returns its refreshed DTO.

Specta exports command, rule, name, and error bindings under
`src/shared/api/generated/variants/`. The frontend feature lives at
`src/features/variants/`, while the Prototype detail page embeds its active-only
Variants table. The manager operates on a local activation draft; Cancel discards
the draft and Apply submits only changed IDs in a single command. Variant detail
editing intentionally excludes compiled options, fingerprint, and provenance.
