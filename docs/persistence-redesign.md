# Persistence and artifact storage architecture

**Status:** Phase 3.5 fresh-schema implementation and focused persistence/schema validation are recorded as passed in the Phase 5 freeze marker. The database was intentionally dropped before this phase, so migration `001_initial_schema.sql` is the canonical schema for new installations. The Phase 6 benchmark, stress, and packaged-acceptance harness is implemented; live acceptance campaigns are underway.

This document describes the implemented storage boundaries and the decisions that govern future persistence work. SQLite is the durable domain store; it is not the live execution scheduler or a high-frequency event log.

## 1. Storage ownership

| Technology | Owns | Must not own |
|---|---|---|
| SQLite | Projects, immutable Prototype inspection, Variants, Simulation configuration/lifecycle, logical Trial state, physical Trial Attempt history, FIFO queue and active-Simulation lease | JVM handles, coroutine jobs, semaphores, per-move events, live telemetry |
| Rust memory | Global scheduler, active Simulation coordination, process supervision, memory reservations, JVM shard registry, global/per-shard slot permits, in-flight RPC bookkeeping | Durable results or authoritative lifecycle state |
| Kotlin/JVM memory | Coroutine scope, bounded execution slots, Ludii `Game`, `Context`, `Trial`, RNG state, agents, search trees, playback and intermediate outcomes | Global Simulation queue, durable persistence, process admission |
| OS temporary directory | Short-lived `.lud` materializations and other reproducible adapter scratch files | Canonical Prototype source or irreplaceable results |
| Artifact directory | Large durable diagnostics, profiles, crash reports, event traces, and replay payloads when introduced | Small queryable domain state |
| Tauri Store | User-local preferences | Simulation results or shared domain state |

### The key decision

**Do not create a second semi-persistent database for an active Simulation.** The volatile execution state already belongs in Rust and Kotlin memory. SQLite receives only meaningful durable transitions.

A Trial does not write every move, AI decision, search node, or playback step. It is claimed once, executed without an open SQLite transaction, and finalized once. Simulation lifecycle changes and explicit recovery transitions are also persisted. If later requirements demand periodic recovery checkpoints, introduce one canonical, bounded checkpoint format at a deliberate safe boundary; do not turn the move loop into a write stream.

This avoids a second consistency protocol between SQLite and an in-memory or temporary-file ledger. After a crash, durable `running` Trials and Attempts are recognizable and can be marked interrupted; stale semaphores and process handles are never reconstructed.

## 2. Is SQLite suitable for concurrent Trials?

Yes, for the current persistence workload, with deliberate transaction boundaries.

SQLite provides:
- Multiple concurrent readers.
- WAL mode, allowing readers to continue while a writer commits.
- A single writer at a time.
- A busy timeout so short writer contention waits rather than immediately failing.

Volvelle configures:
- WAL journal mode.
- An eight-connection SQLx pool for UI, coordinator, and concurrent read operations.
- A five-second SQLite busy timeout.
- Foreign keys on every connection.
- `trusted_schema = OFF` on every pooled connection.

The single-writer rule remains real. More connections do not create parallel write throughput. The design therefore keeps writes short and bounded:

1. **Claim:** one `BEGIN IMMEDIATE` transaction checks the Simulation lifecycle, changes one logical Trial from pending to running, inserts its physical Attempt, and commits.
2. **Execute:** no SQLite transaction is held while the worker performs JSON-RPC or Ludii work.
3. **Finish:** one `BEGIN IMMEDIATE` transaction validates lifecycle, persists the Trial result/status, finalizes the active Attempt, and commits.
4. **Lifecycle:** queue, pause, cancellation, and finalization changes use short transactions with conditional state checks.

No SQL transaction may span a worker lease wait, process startup, JSON-RPC request, coroutine suspension, game playback, or agent search.

At the planned small number of concurrent JVM slots, this produces a small number of short writes per Trial rather than a write per move. If Phase 6 measurements show the writer is saturated, first consider batching claims or result commits while preserving crash semantics. Only measured write contention justifies another persistence technology.

## 3. Current relational model

The migration preserves the repository's established table vocabulary for Projects, Prototypes, Options, Items, Origins, and Variants, while changing the execution schema to reflect process/slot separation.

### 3.1 Projects and immutable Prototype inspection

- `projects` stores canonical project identity and annotations.
- `prototypes` stores the immutable Ludii source text and source filename.
- `options_of_prototype` and `items_of_option` store normalized inspection results and declaration order.
- `origin_definitions_of_prototype`, `options_of_origin_definition`, and `items_allowed_by_origin_option` store Default game/ruleset provenance and allowed Option–Item combinations.

Prototype source and inspection are persisted atomically. Composite foreign keys enforce that an Item belongs to the same Option and Prototype, and that Origin rules reference Items from the correct Option/Prototype. Source and inspection rows are immutable after inspection.

The exact source remains in SQLite. Temporary `.lud` materializations are derived scratch files and are deleted after use or cleaned during stale-temp recovery.

### 3.2 Variants

- `variants_of_prototype` stores the compiled Option–Item fingerprint, optional name, notes, and `is_active`.
- `option_selections_of_variant` stores one selected Item per Option.
- `origins_of_variant` stores matching Origin attributions.

Variant activation is a boolean on `variants_of_prototype`; the redundant one-to-one `activation_of_variant` table is removed. New rows start inactive while the creation transaction stores their selections and Origin attributions, then the database permits activation only when every Prototype Option has exactly one selected Item. Direct insertion as active is rejected. Origin attribution independently verifies that the selected Items are allowed by that Origin. The effective Ludii settings remain derived by Kotlin from structured selections.

### 3.3 Simulations and queue

`simulations` remains the aggregate root for the run. It stores:
- Mutable annotations (`name`, `notes`).
- Lifecycle status and failure summary.
- Creation/update/start/finish timestamps.
- Immutable configuration columns and the canonical JSON configuration snapshot, including the captured Variant execution snapshot.

The configuration is one-to-one with the Simulation and has no independent lifecycle or consumers. Keeping it in the same aggregate row makes creation atomic and avoids a join for every Simulation read. The configuration immutability trigger protects the snapshot after insertion. A separate configuration table should be introduced only if configuration identity gains independent reuse/versioning; it is not required merely to improve Trial concurrency.

`simulation_queue` stores durable FIFO order. `simulation_execution_lease` is the database guard for the one-active-Simulation invariant. The lease is lifecycle state, not a JVM or Trial-slot lease. Rust acquires/releases it in short transactions and compares the owner/generation where applicable.

### 3.4 Logical Trials and physical Attempts

This is the execution redesign's most important distinction.

`trials_of_simulation` stores logical work:
- Stable Trial ID and owning Simulation.
- Trial number and logical status.
- The Trial's signed 64-bit `seed_of_game`, generated independently from the OS CSPRNG, immutable after insert, and unique within the owning Simulation.
- Termination reason, compact result JSON, and failure summary.
- Creation/start/finish timestamps.

It does **not** store a JVM worker ID, process ID, shard ID, or slot index.

`trial_attempts` stores physical executions:
- Attempt ID and owning logical Trial.
- Monotonic attempt number within that Trial.
- Attempt status (`running`, `completed`, `failed`, `interrupted`, or `cancelled`).
- Random Volvelle process-instance UUID (`worker_instance_id`).
- Local JVM slot index (`slot_index`).
- Start/finish timestamps and failure metadata.

Constraints:
- A Trial has at most one active Attempt, enforced by a partial unique index on `id_of_trial WHERE status = 'running'`.
- A process slot has at most one active Attempt, enforced by a partial unique index on `(worker_instance_id, slot_index) WHERE status = 'running'`.
- There is deliberately no unique index on `worker_instance_id` alone: many active Attempts may reference one JVM process UUID.
- A physical Attempt's identity, process, slot, and start time are immutable.
- Attempt history is deleted only with its logical Trial through the parent lifecycle cascade.
- No retry policy is enabled by the schema. A future retry creates another Attempt for the same logical Trial and must reuse that Trial's immutable `seed_of_game`; the retry does not generate a new logical Trial seed.
- A composite unique constraint on `(id_of_simulation, seed_of_game)` rejects duplicate game seeds inside one Simulation without requiring global uniqueness across separate Simulations. The Trial identity trigger protects the seed from updates.

Trial has no worker/process identity in its domain model or response. The atomic claim returns a `ClaimOfTrial` containing the logical Trial and exact Attempt ID; finish, interruption, and recovery operations address that Attempt ID directly. Read models that need execution attribution query Attempt history.

### 3.5 Artifacts

No empty artifact catalog is created in Phase 3.5. Add `artifacts`, `simulation_artifacts`, and `trial_attempt_artifacts` only with the first durable file-backed output feature.

When introduced:
- Files are content-addressed by SHA-256 and stored under an application-owned artifact root.
- SQLite stores metadata, relative storage keys, byte length, media type, and ownership links—not absolute paths or large file contents.
- Writes use a temporary file, fsync/close as required, atomic rename into the content-addressed location, then a short metadata transaction.
- Startup maintenance removes orphan temporary files and verifies missing/corrupt referenced artifacts; it never silently deletes a referenced artifact.
- Small Trial result summaries remain in SQLite. Large replay/move payloads move to an artifact only after a measured size threshold and a concrete serialization contract exist.

## 4. What remains in memory or files

| Data | Storage |
|---|---|
| Active worker process handles, liveness, restart state | Rust memory |
| Process memory reservations and admission | Rust memory |
| Per-process/global slot occupancy and exclusive/shared leases | Rust semaphores and pool state |
| Active Simulation scheduler task and lifecycle watch channels | Rust memory |
| JSON-RPC futures and correlation bookkeeping | Rust/Kotlin memory |
| Coroutine jobs and service scope | Kotlin memory |
| Ludii Game/Context/Trial/agents/search trees | Kotlin heap |
| Intermediate moves, AI decisions, per-turn metrics | Kotlin heap; aggregate into final Trial result |
| CPU/RAM/GC samples used for live Usage display | Machine monitor and Tauri events |
| User performance preferences | Tauri Store |
| Temporary `.lud` files | OS temp directory, scoped and cleaned |
| JFR/NMT/heap dumps, event traces, profiles and large replays | Artifact directory when the feature is introduced |

Do not persist a semaphore count, coroutine identity, OS PID, or process handle. These are runtime facts and become stale on restart. Persist only the process-instance UUID and slot index as historical Attempt attributes.

## 5. Fresh schema and migration policy

The previous database was dropped at the maintainer's direction. The current `001_initial_schema.sql` is therefore a fresh canonical schema, not an upgrade script. The superseded `002_allow_multiple_running_trials_per_worker.sql` is removed; its non-unique process lookup behavior is now represented directly by `trial_attempts` indexes in migration 001.

`client/src-tauri/build.rs` watches the migrations directory because `sqlx::migrate!` embeds migrations at compile time. Keep that directive whenever adding or removing a migration.

Future changes must:
1. Before public release, edit `001_initial_schema.sql` directly and reset disposable local databases when its shape changes. Do not add compatibility migrations or data-copy code to preserve development data.
2. Update Rust persistence queries and row mappings in the same patch.
3. Update schema integration tests to assert columns, indexes, triggers, foreign keys, and state constraints.
4. Test clean creation through `connect_database`.
5. Run `PRAGMA foreign_key_check` and verify queue/Trial query plans.
6. Never hold a write transaction across worker execution.
7. Introduce forward migrations only after a public release creates user data that must survive upgrades.

## 6. Phase 3.5 acceptance

Focused correctness checks required during implementation:
- Fresh database applies exactly migration 001.
- `PRAGMA foreign_key_check` returns no rows.
- A running Trial claim and Attempt insert commit atomically.
- Several active Attempts can share one `worker_instance_id` with distinct slot indexes.
- One Trial cannot have two active Attempts.
- Attempt process/slot attribution cannot be reassigned.
- Trial completion and Attempt completion commit together.
- Startup recovery marks active Attempts `interrupted` and logical Trials `failed`.
- Simulation/Trial/Attempt deletion cascades preserve lifecycle rules.
- WAL mode and busy timeout are active on the application pool.
- No database transaction remains open during JSON-RPC or Ludii execution.

The Phase 6 tooling for concurrency benchmarks, write-contention stress, fault injection, profiling, and packaged acceptance is implemented. Those campaigns remain disabled until the Phase 5 architecture freeze.
