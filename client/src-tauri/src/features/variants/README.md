# Variants: domain and catalogue generation

This feature is a sibling of `projects` and `prototypes`. A Variant belongs to a
Prototype through `id_of_prototype`, but its domain model and catalogue rules
are owned by `features/variants`.

## Domain model

`model::Variant` contains the generated identity, owning Prototype ID, designer
annotations (`name` and `notes`), effective-option fingerprint, effective
options, primary/all provenance origins, Ludii game metadata, and initial
activation state. The compiled configuration and provenance have no mutation
methods. Only annotations and activation can be changed by later application
operations.

`ConfigurationFingerprint` is a versioned SHA-256 digest over the sorted,
length-prefixed effective option strings. The source text, requested options,
name, notes, metadata, and provenance are deliberately excluded.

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
   order, then Cartesian order. Generate an initial name and activation state.

The initial name comes from the earliest ruleset heading when a ruleset origin
exists; variation configurations receive a distinguishing option summary.
Default-only Variants are named `Default`. Cartesian-only Variants receive a
readable summary of effective selections. Names are truncated at Unicode
grapheme boundaries to the domain's 40-grapheme limit. Notes start empty.

A Variant is initially active if it has a Default or Ruleset origin.
Cartesian-only Variants are initially inactive.

A normal `game.compile` response with `successful: false` becomes a candidate
diagnostic, and later candidates continue to be processed. A source-materialization
failure or JSON-RPC/transport request failure aborts generation because those
failures affect the service/source boundary rather than one option candidate; this
avoids repeating a likely failure or long timeout for every remaining configuration.
An inspection failure or structurally invalid inspection also prevents catalogue
generation. `GeneratedVariantCatalogue`
retains the full inspection DTO (option/ruleset metadata) for downstream Volvelle
persistence, and exposes candidate/success/failure counts and diagnostics;
`is_complete()` is false when any candidate failed or an error diagnostic was
recorded. The candidate generator orders categories, rulesets, and ruleset
configurations by their explicit declaration indexes, validates duplicate indexes,
and checks Cartesian-product size overflow and allocation failures. Those failures
return structured errors rather than panicking. A
fingerprint collision between different effective configurations aborts catalogue
generation instead of silently dropping a configuration. `into_parts()` exposes
owned catalogue data for the later persistence/application layer.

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
catalogue generator. It intentionally does not add SQLite persistence, Tauri
commands, Prototype-creation orchestration, progress reporting, or frontend
components; those belong to later milestones.
