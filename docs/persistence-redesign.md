# Volvelle Persistence and Artifact Storage Redesign

- **Status:** Target data architecture defined; current schema remains active until the coordinated migration and persistence refactor are implemented.
- **Scope:** SQLite relational model, execution history, artifact storage, temporary files, telemetry, and migration strategy for the process/slot architecture.
- **Placement:** Phase 3.5, after process/slot separation and before preparation reuse (Phase 4).
- **Compatibility:** Preserve existing local user data. Never rewrite an applied SQLx migration.

## 1. Design objective

The current schema was designed around a logical Trial owning a single JVM `worker_id`. Phase 3 changes the execution model: a JVM is a reusable process shard that can own several concurrent Trial slots; a logical Trial may also need more than one execution attempt over its lifetime if a future recovery policy retries interrupted work. These are different concepts and must not share one column or one lifecycle row.

The redesign starts from the durable domain objects and their lifetimes, rather than from the current table names. It must preserve the existing Project → Prototype → Variant → Simulation → Trial experience while separating:

1. immutable game-design and configuration snapshots;
2. durable Simulation and Trial lifecycle state;
3. individual execution attempts and their process/slot attribution;
4. transient process/slot admission state;
5. files and diagnostics whose size/lifetime do not belong in the relational database.

The target schema is not a reason to change the Ludii JSON-RPC contract or move game execution into Rust.

## 2. Storage boundary decisions

### 2.1 SQLite is authoritative for durable relational state

SQLite owns:

- Projects, Prototypes, inspected Options/Items/Origin definitions, Variants, selections, and Variant–Origin associations.
- Immutable Simulation configuration snapshots, Simulation lifecycle, durable FIFO ordering, and the single-active-Simulation coordination lease.
- Logical Trial identity, the Simulation master seed plus its derivation version, final lifecycle state, and compact structured result data. Child seeds are deterministic values derived at dispatch, not separate mutable rows.
- Execution-attempt history: attempt number, outcome, timestamps, failure classification, and the process-instance/slot identifiers that executed it.
- Artifact manifests and relational links to artifacts when durable files are introduced.
- Constraints that must survive restarts and coordinate multiple application processes: foreign-key ownership, uniqueness, valid status values, one active attempt per Trial, one active Simulation lease, immutable configuration boundaries, and queue ordering.

SQLite is not the owner of live worker-pool capacity. Database write transactions must remain short and must never be held while a JVM request is executing.

### 2.2 Runtime memory owns live execution coordination

Keep these values in runtime memory, not as mutable database rows. Split ownership at the process boundary:

- **Rust coordinator:** JVM child-process handles and health state; process permits; global and per-shard Trial-slot admission; live aggregate memory reservations; RPC futures/request correlation; and scheduling decisions.
- **Kotlin worker:** coroutine scope/jobs, local in-flight admission, request-scoped Game/Context/Trial/agent objects, and per-Trial mutable state.
- **Machine monitor:** instantaneous CPU/RAM/GC/heap samples, emitted to the UI as transient telemetry rather than written into SQLite.

A process/slot lease is a synchronization primitive, not a durable business entity. Persist only the attribution needed to explain a completed/interrupted execution attempt. Do not persist semaphore counts or try to reconstruct a live slot pool from SQLite after restart.

The one-active-Simulation lease is different: it protects durable global queue/lifecycle coordination across application processes and therefore remains represented in SQLite. The target row should identify the owning application instance and a monotonically increasing lease generation so a stale process cannot release a newer owner's lease.

### 2.3 Keep small, immutable Ludii source content in SQLite

The `.lud` source is the Prototype's immutable domain content and is required to reconstruct its inspection/configuration. Keep it as SQLite `TEXT`, with a source fingerprint and original filename metadata, in the same transaction as the Prototype's inspection rows. This avoids a split-brain commit between a Prototype row and a source file, avoids fragile absolute paths, and is appropriate until measured source sizes prove otherwise.

Do not store a path to the user's original source file as the authoritative source. `name_of_source_file` is display/import metadata; the stored source text is authoritative.

### 2.4 Temporary Ludii materialization belongs on the filesystem

Ludii 1.3.14's `GameLoader` requires a file. Kotlin should continue to materialize source into a request-private temporary directory, invoke the supported loader/compiler API, and delete the directory in `finally`. The temporary `.lud` file is a scratch representation, not a second durable source of truth.

Use a Volvelle-owned temporary root with process/request-specific subdirectories where practical. Cleanup must be safe after normal completion and best-effort after process termination. A startup janitor may remove only stale directories that match Volvelle's own naming/ownership scheme and are not owned by a live process; it must never sweep a shared system temp directory indiscriminately.

### 2.5 Large diagnostics and replay material belong in files

Do not put unbounded or high-volume data into SQLite:

- raw benchmark repetitions, sample timelines, JFR recordings, Native Memory Tracking output, heap dumps, and full execution event traces;
- verbose worker stdout/stderr, crash dumps, and detailed diagnostic bundles;
- future large replay/action streams or binary media.

Write these as files (JSONL/CSV/JFR/heap-dump or another self-describing format) under an application-owned artifact directory. SQLite stores only a manifest: artifact ID, content hash, byte length, media type, semantic kind, relative storage key, creation time, and the owning Simulation/Trial attempt link. Never store an absolute machine-specific path as the durable key.

For a file that must be committed with a database reference, write to a staging file under the same artifact filesystem, flush/close it, atomically move it to its content-addressed final key, then insert the manifest/link in a short transaction. Verify an already-existing content key before reusing it. A crash between the move and commit can leave an orphan file; a periodic/startup garbage collector may remove unreferenced files after a safety grace period. A database row must never point to a partially written file. Resolve storage keys beneath the application-owned artifact root and reject traversal/absolute paths.

### 2.6 Keep compact application preferences and live telemetry out of SQLite

- User machine preferences remain in Tauri Store. They are settings, not domain history.
- Machine capability snapshots and live resource samples remain in memory and Tauri events. They are observational and should not generate a database write every two seconds.
- Structured application logs remain in the configured logging destination, not as a row per log event.
- SQLite's `-wal` and `-shm` files are SQLite-managed implementation details. Backups must use SQLite's supported backup mechanism or a quiesced checkpoint/close procedure; never copy the main database file alone while the application is live.

## 3. Target relational model

The table names below are the target vocabulary. Exact column SQL types, `CHECK` clauses, partial-index predicates, and composite foreign keys are to be committed in the Phase 3.5 migration after the current persistence modules are mapped. IDs remain opaque UUID text unless a measured SQLite reason supports another representation.


### SQL representation conventions

Use a deliberately small set of SQLite representations so Rust mappings and constraints stay predictable:

| Data | Representation | Rule |
|---|---|---|
| Entity/process-instance IDs | `TEXT` | Canonical UUID string; process-instance IDs are historical values, not FKs to a worker registry. |
| Counts, declaration order, versions, generation, slot index | `INTEGER` | Add positive/non-negative `CHECK` constraints as appropriate; store unsigned Rust values only after validating they fit SQLite's signed 64-bit range. |
| Boolean flags | `INTEGER` | `CHECK (value IN (0, 1))`; do not use loosely typed strings. |
| Domain timestamps | `TEXT` | Fixed-width UTC RFC 3339 (`YYYY-MM-DDTHH:MM:SS.SSSZ`) so lexical ordering is chronological; normalize at the Rust persistence boundary. |
| Source and bounded JSON snapshots/results | `TEXT` | UTF-8; JSON columns are validated and have an explicit schema/fingerprint version. |
| Fingerprints/content hashes | `TEXT` | Algorithm- and version-prefixed values, not bare ambiguous digests. |
| Large binary or append-only payloads | File | Store byte length, media type, digest and relative storage key in an artifact manifest only when a durable feature requires it. |

Canonical name keys remain a Rust responsibility: use the existing Unicode NFD → full case-fold → NFD normalization, persist the resulting `name_key` beside the display name, and let SQLite's unique index enforce collisions. Do not rely on SQLite `NOCASE` for Unicode case folding. Build canonical JSON and its versioned fingerprint in Rust, then insert the typed projection and JSON snapshot in the same transaction.

Keep status values as constrained `TEXT` enums. `simulations.status` retains the current domain states (`queued`, `running`, `pausing`, `paused`, `completed`, `cancelled`, `failed`). `trials.status` retains logical outcomes (`pending`, `running`, `completed`, `truncated`, `cancelled`, `failed`, `skipped`). `trial_attempts.status` describes physical execution, not game outcome: `running`, `succeeded`, `failed`, `cancelled`, or `interrupted`. A successfully executed but turn-truncated Trial has a `succeeded` Attempt and a `truncated` logical Trial. An attempt left active by process loss is reconciled to `interrupted`; adding this table does not itself authorize retry.

### 3.1 Project and immutable Prototype inspection

| Target table | Purpose and important fields |
|---|---|
| `projects` | `id`, `name`, `name_key`, `notes`, creation/update timestamps. `name_key` is unique for canonical project names. |
| `prototypes` | `id`, `project_id`, `name`, `name_key`, `notes`, `source_file_name`, `source_content`, `source_fingerprint`, creation timestamp. `project_id` cascades only after lifecycle-aware descendant deletion. Source content and fingerprint are immutable. |
| `prototype_options` | `id`, `prototype_id`, `name`, `declaration_order`; unique name/order per Prototype and composite `(id, prototype_id)` key for ownership FKs. |
| `option_items` | `id`, `option_id`, `prototype_id`, `name`, `description`, `declaration_order`; composite FK proves that an Item belongs to the specified Option and Prototype. |
| `prototype_origins` | `id`, `prototype_id`, `kind` (`defaultGame` or `ruleset`), `display_name`, `declaration_order`; at most one `defaultGame` per Prototype. |
| `origin_option_rules` | `(origin_id, option_id)`, `prototype_id`, `selection_mode` (`fixed`/`variation`), `base_item_id`; composite FKs prove that the Origin, Option, and base Item belong to the same Prototype/Option. |
| `origin_allowed_items` | `(origin_id, option_id, item_id)` plus `prototype_id`; stores the complete allowed set including the base Item. A fixed rule permits only its base Item. |

Prototype inspection remains atomic: the source, Options, Items, Origins, rules, and allowed-item rows are committed together. No duplicate JSON copy of inspection data or Ludii-native setting strings is stored. The source fingerprint is computed over the exact UTF-8 source content with a versioned/domain-separated algorithm.

### 3.2 Compiled Variants

| Target table | Purpose and important fields |
|---|---|
| `variants` | `id`, `prototype_id`, optional `name`/`name_key`, `notes`, configuration `fingerprint`, fingerprint version, `is_active`, creation timestamp. Compiled identity/fingerprint is immutable; annotations and activation state are mutable. |
| `variant_selections` | `(variant_id, option_id)`, `prototype_id`, `item_id`; exactly one Item per Option, with composite FKs proving ownership. |
| `variant_origins` | `(variant_id, origin_id)`, `prototype_id`; only Origins whose allowed-item sets contain every selected Item may be associated. |

The current one-row `activation_of_variant` table is redundant state for a one-to-one boolean. Fold `is_active` into `variants` in the target model unless a later requirement introduces activation history. Do not store effective Ludii-native settings: those are derived by the Kotlin adapter from structured Option–Item names.

Variant creation is one transaction. Rust validates a complete selection and matching Origin set before commit; database uniqueness/FKs prevent partial ownership violations. Cross-row completeness and Origin matching remain explicit transactional persistence operations, with a small number of triggers only where direct SQL could otherwise violate a critical immutable boundary.

### 3.3 Simulation configuration and lifecycle

Separate the immutable execution snapshot from the mutable Simulation run:

| Target table | Purpose and important fields |
|---|---|
| `simulation_configurations` | `id`, `variant_id`, `variant_fingerprint_at_creation`, `schema_version`, configuration `fingerprint`, fingerprint version, `master_seed`, `requested_trial_count`, `version_of_trial_seed_derivation`, canonical run-parameter `configuration_json`, creation timestamp. Immutable after insertion. |
| `simulations` | `id`, `configuration_id`, `name`, `notes`, `status`, failure summary, creation/update/start/finish timestamps. This is the run/lifecycle aggregate; annotations and lifecycle change, configuration does not. |
| `simulation_queue` | `queue_sequence` (monotonic integer), `simulation_id` (unique), `enqueued_at`. Explicit FIFO order survives restart. Queue insertion/removal is performed in the same Rust transaction as the corresponding lifecycle transition; avoid hidden trigger-driven queue mutations. |
| `simulation_execution_lease` | singleton key, `simulation_id`, `owner_instance_id`, `generation`, `acquired_at`, `heartbeat_at`. Cross-process durable guard for the one-active-Simulation invariant. |

Keep a versioned canonical JSON snapshot for run-specific parameters because the agent-assignment/configuration structure evolves more quickly than the relational identity model. Retain typed columns for fields needed for filtering, queue planning, and seed derivation (`variant_id`, the Variant fingerprint captured at creation, master seed, requested Trial count, and the seed-derivation version). The JSON contains assignments, agent overrides/defaults, execution limits, randomness assessments, and Ludii/Java version metadata; it does **not** repeat Prototype source text or Option–Item selections. Those are immutable and are obtained through `variant_id → variants → prototypes/options/items`. Validate the typed projection and captured Variant fingerprint against the canonical JSON/fingerprint during creation and reconstitution. This removes the current repeated copy of the same `.lud` source and selection list from every Simulation while preserving the exact Variant identity through a foreign key and fingerprint.

The active Simulation lease must be acquired/released in short `BEGIN IMMEDIATE` transactions. The owner token/generation must be compared on release. The queue is authoritative for order; status is authoritative for lifecycle. A queue entry exists exactly while a Simulation is queued.

### 3.4 Logical Trials and execution attempts

This is the most important execution-schema change:

| Target table | Purpose and important fields |
|---|---|
| `trials` | `id`, `simulation_id`, `trial_number`, `status`, `termination_reason`, compact `result_json`, failure summary, created/start/finish timestamps. Unique `(simulation_id, trial_number)`. **No `worker_id`, process ID, shard ID, slot ID, or redundant derived seed columns.** |
| `trial_attempts` | `id`, `trial_id`, positive `attempt_number`, `status`, `worker_instance_id` (nullable only for legacy rows whose old record never captured a worker), nullable `slot_index` (the old schema never recorded it), unique request/correlation ID, start/finish timestamps, failure code/message, optional compact resource summary. New dispatches must record both process instance and slot. Unique `(trial_id, attempt_number)`. A partial unique index permits at most one active attempt per Trial. |
A Trial is a logical, stable unit of experiment work. An Attempt is one physical execution of that work; a Trial can have zero attempts while pending/skipped and one or more historical attempts once dispatch has begun. The process identity and slot index belong to the Attempt because a process can execute several Trials concurrently and a Trial may eventually have multiple attempts after an explicitly authorized retry/recovery policy. A failed/interrupted attempt must remain visible; a retry creates a new Attempt and re-derives the same child seeds from the logical Trial's immutable seed inputs. No retry policy is enabled merely by introducing the table.

The current seed protocol derives each child seed from `master_seed`, Trial number, the persisted `version_of_trial_seed_derivation`, and a purpose tag: `Game`, `Playout`, or `Agent` plus the stable agent slot. Preserve those inputs/version in the immutable Simulation configuration; do not persist one row per derived seed unless a later protocol requires independently auditable external seeds. The derivation must remain independent of worker identity, process count, slot index, dispatcher thread, retry attempt, and completion order, so a retry of the same logical Trial reuses the same deterministic seed bundle. The full-result JSON may remain in SQLite while it is bounded and queried as a single Trial result. If serialized move/replay payloads become large, move only that payload to an artifact file and keep a small result summary plus artifact reference in SQLite; set the threshold from measurements, not assumption.

`worker_instance_id` is a random Volvelle process-instance UUID, not an OS PID or a stable machine identifier. `slot_index` is a logical local slot index for diagnostics, not a lease that SQLite manages. They are historical attempt attributes, not live pool state and not a foreign key to a supposedly permanent worker table.

### 3.5 Artifact catalog

| Target table | Purpose and important fields |
|---|---|
| `artifacts` | `id`, `kind`, `sha256`, `byte_length`, `media_type`, `storage_key`, `created_at`; unique content key and no absolute path. |
| `simulation_artifacts` | `(simulation_id, artifact_id, role)` for simulation-level reports/manifests. |
| `trial_attempt_artifacts` | `(attempt_id, artifact_id, role)` for attempt-level logs/profiles/traces. |

Add artifact tables when the first durable file-backed output is implemented, not as an empty abstraction. Source `.lud` files are not artifacts in this model: their content remains in `prototypes.source_content` and scratch materializations are deleted.

### 3.6 Target relationship map

```mermaid
erDiagram
    PROJECTS ||--o{ PROTOTYPES : contains
    PROTOTYPES ||--o{ PROTOTYPE_OPTIONS : declares
    PROTOTYPE_OPTIONS ||--o{ OPTION_ITEMS : contains
    PROTOTYPES ||--o{ PROTOTYPE_ORIGINS : inspects
    PROTOTYPE_ORIGINS ||--o{ ORIGIN_OPTION_RULES : defines
    ORIGIN_OPTION_RULES ||--o{ ORIGIN_ALLOWED_ITEMS : permits
    PROTOTYPES ||--o{ VARIANTS : compiles
    VARIANTS ||--o{ VARIANT_SELECTIONS : selects
    VARIANTS ||--o{ VARIANT_ORIGINS : attributes
    PROTOTYPE_ORIGINS ||--o{ VARIANT_ORIGINS : matches
    VARIANTS ||--o{ SIMULATION_CONFIGURATIONS : configures
    SIMULATION_CONFIGURATIONS ||--|| SIMULATIONS : runs
    SIMULATIONS ||--o{ TRIALS : contains
    TRIALS ||--o{ TRIAL_ATTEMPTS : executes
    SIMULATIONS ||--o{ SIMULATION_QUEUE : queues
    SIMULATIONS ||--o| SIMULATION_EXECUTION_LEASE : owns
    TRIAL_ATTEMPTS ||--o{ TRIAL_ATTEMPT_ARTIFACTS : emits
    ARTIFACTS ||--o{ TRIAL_ATTEMPT_ARTIFACTS : describes
    SIMULATIONS ||--o{ SIMULATION_ARTIFACTS : emits
    ARTIFACTS ||--o{ SIMULATION_ARTIFACTS : describes
```

The cardinalities are deliberately different for logical work and physical execution: one Simulation has many logical Trials; each Trial has zero or more historical Attempts (a dispatched Trial has at least one); many Attempts can name the same `worker_instance_id`; and an Attempt belongs to one Trial. There is no permanent `workers` or `slots` entity because a process instance and its local slot index are execution metadata, not domain objects. Artifact tables/edges in this diagram are optional and are introduced only with the first durable file-backed output.

### 3.7 Target index inventory

At minimum, the new DDL should include these query-shaping indexes (exact names are frozen with the migration):

| Index purpose | Uniqueness / predicate |
|---|---|
| Canonical Project name | Unique on `projects.name_key` |
| Prototype name within Project | Unique on `(project_id, name_key)` |
| Option name and declaration order | Unique within Prototype |
| Item name and declaration order | Unique within Option |
| One default-game Origin | Partial unique on `prototype_origins(prototype_id)` where `kind = 'defaultGame'` |
| Variant compiled fingerprint and optional name | Unique within Prototype |
| Variant selection | Primary/unique `(variant_id, option_id)` |
| One queued entry per Simulation | Unique `simulation_id`; ordered by `queue_sequence` |
| One active Simulation | Singleton lease row plus a partial unique active-status index as defense in depth |
| Trial history | `(simulation_id, status, trial_number)` |
| One active Attempt per Trial | Partial unique on `trial_attempts(trial_id)` for active attempt statuses |
| Attempts by JVM process | Non-unique `(worker_instance_id, started_at)`; optionally `(worker_instance_id, slot_index, started_at)` if slot-history queries need it |
| Artifact de-duplication | Unique content hash plus encoding/media-type version where appropriate |

There is intentionally no unique index on `worker_instance_id`, `slot_index`, or a Trial-to-process association. Multiple attempts on one process are expected; slot admission is enforced by the runtime semaphores, not by a database uniqueness approximation of transient scheduling.

## 4. Constraints, indexes, and state ownership

The final DDL should use:

- `PRIMARY KEY` for entity identity and composite unique keys where they are required by ownership FKs;
- `FOREIGN KEY ... ON DELETE` rules that mirror the domain lifecycle, with explicit Rust teardown before deleting a Project/Prototype/Variant containing Simulation history;
- `CHECK` constraints for enum-like statuses, positive counts, non-empty names/keys, valid attempt/slot indexes, and legal result/status combinations;
- unique indexes for canonical names, Option/Item order, one default-game Origin, Variant fingerprints/names, one active Simulation lease, and one active attempt per Trial;
- non-unique indexes for queue order, Simulation status/time, Trial status/number, attempts by process instance, and result-history access;
- composite foreign keys to make it impossible to associate an Item, Origin, or selection with an unrelated Prototype/Option.

No unique constraint may limit one running Trial per JVM process. The only active-execution uniqueness relevant to Trial dispatch is one active attempt per logical Trial. One JVM process may own many active attempts, up to its in-memory local slot capacity.

Prefer explicit Rust transactions with conditional updates (`WHERE status = expected_status`) for Simulation/Trial lifecycle transitions. Keep triggers for narrow invariants that must be enforced even when multiple application processes or direct SQL writers are involved: immutable source/inspection/configuration fields, the single-active-lease invariant, and any cross-row completion condition that cannot be expressed with FKs/unique/check constraints. Avoid trigger-driven hidden side effects for ordinary queue writes or result aggregation. Keep trigger names/messages and schema tests aligned with the intended invariant.

## 5. What must not be persisted as relational rows

| Concern | Owner | Reason |
|---|---|---|
| JVM child handles, health checks, process permits | Rust worker pool | Live OS resources; cannot survive restart as meaningful rows. |
| Coroutine jobs, RPC futures, request queues | Kotlin/Rust memory | Live execution state; serialized representation would be stale immediately. |
| Per-shard semaphores and slot occupancy | Rust/Kotlin memory | Synchronization state; process/slot counts are derived from the live pool. |
| Machine CPU/RAM samples every two seconds | Machine monitor + Tauri events | High-volume transient telemetry, not domain state. |
| User machine preferences | Tauri Store | Local user settings, independently versioned and not relational domain data. |
| Temporary `.lud` materializations | OS/app temp directory | Ludii adapter scratch input, always regenerated from immutable source. |
| Compiled Ludii `Game`, `Context`, `Trial`, agents and search trees | Kotlin heap | Mutable runtime objects with process/thread ownership. |
| Raw benchmark/JFR/NMT/heap-dump/event-trace files | Artifact directory | Large append-only diagnostics, better represented as files with a manifest. |

## 6. Migration and implementation sequence

Do not rewrite `001_initial_schema.sql` or `002_allow_multiple_running_trials_per_worker.sql`. Existing user databases must be upgraded with forward migrations.

Phase 3.5 should be delivered as one coordinated persistence change:

1. Inventory every SQL projection, write path, trigger/index assertion, DTO mapping, and test fixture. Freeze the table/column vocabulary and all deletion/recovery semantics from this document.
2. Add a migration-upgrade test that starts from a database at version 2 with representative Projects, Prototypes, Variants, queued/active/terminal Simulations, and Trials; apply the new migration and compare every preserved identity, status, timestamp, seed/config snapshot, and result.
3. Add a forward migration (expected version `003`) that creates the target configuration/attempt structures, copies existing Simulation configuration rows, converts each non-null legacy `worker_id` into an attempt-history row, sets the historical `slot_index` to `NULL` because the old schema never recorded it, removes worker attribution from logical Trial storage, and rebuilds all indexes/FKs/triggers transactionally. Preserve legacy IDs, timestamps, statuses, and JSON payloads; map a legacy `running` row to an `interrupted` physical Attempt and let the existing startup-recovery policy reconcile the logical Trial in a separately tested transaction.
4. Refactor Rust domain/persistence rows and queries so `Trial` no longer exposes `worker_id`; execution dispatch creates/completes `TrialAttempt` records around the RPC while `Trial` retains logical status/result.
5. Add artifact catalog tables only with the first file-backed diagnostic/replay feature; do not add an unused artifact system in advance.
6. Update architecture/development docs and schema integration tests from the new migration. Test fresh-database creation and in-place version-2 upgrade separately.
7. Verify `PRAGMA foreign_key_check`, index uniqueness/predicates, query plans for the queue and Trial history, and database backup/restore. Never delete the user's database to make this migration pass.

A migration must not silently retry interrupted Trials. Existing `running` Trials become a recorded in-flight attempt and are resolved by the existing restart/recovery policy. The new schema only makes attempt history possible; retry is a separate execution-policy decision requiring idempotence and seed guarantees.

## 7. Schema-test and migration-tooling correction applied now

The reported test expected `ix_running_trials_by_worker`, which is created by migration 002, while its migration-history assertion still expected only migration 001. The schema test now asserts both applied versions and verifies that the worker lookup index is non-unique and the obsolete unique index is absent.

The SQLx migrator is embedded at compile time. `client/src-tauri/build.rs` now emits `cargo:rerun-if-changed=migrations`, so adding or removing a migration causes Cargo to rebuild the embedded migration list rather than reusing a stale test binary. Existing migration contents remain immutable; future schema work must add migration 003 or later.

## 8. Acceptance criteria for Phase 3.5

- Fresh databases apply every migration and produce the exact target schema.
- A populated version-2 database upgrades without losing or changing domain IDs, immutable source, Variant selections, Simulation configuration, queue order, Trial results, timestamps, or terminal states.
- Two or more active Trial attempts can reference the same `worker_instance_id`; no schema constraint models one Trial per JVM.
- A logical Trial has at most one active attempt, and completed/failed/interrupted attempt history is retained.
- Application restart never reconstructs live permits/semaphores from stale rows.
- No SQLite write transaction remains open across worker RPC or Ludii execution.
- Deletion and cascade behavior still waits for active execution teardown and preserves terminal-history rules.
- Temporary source files are cleaned after success/failure and stale Volvelle-owned temp directories are safely recoverable.
- Large diagnostics/replay files are never inserted wholesale into SQLite; manifest/file crash consistency and orphan cleanup are covered when artifact storage is introduced.
- Rust schema tests verify both clean creation and upgrade from the previous schema; `PRAGMA foreign_key_check` returns no violations.

Phase 3.5 does not run the deferred full benchmark system. Focused migration, persistence, ownership, lifecycle, and recovery tests are required during implementation. The full target-architecture benchmark/resource/fault campaign remains Phase 6 after Phase 5 freeze.
