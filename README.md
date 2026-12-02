# Volvelle

Volvelle is a local-first desktop workspace for tabletop-game design. Projects contain prototypes; each prototype stores immutable Ludii source and owns a compiled variant catalogue. The application uses React, TypeScript, Tauri, Rust, SQLite, Kotlin/JVM, and Ludii 1.3.14.

## Current implementation status

The repository contains the Simulation domain, persistence, automatic FIFO simulation scheduling, a database-enforced single active-simulation lease, game-filtered Ludii agent discovery, lazy Kotlin sidecar startup, and a dedicated one-trial JVM worker. Creating a simulation automatically queues it; the global scheduler activates the oldest queued simulation, runs it, and then advances to the next. Pausing drains the current run, releases the lease, and resume appends the simulation to the queue tail.

Trials within the active simulation are still executed sequentially by one dedicated JVM worker. The reusable multi-worker pool and parallel trial dispatcher are the next implementation milestones. The Simulation creation and monitoring experience is also still outstanding, and the Overview remains a placeholder. See the [architecture and Simulation execution plan](docs/architecture.md) for the single authoritative design and milestone roadmap.

## Documentation

- [Architecture and Simulation execution plan](docs/architecture.md): current architecture, target execution model, design invariants, and implementation milestones.
- [Development guide](docs/development.md): prerequisites, build/test commands, database workflow, and engineering conventions.

## Repository layout

```text
client/          React, TypeScript, Tauri, Rust, and SQLite migrations
ludii-service/   Kotlin/JVM production services, worker and sidecar apps, diagnostics, and Gradle build
docs/            Canonical project documentation
```

The local dependency `ludii-service/modules/service/libs/Ludii-1.3.14.jar` is excluded from source archives. Restore it before building or testing the Kotlin service; see the [development guide](docs/development.md).
