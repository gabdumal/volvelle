# Domain model and variant catalogue

This document records the domain rules implemented by the Rust backend and the frontend behavior built on top of them.

## Entity relationships

```text
project
└── Prototypes
    └── Variant catalogue
        └── Variants
            ├── Origins
            ├── Activation state
            ├── Candidate diagnostics (catalogue-level records)
            └── Simulations
                └── Trials
```

A project owns multiple prototypes. A prototype belongs to one project and owns one generated variant catalogue. A variant belongs to one prototype through `id_of_prototype`; variant domain logic is implemented as a sibling feature under `features/variants/`, not nested inside the prototype feature.

## Projects

A project has an ID, name, and notes. Project names are globally unique under the canonical name key. Deleting a project cascades through its prototypes and their catalogues.

## Prototypes

A prototype stores:

- Its ID and owning project ID.
- A designer-facing name and notes.
- A normalized source filename ending in `.lud`.
- The exact text content read from the selected `.lud` file.

The source content is required and must not be blank, but it is otherwise preserved as supplied. It is immutable after creation. Editing a prototype changes only its name, notes, and displayed source filename; it does not change or regenerate the source or variant catalogue.

The filename input is limited to 200 grapheme clusters before normalization. The normalized filename is kept within 200 UTF-8 bytes, has a `.lud` extension, and is sanitized for filesystem use. The source-content value currently has no explicit byte-size limit in the domain model.

Prototype names are unique within their owning project. Two prototypes in different projects may share a name.

## Variants

A variant is a unique compiled configuration in effect for one prototype. It stores:

- Variant ID and prototype ID.
- Optional designer-assigned name and designer notes.
- `options_in_effect` and a versioned configuration fingerprint.
- A primary origin and the complete ordered set of origins.
- Ludii game metadata (name, player count, optional board-site count).
- Mutable activation state (`is_active`).

Every generated variant starts unnamed and with empty notes. A ruleset heading is provenance, not a proposed variant name. The UI displays `Unnamed variant` when no name has been assigned. Designers can later assign, change, or clear the name and edit notes without changing the compiled configuration.

There is no standalone variant read command. Variant detail and edit routes resolve a variant from the catalogue of its owning prototype.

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
- Prototype names are unique within a project.
- Non-null variant names are unique within a prototype. Multiple unnamed variants are allowed, and names may be reused by variants in different prototypes.

## Variant configuration identity

`FingerprintOfConfiguration` is a versioned SHA-256 digest of the options in effect. The canonicalization sorts the option strings, includes the item count, and hashes length-prefixed UTF-8 values with the `volvelle-variant-configuration-v1` domain separator. The stored form is `sha256:v1:<hex digest>`.

The fingerprint deliberately excludes source text, requested options, name, notes, metadata, and provenance. Option order therefore does not change a fingerprint. The fingerprint identifies a configuration in effect; it is not a content hash of the `.lud` source.

The fingerprint algorithm version is stored with catalogue/variant persistence. Unknown versions are rejected when loading stored data rather than interpreted using the current algorithm.

## Origins and ordering

The generator records how each requested candidate was reached:

| Origin | Meaning | Initial activation contribution |
|---|---|---|
| `DefaultGame` | A successful Cartesian candidate whose options in effect match the default options reported by `game.inspect` | Active |
| `Ruleset` | A complete configuration declared by a ruleset, retaining the ruleset declaration index, configuration index, and heading | Active |
| `CartesianCombination` | A combination from the Cartesian product of option categories | Inactive by itself |

A single variant can have several origins when different requested configurations resolve to the same options in effect. Origins are kept in stable precedence order. Primary origin precedence is Default game, then Ruleset declaration/configuration order, then Cartesian combination order.

Initial activation examines the complete origin set, not just the primary origin. A variant is active when it has a Default game or Ruleset origin; it is inactive only when it has Cartesian-combination origins and neither of the other types.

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
9. Find the successfully compiled Cartesian candidate matching the default options in effect and add `DefaultGame` to that variant. No synthetic default variant is created.
10. Choose primary origin, create unnamed variants, and apply the initial activation policy.

Configuration comparisons are order-independent. Fingerprints are based on the returned effective settings, not the requested list.

### Failure handling

- A `game.compile` result with `successOfCompilation: false` becomes a candidate diagnostic; generation continues with the next candidate.
- A response for a different requested configuration is recorded as `COMPILATION_REQUEST_MISMATCH` and the candidate is not accepted.
- Blank options in a successful result and requested selections missing from options in effect are recorded as errors; those results do not become variants.
- `SOURCE_MATERIALIZATION_FAILED` aborts generation because it is a source/transport boundary failure, not an isolated bad candidate.
- JSON-RPC/transport failures abort generation rather than repeating a likely failing request for each remaining candidate.
- Inspection failure or structurally invalid inspection prevents catalogue generation.
- If no candidate compiles successfully, prototype creation fails and no prototype is inserted.
- If at least one candidate succeeds, prototype creation can persist the successful variants together with failed-candidate diagnostics. The catalogue is marked incomplete when candidates failed or an error diagnostic exists.
- A fingerprint collision between different canonical options-in-effect lists aborts generation rather than silently merging them.

Candidate counters and provenance indexes are represented as `u32` in the Rust domain/persisted contract so they can be exported safely to JavaScript `number`. The candidate-space code checks multiplication overflow, the `u32` range, and allocation reservation errors. It does not currently impose a smaller practical candidate ceiling.

## Persistence and transaction boundaries

The initial SQLite migration defines these catalogue tables:

| Table | Responsibility |
|---|---|
| `catalogues_of_variants_of_prototype` | One catalogue per prototype, including complete inspection metadata, candidate counts, and fingerprint algorithm version |
| `variants_of_prototype` | One record per unique configuration in effect, including annotations, fingerprint, options, primary origin, and compiled metadata |
| `origins_of_variant` | Complete, ordered provenance for each variant |
| `activation_of_variant` | Mutable active/inactive state, separate from compiled variant data |
| `diagnostics_of_variant` | Candidate warnings and failures associated with a catalogue |

Projects and prototypes are stored in their own tables. Foreign keys and cascade behavior enforce ownership. Unique indexes enforce canonical project, prototype, and variant-name rules.

Triggers protect prototype source content and generated variant identity/configuration/provenance. Individual generated catalogue records cannot be deleted directly; they are removed through deletion of their owning prototype. Annotation and activation fields are mutable through their dedicated operations.

`get_catalogue_of_prototype()` reconstitutes and validates stored data. It recomputes fingerprints, checks canonical name keys, verifies origin order and primary-origin consistency, and treats missing activation/provenance rows or invalid serialized data as stored-data errors rather than silently repairing them.

Prototype creation performs all Ludii inspection and compilation before opening the SQLite write transaction. After successful in-memory generation, the prototype, inspection metadata, variants, origins, activation defaults, and diagnostics are inserted and committed in one transaction. If the insert/serialization/database work fails, the transaction rolls back. This avoids holding a database write lock while Ludii compiles candidates.

The repository uses `0001_initial_schema.sql` as its initial baseline and `0002_simulations.sql` as the additive simulation/trial migration. The initial baseline is not an in-place upgrade path from earlier experimental schemas. For a disposable development database created by an incompatible schema, remove `volvelle.sqlite3` and its `-wal` / `-shm` sidecars from the Tauri application-data directory before restarting. Do not use this reset approach for data that must be retained; use additive migrations as the application evolves.

## Frontend variant workspace

The prototype detail page has two tabs: Overview and variants. The variants workspace has two views:

- **Included** shows only currently active variants, with search and origin/options filters.
- **Manage variants** shows the complete catalogue. It adds inclusion-status filtering, an Include column, bulk Include filtered / Hide filtered actions, and a sticky footer for applying or discarding staged changes.

Activation changes are staged in frontend state and sent to Rust as one batch. Rust validates that each variant belongs to the requested prototype, rejects duplicate IDs, and updates all rows in one transaction. Failed saves leave the staged draft visible.

Variant detail and edit routes are nested under the prototype. Options in effect, fingerprint, metadata, and origins are read-only. The edit route changes only the optional name and notes.


## Simulations and trials

A simulation is an immutable experiment configuration attached to one variant, plus mutable execution lifecycle and a fixed set of trial records. The variant relationship is retained by a restrictive foreign key so a variant/prototype cannot be deleted while simulation history refers to it. The full execution snapshot also stores the exact `.lud` source fingerprint, effective variant fingerprint/options, game metadata, selected registered agent names/configurations, runtime versions, root seed, turn cap, starting-player policy, and child-seed algorithm version. Display name and notes are metadata and do not affect execution identity.

### Reproducibility and duplicate identity

The product uses **best-effort reproducibility**: unseedable or unverified random paths do not prevent a simulation from being created. Rust classifies a simulation as `guaranteed` only when the game path and every configured agent path have a trusted `Guaranteed` assessment; otherwise it is `bestEffort`. The classification and its supporting assessments are persisted.

Execution identity is a versioned SHA-256 hash of the complete execution configuration excluding the root seed, database variant ID, display name/notes, and randomness assessments. The root seed is compared separately. A newly created `guaranteed` simulation is rejected if any previously created simulation (including a previous `bestEffort` run) has the same execution identity and root seed. A new `bestEffort` simulation may repeat an existing identity and seed. A partial unique SQLite index protects guaranteed-to-guaranteed races, and a SQLite `BEFORE INSERT` trigger atomically rejects a new guaranteed row if any earlier row (including best-effort) already used that identity and seed. Rust maps that trigger to the domain duplicate error. Best-effort insertions remain allowed.

The source digest hashes the exact `.lud` text. Companion resources are not yet transferred by prototype import, so asset-dependent games are not fully covered by the current source identity. Once managed asset import exists, all relevant asset content digests must participate in the simulation execution identity.

### Trial seed derivation

Each trial receives deterministic child seeds derived from `(root seed, Trial number, purpose, Agent slot)` using the versioned `volvelle-trial-seed-v1` SHA-256 domain separator. Simulation/trial UUIDs are deliberately excluded so equivalent runs derive equivalent streams. Separate purposes are reserved for the game Context, playout fallback, and each agent slot. A built-in agent that ignores or cannot use its supplied child seed leaves the simulation classified as `bestEffort`.

### Simulation lifecycle

| State | Meaning |
|---|---|
| `queued` | Persisted and awaiting Rust scheduling. |
| `running` | Rust may schedule or execute one trial. |
| `pausing` | Pause requested; current trial finishes first. |
| `paused` | No trial is active; execution waits for Resume. |
| `stopping` | Stop requested; active trial finishes, then pending trials are skipped. |
| `cancelling` | Rust is forcefully terminating the dedicated worker for this simulation. |
| `completed` | Every requested trial is `completed` or `truncated`. |
| `stopped` | Stop completed; prior results remain and unstarted trials are skipped. |
| `cancelled` | Cancel completed; completed results remain, active trial is cancelled if present, and pending trials are skipped. |
| `failed` | Execution failed; any active trial is failed and pending trials are skipped. |

`pausing`, `stopping`, and `cancelling` are intermediate states. Terminal states are `completed`, `stopped`, `cancelled`, and `failed`. A simulation cannot become `paused` or terminal while a trial remains `running`. A simulation can become `completed` only when every trial is either `completed` or `truncated`.

### Trial lifecycle and maximum-turn semantics

| State | Meaning | Outcome statistics? |
|---|---|---|
| `pending` | Allocated, not started. | No |
| `running` | The active execution. | No |
| `completed` | Ludii reports the trial ended naturally and a ranking is available. | Yes |
| `truncated` | The Volvelle per-player decision-turn cap was reached while the game remained active. Partial trace is retained; there is no winner/ranking. | No |
| `cancelled` | The dedicated worker was forcefully terminated. Partial result is optional. | No |
| `failed` | Trial execution failed; failure detail is retained. | No |
| `skipped` | Never started because its simulation stopped, was cancelled, or failed. | No |

`maxTurnsPerPlayer` counts decision opportunities, not low-level actions or serialized moves. One compound Ludii Move counts as one decision for the player who chose it. A simultaneous step counts one decision for each active player who is asked to choose. Setup moves do not count. Before a step, the runner must check every participating player's count before collecting any decisions; if any would exceed the cap, the whole step is not started. The runner checks native `Trial.over()` before applying the cap, so a natural game ending takes precedence. The stored `turnsByPlayer` counters are separate from setup/playout move counts.

A `completed` trial must have a natural `gameEnded` result and a valid player ranking. A `truncated` trial uses `maxTurnLimitReached` and has no winner/ranking. A force-cancelled trial uses `forceCancelled`; its partial result may be absent if the process was terminated before it could return data. Failed and skipped trials do not have outcome payloads. Normal outcome statistics include only `completed` trials.

The trial result retains original Ludii player rankings (including fractional shared ranks), initial/final player-to-agent mappings, per-agent decision time, per-player decision counts, setup and playout move counts, serialized moves and serialization version, and total duration. Player number and agent slot are distinct because Ludii swap rules can change `playerToAgent()` during a trial.

### Rust/Kotlin execution ownership

Rust owns the simulation queue, scheduler, lifecycle, child seeds, persistence, retries, progress, aggregation, and worker processes. The intended first implementation uses a dedicated JVM worker per active simulation, one trial at a time, and keeps the existing shared Kotlin sidecar for inspection/compilation. Kotlin receives one fully prepared `simulation.executeTrial` request and returns one outcome. It does not own a simulation queue, persistent state, or cancellation policy. Stop is coordinated between trial requests; Cancel terminates only the dedicated simulation worker process. The current repository has the Rust request/response contract but not the production Kotlin handler, scheduler, or worker manager.

### Persistence tables

| Table | Responsibility |
|---|---|
| `simulations` | Immutable configuration snapshot, seed, execution fingerprint/version, reproducibility classification, display metadata, lifecycle and timestamps. |
| `trials_of_simulation` | Ordered trial records, states, termination reasons, results and failure details. |

SQLite constraints enforce one running trial per simulation, immutable configuration/trial identity, guaranteed execution identity plus seed uniqueness among guaranteed rows, and status/result/termination combinations. Rust additionally rejects a guaranteed creation when any earlier simulation has the same execution identity and seed, including an earlier best-effort run.
