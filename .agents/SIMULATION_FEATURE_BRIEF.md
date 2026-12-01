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

The result records `turnsByPlayer` separately from setup/playout move counts. The current Kotlin Phase 2 executor implements this rule around `Model.startNewStep` and has been exercised with alternating, simultaneous, multi-player, and single-player fixtures. Compound-move-specific coverage remains a follow-up.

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

## 7. Phase 1 implementation — application foundation

Phase 1 is implemented in `client/src-tauri/src/features/simulations/` and `client/src-tauri/src/integrations/`:

- Domain types, validation, immutable configuration snapshots (including exact `.lud` text), Agent assignments, reproducibility assessment, lifecycle, Trial states/results, mappings, timing, and per-player turns.
- Versioned source/configuration fingerprints and deterministic child-seed derivation.
- The selected best-effort policy and atomic guaranteed duplicate protection, including detection of earlier best-effort runs with the same identity and seed.
- SQLite migration, persistence operations, preallocated Trials, immutable identity triggers, one-running-Trial constraint, terminal pending-Trial handling, and summary aggregation.
- Tauri/Specta commands for create/get/list, Trial listing, summary, and Start/Pause/Resume/Stop/Cancel.
- Trusted game-filtered Agent discovery and randomness assessments from the shared Ludii sidecar during creation.
- `CoordinatorOfSimulations`, which owns sequential Trial scheduling, lifecycle transitions, per-Trial seed derivation, failure handling, and restart recovery.
- Dedicated worker process management. The shared inspect/compile sidecar is not terminated by Simulation Cancel.

## 8. Phase 2 implementation — Kotlin Trial executor

The Phase 2 implementation is in place. Kotlin provides `simulation.executeTrial`, with one fully prepared Trial per request. The dedicated `SimulationWorkerMainKt` process exposes only `ping` and this operation; the shared `MainKt` sidecar remains dedicated to inspection, compilation, Agent discovery, and Phase 0 diagnostics.

`ExecutorOfLudiiTrial`:

- Verifies the expected Ludii and Java runtime versions.
- Materializes the immutable `.lud` source and loads effective Variant options.
- Resolves each selected registry name through Ludii's game-filtered `AIRegistry`.
- Seeds the game Context RNG from the Trial's Game child seed.
- Applies supported per-Agent time, iteration, depth, and leniency settings through an Agent adapter.
- Uses `Model.startNewStep` so alternating and simultaneous decisions follow Ludii's model step and per-Agent mapping behavior.
- Counts player decision opportunities and distinguishes natural completion from a still-live Trial truncated at `maxTurnsPerPlayer`.
- Returns winner/ranking, end type, setup/playout move counts, initial/final mappings, Agent timings, per-player turns, duration, serialization version, and move history.

Kotlin owns no Simulation queue, persistence, aggregate, lifecycle, retry, or process-supervision policy. Rust owns these responsibilities and calls the blocking worker RPC through Tokio's blocking pool.

## 9. Verified runtime behavior and current limits

The executor has been compiled against the supplied Ludii 1.3.14 JAR and directly exercised against Tic-Tac-Toe, Gavalata, Rock-Paper-Scissors, Minesweeper, and Broken Line. Observed behaviors included natural completion, fractional shared rankings, simultaneous decisions, four-player turns, single-player rank normalization, and max-turn truncation without winner/ranking.

Current limits are intentional and must remain visible in future UI/API work:

- Best-effort is the normal policy. Built-in Agents may use `ThreadLocalRandom`; Agent child seeds are passed but may be ignored. The current executor seeds the game Context, but `seedOfPlayout` is not consumed because production execution uses `Model.startNewStep`, not `Game.playout`.
- Arbitrary non-empty Agent `parameters` are rejected. Supported fields currently include time, iteration, search depth, and leniency.
- Initial and final player-to-Agent mappings are recorded, but not the complete mapping-change timeline. Agent-level attribution after a swap requires a later mapping history extension.
- A force-killed worker may not return a partial trace. Completed Trials before it remain durable.
- The coordinator initially allows one active Simulation worker globally. A paused Simulation retains its process/slot until it resumes, stops, or is cancelled.
- Only `.lud` text and effective option settings are sent. Relative companion assets are not transferred or included in the execution fingerprint.
- A Trial's move trace is serialized with a version field. Do not assume serialization format compatibility across Ludii versions.
- The current turn cap counts decision opportunities around `Model.startNewStep`; compound-move-specific turn semantics still need fixture coverage. Starting-player rotation is currently applied only to alternating-move games.

## 10. Remaining implementation phases

### Phase 2 acceptance gate

The Phase 2 implementation and focused acceptance tests are present, but they still need execution on the supported toolchains and the final application-level path remains to be verified:

- The Kotlin app-module test launches the packaged `SimulationWorkerMainKt` as a separate JVM, sends real Content-Length JSON-RPC `ping` and `simulation.executeTrial` requests, and checks a real Ludii Trial result.
- Rust coordinator tests cover sequential persistence, Pause/Resume, Stop, Cancel, application shutdown, worker startup/execution/transport failures, and restart recovery. Rust wire-contract tests verify camelCase fields, signed 64-bit seed round-tripping, status discriminators, and the blocking-pool bridge.
- Run the full Gradle format/lint/Detekt/test suite and build the installable distribution on Java 25 with the project's local Ludii JAR; run Rust formatting/tests/checks on the pinned Rust toolchain.
- Still run a complete Tauri command → dedicated JVM → JSON-RPC → Ludii → SQLite acceptance flow, including an externally killed worker and a real RPC timeout.
- Regenerate and verify the Simulation TypeScript bindings in the client source tree; do not hand-edit generated bindings.

### Phase 3 — Frontend

- Add a trusted `list_agents_for_variant` Tauri command so the creation form can populate game-compatible Agents and defaults before submission.
- Generate and consume Specta Simulation bindings; add Frontend API schemas, query/mutation hooks, and error handling.
- Add Simulations to Variant detail.
- Add a creation form with one Agent assignment per player and a once-generated editable decimal-string seed.
- Display trusted `bestEffort`/`guaranteed` classification and assessment details.
- Add Simulation detail, Trial history, summary metrics, polling, and Pause/Stop/Cancel controls.

### Phase 4 — advanced capabilities

- Add mapping-change timeline and Agent-attributed post-swap analytics if required.
- Expand Agent configuration and seed-aware adapters where Ludii exposes appropriate APIs.
- Add companion-asset import and include asset digests in execution identity.
- Add move-history replay, richer Ludii analysis metrics, third-party AI support, and optional parallel execution only after concurrency and memory-safety verification.

## 11. Required engineering rules

- Keep Rust authoritative. Keep Kotlin limited to one Trial's Ludii work.
- Do not hardcode Ludii Agent names; use the game-filtered registry and persist registry names.
- Do not classify a run as guaranteed unless the complete configured game/Agent random path is certified.
- Keep root seed, seed-derivation algorithm version, and runtime versions in the immutable snapshot.
- Use source/effective-configuration content identity, not database IDs, for duplicate protection.
- Do not reject best-effort duplicates. Reject a guaranteed creation with the same execution identity and root seed if that identity/seed appeared in any earlier Simulation, including best-effort.
- Do not treat a max-turn truncation as a natural winner/draw.
- Do not count truncated/cancelled/failed/skipped Trials in outcome statistics.
- Preserve completed Trial records on every terminal path.
- Stop is cooperative; Cancel kills only the dedicated Simulation worker.
- Keep one Trial active per Simulation until concurrency safety is demonstrated.
- Kotlin must not acquire a persistent job scheduler, application database, or lifecycle state machine.

## 12. Reference documentation

- [Phase 0 Ludii 1.3.14 capability report](../ludii-service/docs/phase-0-capability-probe.md)
- [Simulation implementation status](../docs/simulations-implementation-status.md)
- [Phase 2 → Phase 3 handoff](../docs/phase-2-to-phase-3-handoff.md)
- [Architecture](../docs/architecture.md)
- [Domain model](../docs/domain-model.md)
- [Roadmap](../docs/roadmap.md)
- [Development setup](../docs/development.md)
