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

`ConfigurationFingerprint` is a versioned SHA-256 digest over the sorted,
length-prefixed effective option strings. The source text, requested options,
name, notes, metadata, and provenance are deliberately excluded.

## Initial naming policy

Every successfully generated Variant receives a non-empty initial name:

1. If one or more ruleset origins exist, use the heading from the earliest
   ruleset declaration, breaking ties by configuration index. This remains
   true when the same Variant also has the default-game origin.
2. When that ruleset has more than one distinct complete configuration, append
   a concise summary of its varying option selections. Fixed ruleset settings
   are omitted from this summary. If the variation metadata cannot identify a
   selected setting, fall back to the effective-option summary.
3. A Variant with only the default-game origin is named `Default`.
4. A Cartesian-only Variant receives a readable summary of effective options,
   ordered by Ludii option-category declaration order. A game with no options
   and no default origin falls back to `Variant`.
5. Names are truncated at Unicode grapheme boundaries to the domain's
   40-grapheme limit. Initial names are made unique within a Prototype. When
   headings collide, effective options are appended; a deterministic numeric
   suffix is the final fallback.

The original ruleset heading and declaration/configuration indexes remain in
`origins`. Renaming a Variant later changes only `name`, not provenance.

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
   order, then Cartesian order. Apply the initial naming and activation policies.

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
Those failures return structured errors rather than panicking. A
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

## Milestone boundary

This milestone provides the independent Variant domain and an in-memory
catalogue generator with automatic names and initial activation. It intentionally
does not add SQLite persistence, Tauri commands, Prototype-creation orchestration,
progress reporting, or frontend components; those belong to later milestones.
