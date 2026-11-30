# Domain model and Variant catalogue

This document records the domain rules implemented by the Rust backend and the frontend behavior built on top of them.

## Entity relationships

```text
Project
└── Prototypes
    └── Variant catalogue
        └── Variants
            ├── Origins
            ├── Activation state
            └── Candidate diagnostics (catalogue-level records)
```

A Project owns multiple Prototypes. A Prototype belongs to one Project and owns one generated Variant catalogue. A Variant belongs to one Prototype through `id_of_prototype`; Variant domain logic is implemented as a sibling feature under `features/variants/`, not nested inside the Prototype feature.

## Projects

A Project has an ID, name, and notes. Project names are globally unique under the canonical name key. Deleting a Project cascades through its Prototypes and their catalogues.

## Prototypes

A Prototype stores:

- Its ID and owning Project ID.
- A designer-facing name and notes.
- A normalized source filename ending in `.lud`.
- The exact text content read from the selected `.lud` file.

The source content is required and must not be blank, but it is otherwise preserved as supplied. It is immutable after creation. Editing a Prototype changes only its name, notes, and displayed source filename; it does not change or regenerate the source or Variant catalogue.

The filename input is limited to 200 grapheme clusters before normalization. The normalized filename is kept within 200 UTF-8 bytes, has a `.lud` extension, and is sanitized for filesystem use. The source-content value currently has no explicit byte-size limit in the domain model.

Prototype names are unique within their owning Project. Two Prototypes in different Projects may share a name.

## Variants

A Variant is a unique compiled configuration in effect for one Prototype. It stores:

- Variant ID and Prototype ID.
- Optional designer-assigned name and designer notes.
- `options_in_effect` and a versioned configuration fingerprint.
- A primary origin and the complete ordered set of origins.
- Ludii game metadata (name, player count, optional board-site count).
- Mutable activation state (`is_active`).

Every generated Variant starts unnamed and with empty notes. A ruleset heading is provenance, not a proposed Variant name. The UI displays `Unnamed variant` when no name has been assigned. Designers can later assign, change, or clear the name and edit notes without changing the compiled configuration.

There is no standalone Variant read command. Variant detail and edit routes resolve a Variant from the catalogue of its owning Prototype.

## Validation and canonical names

Rust is authoritative for validation. The frontend mirrors the exported Rust rules for immediate feedback.

| Value | Implemented rule |
|---|---|
| Project name | Required after trimming; maximum 40 extended grapheme clusters |
| Prototype name | Required after trimming; maximum 40 extended grapheme clusters |
| Variant name | Optional; if present, required after trimming and maximum 40 extended grapheme clusters |
| Notes | Whitespace is preserved; maximum 4,000 extended grapheme clusters |
| Prototype source filename | Required; maximum 200 grapheme clusters before normalization; maximum 200 UTF-8 bytes after normalization |
| Prototype source content | Required and non-blank; preserved exactly; no explicit byte-size cap in the current domain model |

Name uniqueness is not a simple lowercase comparison. Rust normalizes names to Unicode NFD and applies full Unicode case folding, then normalizes again. The original user-facing spelling is stored separately.

- Project names are unique across the database.
- Prototype names are unique within a Project.
- Non-null Variant names are unique within a Prototype. Multiple unnamed Variants are allowed, and names may be reused by Variants in different Prototypes.

## Variant configuration identity

`FingerprintOfConfiguration` is a versioned SHA-256 digest of the options in effect. The canonicalization sorts the option strings, includes the item count, and hashes length-prefixed UTF-8 values with the `volvelle-variant-configuration-v1` domain separator. The stored form is `sha256:v1:<hex digest>`.

The fingerprint deliberately excludes source text, requested options, name, notes, metadata, and provenance. Option order therefore does not change a fingerprint. The fingerprint identifies a configuration in effect; it is not a content hash of the `.lud` source.

The fingerprint algorithm version is stored with catalogue/Variant persistence. Unknown versions are rejected when loading stored data rather than interpreted using the current algorithm.

## Origins and ordering

The generator records how each requested candidate was reached:

| Origin | Meaning | Initial activation contribution |
|---|---|---|
| `DefaultGame` | A successful Cartesian candidate whose options in effect match the default options reported by `game.inspect` | Active |
| `Ruleset` | A complete configuration declared by a ruleset, retaining the ruleset declaration index, configuration index, and heading | Active |
| `CartesianCombination` | A combination from the Cartesian product of option categories | Inactive by itself |

A single Variant can have several origins when different requested configurations resolve to the same options in effect. Origins are kept in stable precedence order. Primary origin precedence is Default Game, then Ruleset declaration/configuration order, then Cartesian combination order.

Initial activation examines the complete origin set, not just the primary origin. A Variant is active when it has a Default Game or Ruleset origin; it is inactive only when it has Cartesian-combination origins and neither of the other types.

## Catalogue generation

`generate_catalogue_of_variants()` runs synchronously and is called from the Tauri blocking thread pool. Its current algorithm is:

1. Call `game.inspect` once for the source.
2. Validate the inspection DTO: category/ruleset/configuration declaration indexes must be unique; required headings and selections must be nonblank; option categories must have choices; default option strings must be nonblank.
3. Generate the Cartesian product of all option categories in declaration order. With zero categories, the product contains one empty configuration.
4. Add each complete ruleset configuration, ordered by its declaration/configuration indexes.
5. Deduplicate identical requested option lists and aggregate their origins before compilation.
6. Call `game.compile` once for each unique requested list.
7. Verify the response echoes the same requested configuration and that every requested selection appears in the returned options in effect.
8. For each successful response, calculate the fingerprint from options in effect. Deduplicate by fingerprint and aggregate origins.
9. Find the successfully compiled Cartesian candidate matching the default options in effect and add `DefaultGame` to that Variant. No synthetic default Variant is created.
10. Choose primary origin, create unnamed Variants, and apply the initial activation policy.

Configuration comparisons are order-independent. Fingerprints are based on the returned effective settings, not the requested list.

### Failure handling

- A `game.compile` result with `successOfCompilation: false` becomes a candidate diagnostic; generation continues with the next candidate.
- A response for a different requested configuration is recorded as `COMPILATION_REQUEST_MISMATCH` and the candidate is not accepted.
- Blank options in a successful result and requested selections missing from options in effect are recorded as errors; those results do not become Variants.
- `SOURCE_MATERIALIZATION_FAILED` aborts generation because it is a source/transport boundary failure, not an isolated bad candidate.
- JSON-RPC/transport failures abort generation rather than repeating a likely failing request for each remaining candidate.
- Inspection failure or structurally invalid inspection prevents catalogue generation.
- If no candidate compiles successfully, Prototype creation fails and no Prototype is inserted.
- If at least one candidate succeeds, Prototype creation can persist the successful Variants together with failed-candidate diagnostics. The catalogue is marked incomplete when candidates failed or an error diagnostic exists.
- A fingerprint collision between different canonical options-in-effect lists aborts generation rather than silently merging them.

Candidate counters and provenance indexes are represented as `u32` in the Rust domain/persisted contract so they can be exported safely to JavaScript `number`. The candidate-space code checks multiplication overflow, the `u32` range, and allocation reservation errors. It does not currently impose a smaller practical candidate ceiling.

## Persistence and transaction boundaries

The initial SQLite migration defines these catalogue tables:

| Table | Responsibility |
|---|---|
| `catalogues_of_variants_of_prototype` | One catalogue per Prototype, including complete inspection metadata, candidate counts, and fingerprint algorithm version |
| `variants_of_prototype` | One record per unique configuration in effect, including annotations, fingerprint, options, primary origin, and compiled metadata |
| `origins_of_variant` | Complete, ordered provenance for each Variant |
| `activation_of_variant` | Mutable active/inactive state, separate from compiled Variant data |
| `diagnostics_of_variant` | Candidate warnings and failures associated with a catalogue |

Projects and Prototypes are stored in their own tables. Foreign keys and cascade behavior enforce ownership. Unique indexes enforce canonical Project, Prototype, and Variant-name rules.

Triggers protect Prototype source content and generated Variant identity/configuration/provenance. Individual generated catalogue records cannot be deleted directly; they are removed through deletion of their owning Prototype. Annotation and activation fields are mutable through their dedicated operations.

`get_catalogue_of_prototype()` reconstitutes and validates stored data. It recomputes fingerprints, checks canonical name keys, verifies origin order and primary-origin consistency, and treats missing activation/provenance rows or invalid serialized data as stored-data errors rather than silently repairing them.

Prototype creation performs all Ludii inspection and compilation before opening the SQLite write transaction. After successful in-memory generation, the Prototype, inspection metadata, Variants, origins, activation defaults, and diagnostics are inserted and committed in one transaction. If the insert/serialization/database work fails, the transaction rolls back. This avoids holding a database write lock while Ludii compiles candidates.

The repository currently has a single `0001_initial_schema.sql` migration. It is an initial baseline, not an in-place upgrade path from earlier experimental schemas. For a disposable development database created by an incompatible schema, remove `volvelle.sqlite3` and its `-wal` / `-shm` sidecars from the Tauri application-data directory before restarting. Do not use this reset approach for data that must be retained; use additive migrations as the application evolves.

## Frontend Variant workspace

The Prototype detail page has two tabs: Overview and Variants. The Variants workspace has two views:

- **Included** shows only currently active Variants, with search and origin/options filters.
- **Manage variants** shows the complete catalogue. It adds inclusion-status filtering, an Include column, bulk Include filtered / Hide filtered actions, and a sticky footer for applying or discarding staged changes.

Activation changes are staged in frontend state and sent to Rust as one batch. Rust validates that each Variant belongs to the requested Prototype, rejects duplicate IDs, and updates all rows in one transaction. Failed saves leave the staged draft visible.

Variant detail and edit routes are nested under the Prototype. Options in effect, fingerprint, metadata, and origins are read-only. The edit route changes only the optional name and notes.
