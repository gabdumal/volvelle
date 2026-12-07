# Volvelle

Volvelle is a local-first desktop workspace for tabletop-game design and experimentation. Projects contain prototypes; prototypes preserve immutable Ludii source and inspection metadata, including named Origin Definitions; Variants are compiled configurations selected from that immutable option vocabulary; simulations run repeated trials against a selected Variant.

The desktop application uses React, TypeScript, TanStack Router/Query/Form, Tauri 2, Rust, SQLite, Kotlin/JVM, and Ludii 1.3.14. Rust is authoritative for Volvelle state, persistence, simulation scheduling, lifecycle, and JVM process supervision. Kotlin adapts Ludii and executes individual trials.

## Product overview

The root route (`/`) is a lightweight Overview page with links to the main workspace areas. The global simulation queue is available at `/simulations/queue`; it shows the active simulation, the FIFO waiting queue, queue positions, and worker-pool utilization. Only one simulation executes at a time; trials belonging to that simulation can execute concurrently in separate reusable JVM workers.

The application supports project, prototype, and variant workflows; simulation creation with player-to-agent assignments; simulation details, results, and trial history; lifecycle actions; and editing simulation name and notes. Successful Project, Prototype, Variant, and Simulation creation opens the created resource's Details page (equivalent Variant reuse opens the existing Variant). A simulation's execution configuration is immutable after creation. The application does not expose a seed or promise deterministic replay.

## Documentation

- [Architecture](docs/architecture.md) — system ownership, domain and persistence invariants, frontend composition and loading policy, simulation scheduling, lifecycle, and known limitations.
- [API contract design](docs/api-contracts.md) — normative operation-oriented request/response rules, independent read responsibilities, naming, and Specta-generated type policy.
- [API contract inventory](docs/api-contract-inventory.md) — command-by-command implementation map covering consumers, query identifiers, Kotlin RPC, and SQL migrations.
- [Development guide](docs/development.md) — prerequisites, setup, run/build commands, development scenarios, checks, tests, generated artifacts, migrations, and local data.
- [Variant workflow and API refactoring plan](docs/variant-implementation-plan.md) — milestones for manual Variant creation and the codebase-wide API contract refactor.

## Repository layout

```text
client/          React/TypeScript frontend, Tauri application, Rust domain and SQLite migrations
ludii-service/   Kotlin/JVM transport, Ludii integration, sidecar, worker, and diagnostics modules
docs/            Architecture and development documentation
```

The local dependency `ludii-service/modules/service/libs/Ludii-1.3.14.jar` is excluded from source archives. Restore it before building or testing the Kotlin service; see the [Development guide](docs/development.md#prerequisites).
