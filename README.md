# Volvelle

Volvelle is a local-first desktop workspace for tabletop-game design and experimentation. Projects contain prototypes; prototypes preserve immutable Ludii source, Options and their Items, and named Origin definitions; each Variant records exactly one Item per Option and every matching Origin; simulations run repeated trials against a selected Variant.

The desktop application uses React, TypeScript, TanStack Router/Query/Form, Tauri 2, Rust, SQLite, Kotlin/JVM, and Ludii 1.3.14. Rust is authoritative for Volvelle state, persistence, simulation scheduling, lifecycle, and JVM process supervision. Kotlin adapts Ludii and executes individual trials.

## Product overview

The root route (`/`) is a lightweight Overview page with links to the main workspace areas. The global simulation queue is available at `/simulations/`; its Usage section shows system CPU and memory consumption and active simulation workers, alongside the active simulation, FIFO waiting queue, and queue positions. Only one simulation executes at a time; trials belonging to that simulation can execute concurrently in separate reusable JVM workers.

The application supports project, prototype, and variant workflows; simulation creation with player-to-agent assignments; simulation details, results, and trial history; lifecycle actions; and editing simulation name and notes. Successful project, prototype, variant, and simulation creation opens the created resource's details page (equivalent variant reuse opens the existing variant). A simulation's execution configuration is immutable after creation. The application does not expose a seed or promise deterministic replay.

## Documentation

- [Architecture](docs/architecture.md) — system ownership, domain and persistence invariants, frontend composition and loading policy, simulation scheduling, lifecycle, machine capability detection, resource monitoring, and known limitations.
- [Development guide](docs/development.md) — prerequisites, setup, run/build commands, development scenarios, checks, tests, generated artifacts, migrations, and local data.
- [Domain redesign plan](docs/volvelle-domain-redesign-plan.md) — the completed Kotlin, SQLite, Tauri, and frontend migration from category-based settings to structured Option–Item selections.
- [Simulation execution and notifications migration plan](docs/simulation-execution-and-notifications-migration-plan.md) — planned, incremental work spanning Kotlin–Ludii integration, simulation lifecycle, event-driven state updates, and execution settings.

## Repository layout

```text
client/          React/TypeScript frontend, Tauri application, Rust domain and SQLite migrations
ludii-service/   Kotlin/JVM transport, Ludii integration, sidecar, worker, and diagnostics modules
docs/            Architecture and development documentation
```

The local dependency `ludii-service/modules/service/libs/Ludii-1.3.14.jar` is excluded from source archives. Restore it before building or testing the Kotlin service; see the [Development guide](docs/development.md#prerequisites).
