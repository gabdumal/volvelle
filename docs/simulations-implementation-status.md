# Simulation implementation status — Phase 1 complete, Phase 2 acceptance work added, Phase 3 not started

This is the current engineering handoff for the simulation feature. Product decisions are defined in the [simulation feature brief](../.agents/SIMULATION_FEATURE_BRIEF.md); measured Ludii behavior is defined in the [Phase 0 capability report](../ludii-service/docs/phase-0-capability-probe.md). The recommended transition from backend execution to the frontend is in the [Phase 2 → Phase 3 handoff](phase-2-to-phase-3-handoff.md).

## 1. Milestone summary

| Milestone | Status | Evidence / boundary |
|---|---|---|
| Phase 0 — Ludii capability discovery | Complete | Five representative game behaviors and relevant Ludii 1.3.14 APIs were probed. |
| Phase 1 — Rust domain and application foundation | Complete | Domain, validation, migration, persistence, Tauri commands, coordinator, seed policy, and worker supervision are implemented. |
| Phase 2 — One-trial execution and worker integration | Implementation and focused acceptance tests added; full Tauri/SQLite acceptance remains | Kotlin executor, dedicated worker entry point, Rust JSON-RPC bridge, and coordinator are present. A packaged-worker process test exercises real Content-Length JSON-RPC and one real Ludii trial. Rust coordinator tests cover sequential persistence, Pause/Resume, Stop, Cancel, startup/execution/transport failure, and restart recovery. A full Tauri command → real JVM → SQLite persistence/restart acceptance test remains. |
| Phase 3 — simulation frontend | Not started | No simulation React API, forms, pages, routes, or components exist in `client/src/`. |
| Phase 4 — Advanced capabilities | Not started | Replay, richer analytics, asset bundles, parallel execution, and advanced agent configuration are deferred. |

The original source-tree handoff records a previously passing test run. That historical baseline predates the additional process-boundary and coordinator tests in this update; the new tests still need to run on the supported toolchains.

## 2. Ownership and architecture

- **Rust/Tauri** owns simulation and trial state, immutable configuration identity, reproducibility policy, seed derivation, SQLite persistence, scheduling, lifecycle, worker-process supervision, restart recovery, and aggregate queries.
- **Kotlin** loads one Ludii game configuration, resolves the selected registered agents, executes exactly one trial, and returns a structured result. It has no simulation queue, database, lifecycle policy, or aggregate logic.
- **React/TypeScript** will consume the Tauri commands. The simulation UI has not been implemented.
- **SQLite** durably stores simulation configuration snapshots, trials, lifecycle state, and results.

The shared Kotlin sidecar remains responsible for inspection, compilation, and runtime agent discovery. Every active simulation uses an isolated `SimulationWorkerMainKt` JVM process. Cancelling a simulation must not terminate the shared sidecar.

## 3. Phase 1 — Rust domain and application foundation

Implemented under `client/src-tauri/src/features/simulations/`, `client/src-tauri/src/integrations/`, and migration `0002_simulations.sql`:

- Typed simulation and trial domain models, validation, lifecycle transitions, result validation, and immutable execution snapshots.
- Exact `.lud` source text and effective variant settings are retained in the simulation snapshot so later prototype changes cannot alter an existing run.
- Versioned source/configuration fingerprints. Display name, notes, and database variant ID do not define execution identity. The root seed is compared separately.
- Best-effort reproducibility as the normal policy. `guaranteed` is assigned only when the trusted runtime assessment certifies the game random path and every selected agent path.
- Atomic duplicate protection: a new guaranteed simulation is rejected if the same execution identity and seed were previously used by any simulation, including an earlier best-effort run. Best-effort repetitions are allowed.
- Signed 64-bit seeds remain `i64` in Rust/domain/persistence and are exposed to TypeScript as decimal strings to avoid JavaScript precision loss.
- Versioned deterministic child-seed derivation by root seed, trial number, purpose, and agent slot. UUIDs are not inputs to seed derivation.
- SQLite persistence for simulations and preallocated trials, immutable-identity triggers, one-running-trial enforcement, lifecycle/result persistence, terminal pending-trial skipping, and aggregate queries.
- Ten registered Tauri/Specta commands: `create_simulation`, `get_simulation`, `list_simulations_of_variant`, `list_trials_of_simulation`, `get_simulation_summary`, `start_simulation`, `pause_simulation`, `resume_simulation`, `stop_simulation`, and `cancel_simulation`.
- Trusted game-filtered agent discovery and randomness assessments are queried from the shared Ludii sidecar during simulation creation. The frontend cannot provide its own reproducibility assessment.
- `CoordinatorOfSimulations` schedules trials sequentially, persists state transitions, pauses between trials, finishes the active trial on Stop, and kills only the dedicated worker on Cancel.
- Application startup recovers simulations that were active when the process previously exited. Shutdown persists cancellation intent before terminating child workers.

### State semantics

simulation states: `queued`, `running`, `pausing`, `paused`, `stopping`, `cancelling`, `completed`, `stopped`, `cancelled`, `failed`.

Trial states: `pending`, `running`, `completed`, `truncated`, `cancelled`, `failed`, `skipped`.

- `completed` means Ludii naturally ended the trial; its native ranking is preserved, including fractional shared ranks.
- `truncated` means the game remained live when a per-player decision-turn cap was reached. It has no winner or ranking and is excluded from outcome statistics.
- Stop waits for the current trial response, persists that result, and skips the remaining trials.
- Cancel terminates the dedicated JVM worker. Previously completed trials remain durable; the active trial may be marked cancelled without a result/trace; pending trials are skipped.
- Pause takes effect between trials, not during an active Ludii decision/search.

## 4. Phase 2 — Kotlin one-trial executor and worker

Implemented in `ludii-service/modules/`:

### Production worker contract

- Transport method: `simulation.executeTrial`.
- Dedicated entry point: `SimulationWorkerMainKt`.
- The dedicated worker exposes only `ping` and `simulation.executeTrial`; the shared `MainKt` sidecar remains separate.
- Rust starts and supervises the process, calls the blocking RPC client from Tokio's blocking pool, and persists the response. The simulation worker request has a longer timeout than inspection/compilation.

### `ExecutorOfLudiiTrial`

The executor:

1. Checks expected Ludii and Java versions.
2. Materializes the exact `.lud` text in a temporary directory and loads effective options.
3. Resolves the registered agent names with Ludii's game-filtered `AIRegistry`.
4. Seeds the Ludii Context RNG with the trial's game child seed.
5. Applies supported per-agent thinking-time, iteration, depth, and leniency settings through an agent adapter.
6. Executes with `Model.startNewStep`, supporting alternating and simultaneous decisions.
7. Counts decision opportunities per player and distinguishes natural completion from Volvelle max-turn truncation.
8. Returns winner, native ranking, end type, setup/playout move counts, initial/final player-to-agent mappings, per-agent decision timings, per-player turn counts, duration, versioned move serialization, and move history.

### Runtime coverage in the repository

The Kotlin executor integration tests cover:

- Alternating deterministic Tic-Tac-Toe execution.
- Simultaneous Rock-Paper-Scissors execution.
- Max-turn truncation in Gavalata without winner/ranking.
- Single-player Minesweeper ranking normalization.
- A forced Broken Line swap that proves the production path preserves agent identity while player-to-agent mapping changes.
- Invalid turn limit rejection.
- Non-finite agent thinking-time rejection.
- Runtime-version mismatch rejection.

Phase 0 fixtures and diagnostics remain useful for broader Ludii discovery; they are not the production simulation contract.

## 5. Current test and generated-binding status

- **Historical test baseline:** the original handoff reports a passing test run before this update. The earlier Specta `i64` export failure was fixed by exposing seed fields as decimal strings while retaining `i64` internally. The shared test helper warning was fixed by moving the helper into the integration test that uses it. The additional tests in this update have not yet been executed.
- The Rust binding-export test writes feature output into a temporary directory and asserts that all simulation command, rule, name, and error files are generated, including all ten command names.
- The uploaded source tree currently contains generated `projects/`, `prototypes/`, and `variants/` bindings, but not `client/src/shared/api/generated/simulations/`. Generate them before writing frontend imports. The normal Tauri dev/build workflow exports bindings automatically; a manual export is documented in `docs/development.md`.
- The Kotlin executor suite contains eight focused Ludii integration cases. An app-module process test builds the installable distribution, launches `SimulationWorkerMainKt` in a separate JVM, verifies `ping`, sends `simulation.executeTrial` over the real Content-Length JSON-RPC boundary, and checks the returned trial result. Rust contract tests additionally verify camelCase request/response serialization and the blocking-pool bridge.
- Rust coordinator tests use an injectable worker to verify sequential persistence, Pause/Resume between trials, Stop, forceful Cancel, worker startup failure, executor failure, transport failure, and startup recovery of both interrupted execution and an in-progress cancellation. They exercise the coordinator and SQLite, but not the Tauri command dispatcher or a real JVM process.
- The packaged-worker test plus coordinator tests cover the Kotlin process boundary and Rust orchestration independently. A single full Tauri command → real JVM worker → SQLite persistence/restart test, plus externally killing the JVM and validating a real RPC timeout, remain runtime acceptance tasks.

## 6. Known limitations to preserve in Phase 3

1. **Best-effort randomness:** the Context RNG is seeded. The agent child seeds are carried in the request but current built-in agent adapters do not apply them; some built-in agents use independent `ThreadLocalRandom`. `seedOfPlayout` is currently unused because production execution uses `Model.startNewStep`, not `Game.playout`.
2. **Agent configuration:** arbitrary non-empty agent `parameters` are rejected. Only the currently supported scalar settings—thinking time, iterations, search depth, and leniency—should be exposed in the first UI.
3. **Mapping history:** only initial and final player-to-agent mappings are retained. Summary statistics are player-indexed; per-agent attribution after an in-trial swap needs a mapping-change timeline.
4. **Forceful Cancel:** the interrupted trial may have no partial move trace. Completed earlier trials remain preserved.
5. **Global worker slot:** only one simulation runs at a time. A paused simulation retains its worker process and the global slot until resumed, stopped, or cancelled.
6. **Companion resources:** only `.lud` text and effective options are transferred. Relative images and other companion assets are not transferred or included in execution identity. Do not claim exact replay/duplicate identity for external resources that Volvelle does not capture.
7. **Progress granularity:** progress is durable at trial boundaries and queried through `get_simulation_summary`; there is no per-move event stream.
8. **Compound-move turn counting:** the current turn cap counts active-player decision opportunities around `Model.startNewStep`; compound-move-specific semantics still need fixture coverage before claiming uniform turn-count behavior for every Ludii game.
9. **Starting-player rotation:** the current executor applies rotation only to alternating-move games. The UI should display/enable the option only when the game capabilities permit it.
10. **DTO JSON fields:** `configurationJson` and `resultJson` are JSON strings. The frontend must parse and validate their contents rather than assuming nested TypeScript objects.

## 7. Phase 2 exit gate

Before declaring the backend integration fully accepted, complete these checks:

1. Build the Java 25 Gradle distribution with the locally supplied `Ludii-1.3.14.jar` and run `ktlintFormat`, `ktlintCheck`, `detekt`, and `test`.
2. Launch Volvelle and execute at least one real trial through the Tauri command → dedicated worker JVM → JSON-RPC → Ludii → Rust persistence path.
3. Confirm the returned trial row, simulation summary, rankings, moves, timings, and status can be read after closing and reopening the application.
4. Test worker startup failure, unexpected worker exit, RPC timeout, and forceful Cancel.
5. Exercise Pause/Resume between trials, Stop during an active trial, Cancel during an active trial, and application shutdown/restart.
6. Regenerate simulation TypeScript bindings and verify the seed fields remain `string` in the generated API.

This is an integration acceptance gate, not a request to redesign the Rust/Kotlin ownership split.

## 8. Phase 3 — frontend implementation plan

The next phase is the React/TypeScript simulation experience. Recommended order:

1. **Complete the read API needed by the form:** add a Tauri/Specta command such as `list_agents_for_variant` that returns the game-filtered registered agent catalogue, defaults/limits, compatibility errors, player/game capabilities, Ludii/Java versions, and trusted game/agent seedability assessments. Current `create_simulation` performs agent discovery internally, but there is no read command for the form to populate its selections beforehand.
2. **Regenerate Specta bindings:** run the standard export workflow and verify `client/src/shared/api/generated/simulations/{commands,names,rules,errors}.ts` exists. Do not hand-edit generated files.
3. **Build the simulation frontend API:** add Zod schemas, API wrappers, error mapping, TanStack Query queries, and mutations for agent discovery, create/get/list, trials, summary, and lifecycle controls. Validate/parse `configurationJson` and `resultJson` explicitly.
4. **Add the variant detail collection:** show simulation name, status, reproducibility, seed, completed/total trials, and timestamps; provide a Create action and navigation to each simulation.
5. **Build the creation form:** create the seed once when the form initializes, store it as an editable decimal string, validate the signed 64-bit range, and do not regenerate it on re-render or unrelated edits. Create one agent assignment per player. Expose only currently supported agent settings; add trial count, max turns per player, and optional starting-player rotation.
6. **Show trusted reproducibility:** display `bestEffort` or `guaranteed` and the explanation returned by the trusted runtime assessment. The backend remains authoritative and recomputes it during creation.
7. **Build simulation details:** show lifecycle, seed/configuration, aggregate summary, trial table, and individual trial result/move history. Add Pause/Resume/Stop/Cancel controls appropriate to the current state.
8. **Refresh progress:** use TanStack Query polling of `get_simulation` and `get_simulation_summary` while a simulation is active. Commands return promptly; a command response is not proof that a background trial has already started or finished.
9. **Test UX edge cases:** duplicate guaranteed seed error, best-effort duplicate acceptance, pending/queued states while the single worker slot is occupied, truncation, shared ranks, player swaps, Stop/Cancel, worker failure, and reopening a persisted simulation.

## 9. Phase 4 — deferred capabilities

- Complete player-to-agent mapping timeline and agent-attributed analytics.
- Partial trial checkpointing if resumable move traces after forceful Cancel are needed.
- More agent-specific parameters and seed-aware adapters.
- Managed `.lud` companion-asset import and asset digests in execution identity.
- Optional parallel worker execution after resource/concurrency tests.
- Move-history replay and richer Ludii analysis metrics.

See the [Phase 2 → Phase 3 handoff](phase-2-to-phase-3-handoff.md) for the actionable frontend backlog.
