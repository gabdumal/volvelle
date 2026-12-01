# Simulation implementation status — Phase 1 complete, Phase 2 in progress

This is the current engineering handoff for Simulation execution. The product decisions remain in [the Simulation feature brief](../.agents/SIMULATION_FEATURE_BRIEF.md); measured Ludii behavior remains in the [Phase 0 report](../ludii-service/docs/phase-0-capability-probe.md).

## 1. Ownership

- **Rust/Tauri** owns Simulation and Trial state, configuration identity, reproducibility policy, seed derivation, SQLite persistence, scheduling, process supervision, lifecycle, recovery, and aggregates.
- **Kotlin** owns loading one Ludii game configuration, resolving the selected registered Agents, executing exactly one Trial, and returning its result.
- **React** will consume Tauri commands. No Simulation UI exists yet.

## 2. Phase 1 delivered

Implemented under `client/src-tauri/src/features/simulations/` and `integrations/`:

- Immutable Simulation snapshots include the exact `.lud` source text, source/effective-configuration fingerprints, Variant metadata, runtime versions, Agent assignments and settings, root seed, Trial count, turn cap, and starting-player rotation.
- Trusted runtime assessments determine `guaranteed` versus `bestEffort`. Best-effort is allowed; it is not a promise of replay.
- Versioned SHA-256 execution identity excludes name/notes, database Variant ID, runtime randomness assessment, and root seed. The root seed is compared separately.
- A new guaranteed run is rejected if the same execution identity and seed were previously used by either a guaranteed or best-effort run. Best-effort creations can repeat that identity and seed. Application validation and SQLite constraints enforce the policy.
- Per-Trial Game, Playout, and Agent-slot child seeds are derived deterministically from root seed, Trial number, purpose, and slot; UUIDs are excluded.
- Simulation and Trial state machines, result validation, per-player turns, ranking preservation, mapping/timing fields, and versioned move serialization.
- Migration `0002_simulations.sql`, transactional persistence, preallocated Trial rows, one-running-Trial constraint, immutable identity triggers, terminal pending-Trial skipping, and summary queries.
- Tauri/Specta commands: `create_simulation`, `get_simulation`, `list_simulations_of_variant`, `list_trials_of_simulation`, `get_simulation_summary`, `start_simulation`, `pause_simulation`, `resume_simulation`, `stop_simulation`, and `cancel_simulation`.
- Live game-filtered Agent discovery is obtained from the shared Ludii sidecar when a Simulation is created. The Frontend cannot supply seedability assessments.
- `CoordinatorOfSimulations` schedules Trials sequentially, owns state transitions, pauses between Trials, stops after the active Trial completes, and kills only a dedicated Simulation process for forceful Cancel.
- One global worker slot is currently enforced until Ludii concurrency and memory behavior are verified.
- Interrupted active Simulations are recovered on application startup. App shutdown first persists cancellation intent, then terminates active dedicated workers.

## 3. Phase 2 delivered so far

### Kotlin production executor

`ExecutorOfLudiiTrial` receives one immutable request and returns one structured response. It:

1. Verifies expected Ludii and Java versions.
2. Materializes the exact `.lud` source in a temporary directory and loads its effective options.
3. Resolves each registered Agent using `AIRegistry`.
4. Initializes the Ludii Context RNG using the Trial's Game seed.
5. Applies leniency and per-Agent time/iteration/depth settings through an Agent adapter.
6. Executes with `Model.startNewStep`, preserving simultaneous steps and Ludii player-to-Agent remapping.
7. Counts decision opportunities per player and returns `truncated` only when a still-live Trial reaches the Volvelle cap.
8. Returns winner, native ranking, end type, setup/playout move counts, initial/final mappings, per-Agent timing, per-player turns, duration, serialization version, and move trace.

### Dedicated worker process

- Shared sidecar: `MainKt`, limited to ping, inspect/compile, and temporary Phase 0 diagnostics.
- Simulation worker: `SimulationWorkerMainKt`, composed only of ping and `simulation.executeTrial`.
- Rust launches a dedicated worker for each active Simulation. A forceful Cancel kills that process without taking down the shared sidecar.
- Kotlin's worker service has no Simulation queue, database, aggregate logic, or lifecycle state machine.

### Runtime smoke verification

The executor was compiled with `kotlinc` against the supplied Ludii 1.3.14 JAR and exercised directly on five real fixtures:

| Fixture | Observed result |
|---|---|
| Tic-Tac-Toe | Natural completion; winner/ranking and per-player turns returned |
| Gavalata | Correctly truncated at one decision per player; no winner/ranking |
| Rock-Paper-Scissors | Simultaneous completion; fractional shared ranks preserved |
| Minesweeper | Single-player completion; Ludii's uninitialized zero rank normalized to rank 1 |
| Broken Line | Correct per-player cap and incomplete Trial result |

A separate injected-Agent regression test forces the Broken Line swap move through the production `Model.startNewStep` executor and verifies that the mapping changes from `player 1 → agent 1, player 2 → agent 2` to `player 1 → agent 2, player 2 → agent 1`. The test uses an injected Agent factory rather than relying on a random built-in Agent to select the swap.

All five direct smoke executions returned a non-failed outcome. All six executor-focused test bodies (including the forced-swap and runtime-version checks) were executed successfully against the actual Ludii JAR. All 46 Kotlin production source files also compile with `kotlinc` against that JAR. Temporary lightweight LSP4J and Kotest API stubs were used because the Gradle distribution and its dependencies could not be obtained here; this does not replace the real Gradle suite or a cross-process JSON-RPC test.

## 4. State semantics implemented

Simulation states: `queued`, `running`, `pausing`, `paused`, `stopping`, `cancelling`, `completed`, `stopped`, `cancelled`, `failed`.

Trial states: `pending`, `running`, `completed`, `truncated`, `cancelled`, `failed`, `skipped`.

- Completed means Ludii's `Trial.over()` is true. Preserve its ranking as returned by Ludii.
- Truncated means the game was still live when the next decision would exceed `maxTurnsPerPlayer`; no winner/ranking is stored.
- Stop lets the active Trial finish, persists its result, and skips pending Trials.
- Cancel terminates the isolated worker, preserves completed Trials, marks the active Trial cancelled if it was still running, and skips pending Trials.
- Pause takes effect between Trials. A paused Simulation can resume in the same process or with a fresh worker after application restart.
- A worker lost unexpectedly results in an explicit failure/recovery transition rather than leaving a Trial permanently running.

## 5. Known limitations and decisions still open

1. **Best-effort seed support:** `Context.rng()` is seeded; child seeds for Agents and fallback playout are carried but the current Model-based executor does not use the fallback playout seed. Built-in Agents that use `ThreadLocalRandom` remain non-reproducible. This is expected under the selected best-effort policy.
2. **Agent parameters:** non-empty arbitrary `parameters` objects are rejected. Time, iterations, depth, and leniency are supported in the current adapter.
3. **Mapping timeline:** initial and final mappings are recorded, but not every mid-Trial swap. Aggregate outcome statistics therefore remain player-indexed; Agent-level attribution after a swap requires a future mapping-change timeline.
4. **Partial Cancel result:** a force-killed worker may not return a partial trace. Completed earlier Trials are durable; the interrupted Trial can be cancelled with no result.
5. **Global worker slot:** one active Simulation is allowed. A paused Simulation currently retains its worker process and slot until resumed, stopped, or cancelled; this can block another Simulation from running.
6. **Companion resources:** only `.lud` text and Variant option settings are sent. Relative images and other referenced assets are not bundled or hashed.
7. **Rust verification:** the implementation environment used for this handoff did not have `cargo`/`rustc`; Rust compilation, rustfmt, and tests must be run on the project toolchain after this change. Prior Phase 1 tests had passed in the user's environment, but this iteration adds coordinator/command changes that require a fresh run.
8. **Gradle verification:** Gradle tests and static-analysis tasks were not run here. The one-Trial executor and all Kotlin main sources were compiled with `kotlinc`; the executor was smoke-tested against the actual Ludii 1.3.14 JAR. A real LSP4J cross-process test remains required.

## 6. Next work

1. Run `cargo fmt --check`, `cargo check`, and `cargo test`; fix compiler/lint issues surfaced by the actual target toolchain.
2. Run `./gradlew ktlintFormat ktlintCheck detekt test` and `./gradlew :app:installDist` on Java 25 with the locally managed Ludii JAR.
3. Test the actual Tauri → worker JVM → Ludii → Rust persistence path, including long Trial timeout and child-process termination.
4. Add deterministic process-level tests for Stop/Cancel/Pause races, app exit/restart, worker startup failure, and worker crash.
5. Regenerate Specta TypeScript bindings through the normal Tauri build and verify the exported Simulation command DTOs.
6. Begin the React Simulation creation and monitoring workflow only after the Rust command contract is verified.
