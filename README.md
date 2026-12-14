# Volvelle

Volvelle is a local-first desktop workspace for tabletop-game design and experimentation. A project contains prototypes; a prototype preserves an immutable Ludii game description and its inspected Options, Items, and Origin definitions; a variant is a compiled, complete Option–Item selection; and a simulation runs repeated trials for one variant against selected agents.

The desktop application uses React, TypeScript, TanStack Router/Query/Form, Tauri 2, Rust, SQLite, Kotlin/JVM, and Ludii 1.3.14. Rust owns Volvelle's domain state, persistence, simulation queue and lifecycle, JVM process supervision, and durable Trial Attempt history. Kotlin adapts Ludii's APIs and executes individual trials.

## Application overview

The root route (`/`) is a lightweight Overview page. The global simulation queue is at `/simulations/`; its Usage section shows system CPU and memory measurements and current Trial-slot utilization. Exactly one Simulation runs at a time. Rust dispatches its Trials through reusable JVM workers with separate process and logical-slot limits. The preferred scaling candidate is multiple eligible Trial slots in one JVM; supervised JVM shards remain an experimental process-isolation comparator, not the preferred production topology.

The workspace includes project, prototype, and variant workflows; simulation creation with player-to-agent assignments; simulation details, results, and trial history; lifecycle actions; and editable simulation names and notes. Simulation execution configuration is immutable after creation. Every Trial receives its own fresh signed 64-bit game seed from the operating system's cryptographically secure random source; seeds are persisted, unique within their Simulation, and not exposed in the UI. This controls Ludii's root Context RNG only and does not promise deterministic agent decisions or replay.

## Documentation

- [Architecture](docs/architecture.md) — current system boundaries, domain and persistence invariants, frontend composition and loading, simulation scheduling and lifecycle, Ludii integration, and known limitations.
- [Persistence and artifact storage redesign](docs/persistence-redesign.md) — implemented storage boundaries, durable-vs-runtime ownership, file/artifact boundaries, and the pre-release schema policy.
- [Development guide](docs/development.md) — toolchain prerequisites, setup, run/build commands, generated bindings, development scenarios, checks, tests, database migrations, and packaged acceptance.
- [Kotlin style guide](docs/kotlin-style-guide.md) — Kotlin-first conventions, coroutines, Java interoperability boundaries, resource ownership, and modernization rules.
- [Machine resources and performance settings](docs/machine-resources-and-performance.md) — implementation record for machine capability detection, the global Trial-slot preference, resource monitoring, and the Settings/Usage UI.
- [Backend execution baseline](docs/backend-execution-baseline.md) — frozen historical process-per-worker saturation and fixed-work campaigns; do not rerun for the target architecture.
- [Backend execution redesign](docs/backend-execution-redesign.md) — architecture decisions, memory guardrails, Ludii compatibility constraints, and Phases 0–6 migration plan.
- [Post-architecture testing redesign](docs/backend-testing-redesign.md) — implemented Phase 6 production-path harness, trace validation, resource telemetry, campaign analysis, and freeze-gated certification procedure.

The baseline document preserves historical results and methodology. The redesign RFC is authoritative for architecture and phase sequencing. The post-architecture testing plan documents the implemented Phase 6 harness; the Phase 5 freeze marker and focused gates are recorded, while full correctness, concurrency, resource, fault, profiling, and packaged acceptance campaigns remain in progress. The architecture and machine-resource guides describe current behavior and its limits.

## Repository layout

```text
client/src/          React/TypeScript application, routes, features, and shared UI/infrastructure
client/src-tauri/    Tauri shell, Rust domain/application code, SQLite schema, and Rust tests
ludii-service/       Kotlin/JVM transport, Ludii service, sidecar, worker, and diagnostics modules
docs/                Architecture, development, machine-resource, historical baseline, backend redesign, and Phase 6 validation documentation
scripts/             Developer scripts, Phase 6 backend-validation runner, campaign configuration, and synthetic tests
AGENTS.md            Repository-specific coding-agent workflow and validation rules
```

The Ludii runtime JAR is a local dependency and is not included in the source archive. Restore `Ludii-1.3.14.jar` at `ludii-service/modules/service/libs/Ludii-1.3.14.jar` before building or testing the Kotlin service; see the [Development guide](docs/development.md#prerequisites). The matching Ludii source JAR is optional reference material and is not required by the build.
