# Roadmap

This page separates implemented code from verified acceptance and future product work.

## Current product

Projects, prototypes, `.lud` source import, Ludii inspection/compilation, variant catalogue generation, diagnostics, provenance, activation, annotations, and theme selection are implemented. The Overview remains a placeholder. The simulation backend and Kotlin worker exist; the simulation frontend does not.

## Phase 0 — Ludii capability discovery

Complete. The tested runtime behavior, RNG limits, agent registry, player mapping, rankings, execution limits, and cancellation findings are in the [Phase 0 report](../ludii-service/docs/phase-0-capability-probe.md).

## Phase 1 — Rust simulation foundation

Implemented: typed simulation/trial domain, immutable configuration snapshots, versioned fingerprints, deterministic child-seed derivation, best-effort/guaranteed policy, SQLite persistence, ten Tauri commands, agent discovery during creation, coordinator, worker supervision, aggregation, and restart recovery.

## Phase 2 — Kotlin one-trial worker

Implemented in source: `simulation.executeTrial`, `ExecutorOfLudiiTrial`, a dedicated worker process, Rust JSON-RPC integration, real-process Kotlin tests, and Rust coordinator/wire tests. The Rust/Kotlin contract uses one noun-first field set; runtime DTOs reject unknown fields and no legacy aliases are supported. During active development, changing a persisted contract requires resetting the local database.

**Acceptance still required:** run Rust and Gradle quality/test suites with supported toolchains; run the packaged worker against the local Ludii JAR; execute a real Trial through Tauri and verify SQLite retrieval after restart; test an externally killed worker and a real RPC timeout; regenerate and inspect Specta bindings.

## Phase 3 — Simulation frontend

Recommended order:

1. Add a Tauri read command for trusted game-filtered agent discovery and defaults.
2. Regenerate Specta bindings; add frontend schemas, API wrappers, query/mutation hooks, and error mappings.
3. Add simulation creation to variant detail, with one assignment per player, trial count, seed, supported limits, and reproducibility details.
4. Add simulation detail, trial history, aggregate statistics, polling, and Pause/Stop/Cancel controls.
5. Test creation, lifecycle, progress, errors, and restart-visible history end to end.

## Phase 4 — Deferred capabilities

Mapping-change history and agent-attributed analytics; wider agent parameter and seed-aware adapter support; companion-asset import and asset digests; move-history replay and richer metrics; parallel workers after concurrency and memory-safety verification.

## Other engineering work

Define a practical variant-candidate ceiling and catalogue progress/cancellation, document a source-file size policy, and replace the Overview placeholder after its metrics have defined semantics.
