# Volvelle

Volvelle is a local-first desktop workspace for tabletop-game design and experimentation. Projects contain prototypes; prototypes preserve Ludii source and own compiled variant catalogues; simulations run repeated trials against a selected variant.

The desktop application is built with React, TypeScript, TanStack Router/Query/Form, Tauri 2, Rust, SQLite, Kotlin/JVM, and Ludii 1.3.14.

## Current application

The home route (`/`) is the global simulation queue. It shows the active simulation, the FIFO waiting queue, queue positions, and worker-pool utilization. Simulations are created from a variant, enter the queue automatically, and execute one at a time at the simulation level; trials belonging to the active simulation can execute concurrently in separate reusable JVM worker processes.

The application supports project, prototype, and variant workflows; simulation creation with player-to-agent assignments; simulation details and trial results; lifecycle actions; editing simulation name and notes; and deletion of a simulation together with its trial history. A simulation's execution configuration is immutable after creation. The application does not offer a seed or reproducibility setting and does not promise deterministic replay.

See [Architecture](docs/architecture.md) for the current system boundaries, persistence rules, execution lifecycle, route structure, and known limitations. See the [Development guide](docs/development.md) for prerequisites, run/build commands, tests, migrations, and generated bindings. The approved frontend cleanup and decomposition work is tracked incrementally in [Frontend refactoring plan](FRONTEND_REFACTORING_PLAN.md); Phases 1–5 (dead-code/consistency cleanup, shared form and route-loading abstractions, Prototype decomposition, Variant management decomposition, and Simulation decomposition) are implemented, with full environment checks pending.

## Repository layout

```text
client/          React/TypeScript frontend, Tauri application, Rust domain and SQLite migrations
ludii-service/   Kotlin/JVM transport, Ludii integration, sidecar, worker and diagnostics modules
docs/            Project architecture and development documentation
FRONTEND_REFACTORING_PLAN.md  Approved frontend refactoring roadmap and progress log
```

The local dependency `ludii-service/modules/service/libs/Ludii-1.3.14.jar` is excluded from source archives. Restore it before building or testing the Kotlin service. See the [Development guide](docs/development.md).
