# Volvelle

Volvelle is a local-first desktop workspace for tabletop-game design and experimentation. A project contains prototypes; a prototype preserves an immutable Ludii game description and its inspected Options, Items, and Origin definitions; a variant is a compiled, complete Option–Item selection; and a Simulation runs repeated Trials for one variant against selected agents.

The desktop application uses React, TypeScript, TanStack Router/Query/Form, Tauri 2, Rust, SQLite, Kotlin/JVM, and Ludii 1.3.14. Rust owns Volvelle's domain state, persistence, Simulation FIFO/lifecycle, Trial dispatch, and runtime supervision. Kotlin adapts Ludii and executes Trials. The Kotlin application is one `:runtime` composition root with a shared loader, one JSON-RPC service surface, and a fair runtime admission gate. Rust routes inspection, compilation, agent discovery, and Trial execution through one lazy supervisor, one child JVM generation at a time, and one global Trial-slot allocator. Persisted Attempts use `runtime_instance_id`; current campaign traces and reports use `runtimeInstanceId`, `slotIndex`, and exactly one runtime process per point.

## Application overview

The root route (`/`) is a lightweight Overview page. The global Simulation queue is at `/simulations/`; its Usage section shows system CPU and memory measurements and current Trial-slot utilization. Exactly one Simulation runs at a time. Its Trials use bounded logical slots in the single-JVM target; unverified workloads run exclusively in that same JVM rather than spawning a fallback process.

The workspace includes project, prototype, and variant workflows; Simulation creation with player-to-agent assignments; Simulation details, results, and Trial history; lifecycle actions; and editable Simulation names and notes. Simulation execution configuration is immutable after creation. Every Trial receives its own fresh signed 64-bit game seed from the operating system's cryptographically secure random source; seeds are persisted, unique within their Simulation, and not exposed in the UI. This seeds Ludii's root Context RNG only; it does not promise deterministic agent decisions or replay.

## Documentation

- [Architecture](docs/architecture.md) — domain model, application ownership, persistence and frontend boundaries, approved single-JVM runtime design, Ludii constraints, seeds, and the current consolidation boundary.
- [Development](docs/development.md) — prerequisites, setup, application/build commands, generated bindings, database policy, checks, Kotlin conventions, and packaged acceptance.
- [Testing and performance](docs/testing-and-performance.md) — test layers, workload certification, Connect Four/UCT fixture requirements, per-Trial seed rules, campaign schema v1, timing/resource metrics, cgroup policy, profiling, and final acceptance order.
- [Single-JVM consolidation plan](docs/single-jvm-architecture-consolidation-plan.md) — approved runtime decision, ordered refactoring phases, and acceptance gates.

## Repository layout

```text
client/src/          React/TypeScript application, routes, features, and shared UI/infrastructure
client/src-tauri/    Tauri shell, Rust domain/application code, SQLite schema, and Rust tests
ludii-service/       Kotlin/JVM transport, Ludii adapters, and the unified runtime application
scripts/             Developer scripts, Phase 6 validation runner, campaign configuration, and synthetic tests
docs/                Architecture, development, and testing/performance references
AGENTS.md             Repository-specific coding-agent workflow and validation rules
```

The Ludii runtime JAR is a local dependency and is not included in the source archive. Restore `Ludii-1.3.14.jar` at `ludii-service/modules/service/libs/Ludii-1.3.14.jar` before building or testing the Kotlin service; see [Development prerequisites](docs/development.md#prerequisites). The matching Ludii source JAR is optional reference material and is not required by the build.
