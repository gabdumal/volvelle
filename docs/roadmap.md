# Implementation status and roadmap

This document distinguishes implemented source code from planned work. A typed contract or diagnostic probe is not equivalent to a running user-facing feature.

## Implemented product functionality

- Project CRUD, validation, persistence, and frontend pages.
- Prototype CRUD, `.lud` source import, immutable source retention, and Variant catalogue creation.
- Ludii `ping`, `game.inspect`, and `game.compile` through the shared Kotlin sidecar.
- Variant catalogue generation, diagnostics, provenance, activation, annotations, and management UI.
- Theme selection.

## Phase 0 — Ludii capability discovery: complete

Phase 0 was exercised against Ludii 1.3.14 across five representative game behaviors: alternating play, stochastic dice, randomized setup, simultaneous decisions, and player swapping. It also covered AI discovery, RNG sources, resource limits, Trial results, player mappings, move serialization, and cooperative interruption.

The authoritative findings are in the [Phase 0 capability report](../ludii-service/docs/phase-0-capability-probe.md). The most important constraints are:

- A seed does not control every built-in Agent path; best-effort reproducibility is the default policy.
- `Model.startNewStep` is the supported path for per-Agent limits; `Game.playout` does not forward iteration/depth limits.
- Player-to-Agent mapping can change during a Trial.
- `Model.interruptAIs()` is cooperative and cannot forcibly terminate a non-cooperating Agent.
- Ludii rankings are player-indexed and can contain fractional shared ranks.

## Phase 1 — Rust Simulation application foundation: implemented

The Rust side now includes:

- Typed Simulation and Trial domain models, immutable execution snapshots (including exact `.lud` source text), validation, and lifecycle/Trial state machines.
- Best-effort reproducibility classification. A Simulation is `guaranteed` only when the trusted runtime assessment certifies the game path and every selected Agent path.
- Versioned source/configuration fingerprints and deterministic child-seed derivation.
- Atomic duplicate protection: a new guaranteed Simulation is rejected when any prior Simulation (including best-effort) used the same execution identity and root seed. Best-effort repetitions remain allowed.
- SQLite persistence for Simulation/Trial records, preallocated Trials, lifecycle changes, results, and summary queries.
- Tauri commands and Specta registration for create/get/list, Trial listing, summary, and lifecycle controls.
- A Rust-owned async coordinator that schedules one Trial at a time, enforces one global active Simulation worker initially, applies Pause between Trials, finishes the active Trial on Stop, and force-kills only the dedicated worker on Cancel.
- Restart recovery for interrupted Simulations. Shutdown persists cancellation intent before terminating dedicated workers.

The Simulation feature is now exposed through the Tauri command layer. The React Simulation workflow is not yet implemented.

## Phase 2 — Kotlin one-Trial runner: started

Implemented in the Kotlin service:

- `simulation.executeTrial`, with one prepared Trial per request.
- A dedicated worker entry point (`SimulationWorkerMainKt`) that loads only ping and Trial execution services; the shared inspect/compile sidecar remains separate.
- Exact Ludii/Java runtime-version checks and temporary `.lud` source materialization.
- Game-filtered Agent resolution through Ludii's `AIRegistry`.
- Seeded Ludii Context initialization and deterministic child-seed fields in the RPC contract.
- `Model.startNewStep` execution for alternating and simultaneous games, with the per-Agent limits adapted at the Agent boundary.
- Per-player decision-turn limits, natural completion versus truncation, initial/final player-to-Agent mapping, Agent timing, Trial rankings, and versioned serialized move history.
- Integration fixtures for Tic-Tac-Toe, Gavalata, Minesweeper, Rock-Paper-Scissors, and Broken Line.

The executor is deliberately narrow: Kotlin executes one Trial and returns facts. Rust continues to own scheduling, persistence, aggregation, and lifecycle.

### Current Phase 2 limitations

- The current built-in Agents do not all expose seed controls. Their per-Agent child seeds are carried in the request but may be ignored; runs therefore remain best-effort unless a complete path is certified.
- `seedOfPlayout` is reserved for an executor path that actually uses Ludii's `Game.playout`; the production runner currently uses `Model.startNewStep`.
- Arbitrary Agent parameter maps are not yet supported. Non-empty maps are rejected; supported scalar limits and leniency are applied.
- Initial and final player-to-Agent mappings are persisted, but not a per-step mapping timeline. Detailed post-swap move attribution is therefore not yet supported.
- Companion resources referenced by relative paths are not transferred with `.lud` source text.
- The worker is currently serialized globally (one active Simulation at a time). A paused worker retains its process/slot until resumed or terminated.
- The current result DTO includes a complete move trace only when the worker returns a result. Force-killed Trials may have no partial result.

## Next work

### Finish Phase 2

1. Verify the Rust↔Kotlin JSON-RPC contract against the real LSP4J runtime, not only compile-time DTO alignment.
2. Run the full Gradle test/format/lint/detekt suite on Java 25 and test the dedicated worker process end-to-end from Tauri.
3. Add race/recovery tests for Pause, Stop, Cancel, app shutdown, worker startup failure, worker crash, and Trial finalization.
4. Decide whether paused workers should release the global worker slot and whether a force-cancelled Trial should persist a partial trace through an out-of-band checkpoint mechanism.
5. Add mapping-change history if Agent-level statistics or move attribution after swaps are required.
6. Improve Agent parameter discovery/configuration and explicitly seed supported custom Agent adapters.

### Phase 3 — Frontend

- Add a Simulations collection to Variant detail.
- Add a creation form with one Agent assignment per player and a once-generated, editable seed.
- Display the trusted best-effort/guaranteed classification and its explanation.
- Add Simulation progress, polling/query refresh, Pause/Stop/Cancel controls, Trial table, and aggregate results.
- Surface unsupported Agent parameters and missing companion assets clearly.

### Phase 4 — advanced capabilities

- Move-history replay and richer Ludii analysis metrics.
- Optional parallel execution after concurrency and memory-safety verification.
- Managed companion-asset import; include all companion asset digests in execution identity.
- Third-party AI support and more complete Agent configuration.

## Other existing engineering priorities

- Define a practical candidate ceiling and progress/cancellation for combinatorial Variant catalogue generation.
- Define a source-file size policy.
- Replace the Overview placeholder with useful product metrics after defining their query semantics.
