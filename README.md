# Volvelle

Volvelle is a local-first desktop workspace for tabletop-game design and experimentation. A project contains prototypes; a prototype preserves an immutable Ludii game description and its inspected Options, Items, and Origin definitions; a variant is a compiled, complete Option–Item selection; and a simulation runs repeated trials for one variant against selected agents.

The desktop application uses React, TypeScript, TanStack Router/Query/Form, Tauri 2, Rust, SQLite, Kotlin/JVM, and Ludii 1.3.14. Rust owns Volvelle's domain state, persistence, simulation queue and lifecycle, and JVM process supervision. Kotlin adapts Ludii's APIs and executes individual trials.

## Application overview

The root route (`/`) is a lightweight Overview page. The global simulation queue is at `/simulations/`; its Usage section shows system CPU and memory measurements and current simulation-worker occupancy. Exactly one Simulation runs at a time. Its Trials currently execute concurrently in separate, reusable JVM worker processes; the backend redesign proposes bounded coroutine-managed Trial slots within supervised JVM shards, subject to Ludii concurrency certification.

The workspace includes project, prototype, and variant workflows; simulation creation with player-to-agent assignments; simulation details, results, and trial history; lifecycle actions; and editable simulation names and notes. Simulation execution configuration is immutable after creation. The application records internal seed metadata but does not expose a seed or promise deterministic replay.

## Documentation

- [Architecture](docs/architecture.md) — current system boundaries, domain and persistence invariants, frontend composition and loading, simulation scheduling and lifecycle, Ludii integration, and known limitations.
- [Development guide](docs/development.md) — toolchain prerequisites, setup, run/build commands, generated bindings, development scenarios, checks, tests, database migrations, and packaged acceptance.
- [Kotlin style guide](docs/kotlin-style-guide.md) — Kotlin-first conventions, coroutines, Java interoperability boundaries, resource ownership, and modernization rules.
- [Machine resources and performance settings](docs/machine-resources-and-performance.md) — implementation record for machine capability detection, local worker preferences, resource monitoring, and the Settings/Usage UI.
- [Backend execution baseline](docs/backend-execution-baseline.md) — authoritative benchmark protocol and measured 2026-12-13 saturation campaign; fixed-work comparisons and diagnostic profiles still outstanding.
- [Backend execution redesign](docs/backend-execution-redesign.md) — architecture decisions, measured implications, memory guardrails, Ludii compatibility gates, and phased migration plan.

The baseline document is the source of truth for benchmark methodology, artifacts, and measured results. The redesign RFC is the source of truth for architecture decisions, safety/resource gates, and implementation sequencing; the architecture and machine-resource guides describe the current shipped behavior and its limits.

## Repository layout

```text
client/src/          React/TypeScript application, routes, features, and shared UI/infrastructure
client/src-tauri/    Tauri shell, Rust domain/application code, SQLite schema, and Rust tests
ludii-service/       Kotlin/JVM transport, Ludii service, sidecar, worker, and diagnostics modules
docs/                Architecture, development, machine-resource, baseline, and backend redesign documentation
scripts/             Reproducible developer scripts, including the Ludii baseline benchmark matrix
AGENTS.md            Repository-specific coding-agent workflow and validation rules
```

The Ludii runtime JAR is a local dependency and is not included in the source archive. Restore `Ludii-1.3.14.jar` at `ludii-service/modules/service/libs/Ludii-1.3.14.jar` before building or testing the Kotlin service; see the [Development guide](docs/development.md#prerequisites). The matching Ludii source JAR is optional reference material and is not required by the build.
