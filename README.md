# Volvelle

Volvelle is a local-first desktop workspace for tabletop-game design and experimentation. Projects contain prototypes; prototypes preserve Ludii source and own compiled variant catalogues; simulations run repeated trials against a selected variant.

The desktop application is built with React, TypeScript, TanStack Router/Query/Form, Tauri 2, Rust, SQLite, Kotlin/JVM, and Ludii 1.3.14.

## Current application

The home route (`/`) is the global simulation queue. It shows the active simulation, the FIFO waiting queue, queue positions, and worker-pool utilization. Simulations are created from a variant and enter the queue automatically. Only one simulation executes at a time, while trials belonging to that active simulation can run concurrently in separate reusable JVM worker processes.

The application supports project, prototype, and variant workflows; simulation creation with player-to-agent assignments; simulation details, aggregate results, and searchable/filterable trial history; lifecycle actions; and editing simulation name and notes. A simulation's execution configuration is immutable after creation. The application does not offer a seed or reproducibility setting and does not promise deterministic replay.

Deleting a simulation cancels it when necessary, waits for its worker control to be released, and removes its trial history. Deleting a project coordinates cancellation and worker release for every nested simulation before deleting the project and its descendant prototypes, variant catalogues, variants, and simulation history.

See [Architecture](docs/architecture.md) for system boundaries, domain and persistence invariants, route and component composition, simulation execution, deletion behavior, and known limitations. See the [Development guide](docs/development.md) for prerequisites, run/build commands, checks, tests, migrations, generated bindings, and engineering conventions.

## Repository layout

```text
client/          React/TypeScript frontend, Tauri application, Rust domain and SQLite migrations
ludii-service/   Kotlin/JVM transport, Ludii integration, sidecar, worker and diagnostics modules
docs/            Project architecture and development documentation
```

The local dependency `ludii-service/modules/service/libs/Ludii-1.3.14.jar` is excluded from source archives. Restore it before building or testing the Kotlin service. See the [Development guide](docs/development.md).
