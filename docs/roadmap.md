# Implementation status and roadmap

This document distinguishes implemented source code from planned work. A typed contract or diagnostic probe is not equivalent to a running user-facing feature.

## Implemented product functionality

- Project CRUD, validation, persistence, and frontend pages.
- Prototype CRUD, `.lud` source import, immutable source retention, and Variant catalogue creation.
- Ludii `ping`, `game.inspect`, and `game.compile` through the Kotlin sidecar.
- Variant catalogue generation, diagnostics, provenance, activation, annotations, and management UI.
- Theme selection.

## Completed discovery: Phase 0

Phase 0 is complete and tested against Ludii 1.3.14. See [the capability report](../ludii-service/docs/phase-0-capability-probe.md). It covers five distinct game behaviors (alternating, stochastic, randomized setup, simultaneous, and swap rules), Agent discovery, seed/RNG surfaces, execution limits, Trial results, mapping changes, move serialization, and cooperative interruption.

The key constraints are:

- Built-in random/search paths can use `ThreadLocalRandom`; the existence of a Simulation seed does not guarantee reproducibility.
- `Model.startNewStep` forwards per-agent limits; `Game.playout` forwards a shared time limit and `-1` for iteration/depth.
- Player-to-Agent mapping can change during a Trial.
- `Model.interruptAIs()` is cooperative; it cannot forcibly stop an Agent that ignores interruption.
- Trial rankings are player-indexed and may contain fractional shared ranks.

## Phase 1 started: Rust domain and persistence

A first implementation slice is present under `client/src-tauri/src/features/simulations/`:

- Typed Simulation and Trial IDs.
- Immutable Simulation configuration snapshot and Agent assignments.
- Trusted best-effort/guaranteed reproducibility classification.
- Versioned source-content and execution-configuration fingerprints.
- Stable per-Trial child seed derivation for game, fallback playout, and each Agent slot.
- Duplicate policy: guaranteed creation checks prior rows for the same execution identity and root seed; a partial unique index protects concurrent guaranteed duplicates. Best-effort repetitions are allowed.
- Simulation and Trial lifecycle state machines, result validation, per-player decision-turn counts, mappings, timing, and versioned move serialization fields.
- SQLite persistence for Simulation creation and preallocated Trials, retrieval/listing, lifecycle transitions, sequential Trial start, and result finalization.
- Database constraints for immutable configuration/Trial identity and at most one running Trial per Simulation.
- Typed Rust request/response contract for a single Kotlin Trial execution, plus an async Tokio `spawn_blocking` bridge around the blocking sidecar call.

The current slice is internal Rust API/domain code. It does not yet expose Tauri commands, invoke the real Kotlin production runner, schedule jobs, manage worker processes, or render a Simulation UI. The Rust toolchain was not available in the implementation container, so the new Rust tests were not run there. SQLite migrations and key constraints were exercised with Python's SQLite engine.

## Remaining work

### Finish Phase 1 — application boundary and worker orchestration

1. Add Specta DTOs and Tauri commands for Simulation creation, retrieval, listing, controls, Trial listing, and aggregates.
2. Connect the live Kotlin game-filtered Agent catalogue and its randomness capability assessments to Rust validation.
3. Implement aggregate queries from persisted Trials; exclude truncated/cancelled/failed/skipped Trials from outcome statistics.
4. Implement a Rust-owned async coordinator and recover queued/running records safely after application restart.
5. Create a dedicated JVM worker per active Simulation (initial global concurrency: one). Keep the existing shared Kotlin sidecar for inspect/compile/diagnostics.
6. Implement Pause at Trial boundaries, cooperative Stop, and forceful Cancel by terminating only the dedicated worker process. Persist all completed Trials and terminal Trial states.
7. Test idempotency, concurrency races, lifecycle transitions, failure recovery, and database migration on the actual Rust toolchain.

### Phase 2 — Kotlin one-Trial execution adapter

- Implement `simulation.executeTrial`, one fully prepared Trial per request.
- Resolve Agents through Ludii's registry; no Simulation queue or persistence in Kotlin.
- Seed all supported RNG sources from Rust-derived child seeds.
- Use the verified execution path for per-Agent time/iteration/depth limits.
- Implement maximum decision-turn counting and truncation; return Trial status/results/mapping/timing/history.

### Phase 3 — Frontend

- Variant detail Simulations collection and creation workflow.
- Automatically generated, editable seed.
- Dynamic per-player Agent settings, limits, and reproducibility disclosure.
- Simulation detail page, progress, controls, Trials table, and outcome statistics.

### Phase 4 — advanced capabilities

- Move-history replay, richer analytics, and optional parallel execution after safety testing.
- Managed companion-asset import; include asset digests in source identity.
- Third-party AI support and expanded Agent settings.

## Other existing engineering priorities

- Define a practical candidate ceiling and progress/cancellation for combinatorial Variant catalogue generation.
- Define and implement a managed companion-asset import contract before claiming support for `.lud` descriptions that use relative resources.
- Define a source-file size policy.
- Replace the Overview placeholder with useful product metrics after defining their query semantics.
