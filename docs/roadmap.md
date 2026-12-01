# Implementation status and roadmap

This roadmap distinguishes implemented source code from tested integration paths and from planned product work. A typed DTO or generated command is not by itself a complete user-facing feature.

## Existing product functionality

- Project CRUD, validation, persistence, and frontend pages.
- Prototype CRUD, `.lud` source import, immutable source retention, and variant catalogue creation.
- Ludii `ping`, `game.inspect`, and `game.compile` through the shared Kotlin sidecar.
- Variant catalogue generation, diagnostics, provenance, activation, annotations, and management UI.
- Light, Dark, and System theme selection.

## Phase 0 — Ludii capability discovery: complete

The Ludii 1.3.14 runtime was examined across five representative behaviors: alternating play, stochastic dice, randomized setup, simultaneous decisions, and player swapping. Discovery also covered agent registry behavior, random sources, execution limits, trial results, player-to-agent mappings, move serialization, and cooperative interruption.

The [Phase 0 capability report](../ludii-service/docs/phase-0-capability-probe.md) is authoritative. Key findings:

- Best-effort reproducibility is the default because a simulation seed does not control every built-in agent RNG path.
- `Model.startNewStep` is the production execution path for per-agent limits; `Game.playout` does not forward iteration/depth limits.
- Player-to-agent mapping can change during a trial.
- `Model.interruptAIs()` is cooperative and cannot forcibly stop an agent that ignores interruption.
- Ludii rankings are player-indexed and can contain fractional shared ranks.

## Phase 1 — Rust simulation application foundation: complete

Implemented in `client/src-tauri/`:

- Typed simulation/trial domain, validation, lifecycle/trial states, result validation, and immutable snapshots containing exact `.lud` source text and effective options.
- Versioned configuration identity and deterministic child-seed derivation.
- Best-effort policy and atomic guaranteed duplicate protection. A guaranteed creation is rejected if the same execution identity and seed were previously used by either a guaranteed or best-effort simulation; best-effort repetitions are allowed.
- Decimal-string seed DTOs at the TypeScript boundary, retaining signed `i64` internally.
- SQLite migration `0002_simulations.sql`, persistence, preallocated trial rows, lifecycle/result updates, constraints, and summary queries.
- Ten Tauri/Specta commands for create/read/list/summary and Start/Pause/Resume/Stop/Cancel.
- Trusted runtime agent/randomness assessment during creation.
- Rust-owned async coordinator, one active simulation worker slot, dedicated JVM process supervision, and restart recovery.

## Phase 2 — Kotlin one-trial executor and worker integration: implementation in place

Implemented:

- `simulation.executeTrial` and `ExecutorOfLudiiTrial`.
- Minimal `SimulationWorkerMainKt` process; inspection/compilation remains in the shared sidecar.
- Runtime-version checks, source materialization, game-filtered agent resolution, Context RNG seeding, supported per-agent limits, `Model.startNewStep`, simultaneous-game handling, turn caps, rankings, timing, mappings, and serialized move history.
- Rust integration for launching the worker, issuing one trial request at a time, persisting results, and applying Stop/Cancel semantics.

**Phase 2 acceptance coverage has been added but still needs execution on the supported toolchains:** the app-module test launches the packaged `SimulationWorkerMainKt` in a separate JVM, sends real Content-Length JSON-RPC `ping` and `simulation.executeTrial` requests, and asserts a real Ludii trial result. Rust tests cover the matching camelCase wire contract, blocking-pool bridge, sequential trial persistence, Pause/Resume, Stop, Cancel, worker startup/execution/transport failures, and restart recovery. A full Tauri command → real worker → SQLite persistence/restart run and an externally killed JVM/real timeout test remain.

See [simulation implementation status](simulations-implementation-status.md) for exact semantics and known constraints.

## Phase 3 — simulation frontend: next

No simulation React feature exists yet. Start with the [Phase 2 → Phase 3 handoff](phase-2-to-phase-3-handoff.md).

Recommended sequence:

1. Add a trusted `list_agents_for_variant` Tauri/Specta command. The creation form needs compatible agents and their defaults/seedability before it can be submitted; current discovery is only called internally by `create_simulation`.
2. Regenerate and inspect `client/src/shared/api/generated/simulations/` bindings.
3. Add simulation API schemas/wrappers, query and mutation hooks, and error mappings.
4. Add a simulations section and creation action to variant detail.
5. Build the creation form with one agent assignment per player, supported agent limits, trial count, max-turn limit, optional starting-player rotation, and a once-generated editable decimal-string seed.
6. Display trusted reproducibility classification and explanation.
7. Build simulation detail, trial history, aggregate statistics, and lifecycle controls.
8. Poll persisted simulation/summary state while execution is active; progress is currently exposed at trial boundaries, not through a push event stream.
9. Add API, form, route, lifecycle, and full workflow tests.

## Phase 2 → Phase 3 integration gate

- Run Rust and Kotlin quality/test tasks on the supported local toolchains.
- Build/stage the Java 25 Ludii distribution with the local `Ludii-1.3.14.jar`.
- Run the packaged-worker process test and execute a real trial over JSON-RPC.
- Execute a real trial through Tauri and the dedicated worker; verify result persistence and retrieval after restart.
- Test worker startup failure, unexpected exit, RPC timeout, Cancel, Pause/Resume, Stop, and application shutdown/recovery.
- Verify generated simulation TypeScript bindings, especially that seed is `string`, not JavaScript `number`/`bigint`.

## Phase 4 — advanced capabilities: deferred

- Full player-to-agent mapping timeline and agent-attributed statistics.
- Partial trial checkpoints if move history must survive forceful Cancel.
- Agent-specific parameter discovery and seed-aware adapters.
- Companion asset import and asset digests in execution identity.
- Optional parallel worker execution after concurrency/memory safety testing.
- Move-history replay and additional Ludii analysis metrics.

## Other engineering priorities

- Define a practical candidate ceiling and progress/cancellation for combinatorial variant catalogue generation.
- Define a source-file size policy.
- Replace the Overview placeholder with product metrics after their semantics are defined.
