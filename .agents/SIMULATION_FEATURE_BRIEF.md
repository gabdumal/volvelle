# Simulation feature — implementation brief

> **Audience:** coding agents and engineers implementing Volvelle Simulations.  
> **Authority:** this brief defines product and architecture decisions. The Phase 0 report remains authoritative for measured Ludii 1.3.14 behavior; Rust source and migrations are authoritative for implemented Phase 1 contracts.

## 1. Objective

A Simulation is a persisted experiment over one immutable Variant configuration. It contains an ordered set of Trials; each Trial is one execution of the game with one AI assignment per player position. A user can inspect its original configuration, monitor execution, stop or cancel it, and analyze the resulting Trials.

The Simulation feature is owned by Rust and SQLite. Kotlin is a narrow Ludii execution adapter. React presents the workflow but does not own execution state or business policy.

## 2. Decisions already made

- **Reproducibility policy: best effort.** Do not reject agents solely because their complete random path is not seedable. Classify the Simulation as `guaranteed` only when the game's random sources and every configured Agent path are certified seedable. Otherwise classify it as `bestEffort` and explain that replay is not guaranteed.
- **Duplicate rule:** only a newly submitted `guaranteed` Simulation is subject to duplicate rejection. Reject it when the same execution configuration and root seed have already been used, including a prior `bestEffort` Simulation. `bestEffort` Simulations may repeat an existing configuration and seed, including one belonging to a guaranteed Simulation.
- **Seed is required.** The creation form generates an editable seed once when initialized; Rust persists the submitted value. Do not silently replace a missing seed with an unseeded run.
- **Rust owns asynchronous orchestration.** Rust schedules Trials, persists state/results, handles Pause/Stop/Cancel, derives child seeds, and exposes progress. Kotlin executes one prepared Trial and returns structured facts; it does not own a Simulation queue, database, lifecycle, retries, or aggregates.
- **Initial execution is sequential.** At most one Trial may be running for a Simulation. Do not add parallel Trials until Ludii concurrency and agent isolation have been verified.
- **Pause is between Trials.** The active Trial is allowed to finish; then the Simulation enters `paused` before another Trial starts.
- **Stop is cooperative.** Let the active Trial finish naturally or hit the configured turn cap. Do not interrupt its AI search. Preserve that Trial and every earlier result; mark not-yet-started Trials `skipped`.
- **Cancel is forceful.** Rust cancels the current Simulation worker process. Preserve completed Trials. Mark the active Trial `cancelled` (keep a partial result if the worker returns one; otherwise result is absent) and mark pending Trials `skipped`. A dedicated Simulation worker must be used so cancellation cannot kill the shared game-inspection/compilation sidecar.
- **Native game termination takes precedence over Volvelle limits.** A Trial that ends naturally is `completed`, even if a count happens to equal the configured cap. A still-live Trial stopped before the next over-limit decision is `truncated`, with no winner/ranking.

## 3. Domain model

### Simulation configuration

An immutable execution snapshot contains:

- Variant identity for navigation and persistence.
- Exact `.lud` source-content fingerprint and effective Variant configuration fingerprint/options.
- Game metadata needed for validation.
- Requested Trial count and root seed.
- Optional maximum turns per player and starting-player rotation setting.
- One assignment for each player position: Ludii registered Agent name, effective agent settings, and trusted randomness assessment. Each initial player position receives a stable `agentSlot`; player-to-Agent mappings can change during a Trial without changing Agent identity.
- Ludii and Java versions, plus the Trial seed-derivation version.

Simulation name and notes are editable descriptive metadata, not execution configuration. They do not participate in duplicate identity.

The registered name returned by Ludii's game-filtered `AIRegistry` is the Agent identifier. Do not persist only the implementation class name; different registry entries can represent differently configured agents of the same class.

### Reproducibility classification

`guaranteed` requires all of the following to be `Guaranteed`:

1. All random sources used by the selected game path.
2. Every configured Agent path, including its configured strategy.

Any `NotGuaranteed` or `Unverified` source makes the Simulation `bestEffort`. Preserve the evidence/details used to make the assessment. Reproducibility is a claim about the complete configured execution path, not merely the presence of a seed field.

### Execution identity and duplicate protection

The versioned SHA-256 execution fingerprint includes:

- Exact source content hash (domain-separated SHA-256).
- Effective Variant fingerprint, options, and game metadata.
- All player assignments, registry names, and effective Agent settings.
- Requested Trial count, turn cap, starting-player rotation.
- Ludii/Java versions and seed-derivation version.

It excludes:

- Root seed (compared as a separate key).
- Variant database ID (duplicate imports of the same data/configuration remain equivalent).
- Simulation name and notes.
- Runtime randomness assessments (classification evidence can evolve without changing game execution configuration).

The database has a partial unique index on `(fingerprint, seed)` for `guaranteed` rows and a `BEFORE INSERT` trigger that atomically rejects a new guaranteed row if any earlier row (including best-effort) used the same identity and seed. Rust preflight validation reports the domain error early; the database constraints protect concurrent inserts. Best-effort inserts are not rejected.

The source fingerprint covers the `.lud` text currently imported by Volvelle. Companion resources are not transferred by the existing import pipeline; when asset import is added, their content hashes must be added to execution identity before claiming exact-data deduplication for asset-dependent games.

### Trial seed derivation

Use a versioned, deterministic derivation from `(root seed, Trial number, purpose, Agent slot)`. Do not include Simulation or Trial UUIDs: identical guaranteed configurations with identical root seeds must derive the same streams even when the user re-creates them after deleting/reinstalling local application data.

Phase 1 defines `derive_seed_of_trial()` using SHA-256 domain separation (`volvelle-trial-seed-v1`). It produces separate streams for game Context, playout fallback, and each Agent slot. The version is part of the immutable configuration fingerprint. Agents that do not expose a seed API may ignore their child seed; this is why such a Simulation remains `bestEffort`.

## 4. Lifecycle and Trial semantics

### Simulation states

| State | Meaning |
|---|---|
| `queued` | Persisted and waiting for a Rust worker. |
| `running` | A Trial may be scheduled or executing. |
| `pausing` | Pause requested; current Trial is allowed to finish. |
| `paused` | No Trial is running; no next Trial starts until resumed. |
| `stopping` | Stop requested; current Trial finishes normally, then pending Trials are skipped. |
| `cancelling` | Cancel requested; Rust is terminating the dedicated Simulation worker. |
| `completed` | Every requested Trial resolved as `completed` or `truncated`. |
| `stopped` | Stop completed; existing Trial results remain and unstarted Trials are skipped. |
| `cancelled` | Cancel completed; existing completed results remain, active Trial is cancelled if one existed, and remaining Trials are skipped. |
| `failed` | Execution could not continue; active Trial is failed and unstarted Trials are skipped. |

`pausing`, `stopping`, and `cancelling` are explicit intermediate states, not terminal outcomes. Terminal states are `completed`, `stopped`, `cancelled`, and `failed`.

### Trial states

| State | Meaning | Outcome statistics? |
|---|---|---|
| `pending` | Allocated but not started. | No |
| `running` | Currently executing. | No |
| `completed` | Ludii reports `Trial.over() == true`; natural game outcome and ranking are available. | Yes |
| `truncated` | Volvelle reached its per-player decision-turn cap before Ludii ended the game. Preserve partial trace and measurements, but no winner/ranking. | No |
| `cancelled` | The active worker was forcibly terminated. Preserve partial trace if available; outcome may be absent. | No |
| `failed` | Trial execution failed. Preserve failure details. | No |
| `skipped` | Never started because the parent Simulation stopped, was cancelled, or failed. | No |

A Trial's `terminationReason` explains why it resolved: `gameEnded`, `maxTurnLimitReached`, `forceCancelled`, `executionFailure`, `simulationStopped`, `simulationCancelled`, or `simulationFailed`.

A Simulation is `completed` when all requested Trials are `completed` or `truncated`. A failure, stop, or cancellation produces its corresponding terminal Simulation status; remaining pending Trials become `skipped`. Never count `truncated`, `cancelled`, `failed`, or `skipped` Trials as completed outcomes.

### Stop versus Cancel

- Stop: `running → stopping`; finish the active Trial normally. After its result is persisted, do not start another Trial, mark pending Trials `skipped` with `simulationStopped`, and transition to `stopped`.
- Cancel: `running/pausing/stopping → cancelling`; kill only the dedicated worker for that Simulation. Mark the active Trial `cancelled` with `forceCancelled` (partial result optional), skip pending Trials with `simulationCancelled`, and transition to `cancelled`.
- Stop or Cancel from `queued`/`paused` can transition directly to the corresponding terminal state because no Trial is active.
- Failure marks an active Trial `failed`, skips pending Trials with `simulationFailed`, and ends the Simulation as `failed`.

Completed Trial rows are immutable historical results. Never delete or reset them as a side effect of Stop, Cancel, or failure.

### Maximum turns per player

`maxTurnsPerPlayer` counts **decision opportunities**, not low-level actions or serialized moves:

- Count one when a player is asked to make a decision.
- A compound Ludii Move containing multiple actions counts as one decision.
- In simultaneous steps, count one opportunity for each active player asked to decide.
- Setup moves do not count as player turns.
- Before a decision step, if any player who must participate would exceed their cap, stop before asking any participant for a decision. For a simultaneous step, check all active participants before collecting any choices; do not persist a half-resolved simultaneous turn.
- Check `Trial.over()` first. If the game ended naturally, the Trial is `completed`; only a still-live Trial is `truncated`.

The result records `turnsByPlayer` separately from setup/playout move counts. Phase 2 must implement this rule around the verified Ludii step/agent-selection API and add alternating, simultaneous, multi-player, and compound-move tests.

## 5. Trial result model

Preserve the native Ludii ranking array. Rank 1 is best; ties can share fractional ranks; draws do not necessarily have a universal numeric score. `winnerPlayerNumber` is optional (for draws or incomplete Trials).

Persist, where available:

- Trial number, lifecycle state, termination reason, timestamps, duration.
- Winner and original per-player ranking for naturally completed games.
- Initial and final player-to-agent mappings; record mapping changes if agent-level move attribution is needed.
- Setup moves, playout moves, serialized move history, and serialization version.
- Per-agent decision count and thinking time.
- Per-player decision-turn counts.
- Failure details or partial cancellation data.

The mapping can change within a game (Phase 0 observed a swap in Broken Line). Player number and Agent slot are therefore distinct identities. Each Trial starts with one stable slot per player position; its initial mapping must match the Simulation assignments, and its final mapping must remain a complete one-to-one mapping. Aggregate by Agent only after applying the recorded mapping.

## 6. Backend and asynchronous architecture

### Ownership

**Rust (`client/src-tauri`) owns:**
- Simulation/Trial domain, validation, immutable snapshots, identity and duplicate policy.
- SQLite persistence and atomic lifecycle transitions.
- Job scheduling, one-at-a-time Trial orchestration, retries policy, progress, Pause/Stop/Cancel, and aggregation.
- Per-Trial/per-purpose seed derivation.
- Managing and terminating a dedicated Simulation worker process.

**Kotlin (`ludii-service`) owns only Ludii mechanics:**
- Load the supplied source and effective options.
- Resolve/instantiate the requested game-compatible registered AIs.
- Initialize supported RNG sources with the supplied child seeds.
- Execute exactly one Trial with supplied per-agent limits and turn instrumentation.
- Return the structured Trial result, mappings, timings, and diagnostics.

Kotlin must not own a persistent Simulation queue, application lifecycle, database schema, Trial aggregation, retry decisions, or frontend progress state.

### Process and request model

1. Rust persists a Simulation in `queued` and preallocates its Trial rows in the same transaction.
2. Rust's async coordinator launches a **dedicated JVM worker process for that Simulation**. The existing shared Ludii sidecar remains dedicated to `game.inspect`, `game.compile`, and diagnostics.
3. Rust changes the Simulation to `running`, then marks one pending Trial `running` before dispatch.
4. Rust derives the game, playout, and per-Agent child seeds and calls the worker's `simulation.executeTrial` request for exactly one Trial.
5. Kotlin executes the Trial and returns one response. It sends no business-level lifecycle decisions.
6. Rust validates the response, persists the Trial result, and schedules the next Trial if the Simulation is still `running`.
7. Pause takes effect between responses. Stop waits for the current response and then skips remaining Trials. Cancel terminates that Simulation's worker process; a process kill must never affect the shared Ludii inspection/compilation sidecar.
8. Rust persists final state and exposes it to the Frontend. UI navigation/component lifetime does not control the worker.

The RPC call may last longer than the current 30-second inspection/compilation timeout; Simulation workers need a separate timeout policy based on configured AI limits plus a safety margin. Rust performs the blocking RPC/process wait away from the async executor (for example, `spawn_blocking`) and owns process supervision. Start with one active Trial per Simulation and a bounded global number of Simulation workers (initially one) until memory and Ludii isolation are tested.

No Kotlin notification/job framework is required for the first implementation: Rust knows the current Trial from persisted state and can report progress at Trial boundaries. Per-move streaming progress can be added only if the UI demonstrates a need.

## 7. Phase 1 implementation currently in the repository

The first Rust domain/persistence slice is under `client/src-tauri/src/features/simulations/`:

- Domain types and validation for immutable configuration, Agent assignments, reproducibility assessment, lifecycle, Trial states/results, mappings, timings, and per-player turns.
- Source-content hashing, configuration fingerprinting, and deterministic versioned child-seed derivation.
- Operations to create/read/list Simulations, transition lifecycle, allocate/start/finish/list Trials.
- SQLite migration `0002_simulations.sql` with Simulation and Trial tables, foreign keys, immutable configuration/identity triggers, an atomic duplicate-policy trigger plus guaranteed-run unique index, and one-running-Trial-per-Simulation constraint.
- Typed Rust RPC request/response contract in `client/src-tauri/src/integrations/ludii_simulation.rs` for a one-Trial Kotlin adapter, with `execute_ludii_trial_on_blocking_pool()` bridging its blocking call into Rust async orchestration.

Phase 1 is **started, not complete**. Tauri commands/DTOs, integration of the live Ludii capability assessment, aggregation queries, application worker manager, process supervision, and full Rust test execution remain to be completed. No Simulation frontend is implemented.

## 8. Remaining implementation phases

### Finish Phase 1 — Rust application boundary

- Add Tauri commands and Specta DTOs for create/get/list/control/list-Trials.
- Connect trusted runtime/agent discovery to creation validation and seedability assessments.
- Implement aggregate queries derived from persisted Trial rows.
- Add a Rust-owned async coordinator with persisted state recovery on application restart.
- Add dedicated worker-process management and timeouts; preserve the shared Ludii sidecar.
- Test concurrent duplicate creation, stop/cancel races, crash/restart recovery, and all lifecycle transitions.

### Phase 2 — Minimal Kotlin single-Trial runner

- Add the one-Trial `simulation.executeTrial` service method and matching transport DTOs.
- Use Ludii's game-filtered `AIRegistry` and registry names.
- Initialize game, fallback, and supported Agent RNG streams from supplied child seeds.
- Use `Model.startNewStep` (or another verified path) where per-agent time/iteration/depth limits are required; `Game.playout` does not forward iteration/depth.
- Implement decision-turn counting and maximum-turn truncation semantics.
- Return complete/incomplete Trial results, player-agent mapping, timing, and versioned move serialization.

### Phase 3 — Frontend

- Add Simulations to Variant detail.
- Add a creation form with one Agent assignment per player, a once-generated editable seed, limits, and settings.
- Show best-effort/guaranteed reproducibility classification and explanation.
- Show lifecycle/progress and Pause/Stop/Cancel controls.
- Show individual Trial outcomes, incomplete states, and aggregate statistics.

### Phase 4 — Advanced features

- Move-history replay and richer Ludii analysis metrics.
- Optional parallel execution after concurrency verification.
- Companion asset import and inclusion of all asset digests in execution identity.
- Third-party AI support and deeper Agent parameter discovery.

## 9. Required engineering rules

- Keep Rust authoritative. Keep Kotlin limited to one Trial's Ludii work.
- Do not hardcode Ludii Agent names; use the game-filtered registry and persist registry names.
- Do not upgrade `bestEffort` to `guaranteed` without auditing the complete configured path.
- Keep root seed, seed-derivation algorithm version, and runtime versions in the immutable snapshot.
- Use source/effective-configuration content identity, not database IDs, for duplicate protection.
- Do not reject best-effort duplicates. Reject guaranteed duplicates with the same execution identity and root seed, even if the earlier run was best-effort.
- Do not treat a max-turn truncation as a natural winner/draw.
- Do not count incomplete Trial states in normal outcome statistics.
- Preserve completed Trial records on every terminal path.
- Stop is cooperative; Cancel can kill only the dedicated Simulation worker.
- Keep one Trial active per Simulation until concurrency safety is demonstrated.
- Do not claim production execution exists while only Phase 0 probes and Phase 1 contracts are present.

## 10. Reference documentation

- [Phase 0 Ludii 1.3.14 capability report](../ludii-service/docs/phase-0-capability-probe.md)
- [Architecture](../docs/architecture.md)
- [Domain model](../docs/domain-model.md)
- [Roadmap](../docs/roadmap.md)
- [Development setup](../docs/development.md)
