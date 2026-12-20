# Volvelle

Volvelle is a local-first desktop workspace for tabletop-game design and automated playtesting. It is intended to investigate gameplay strategies and game dynamics (including advantages associated with player roles), not to benchmark the general quality of AI agents. Projects organize Ludii Prototypes; Variants capture concrete option selections; Simulations freeze a game configuration, configured Agent participants, execution settings, and a requested number of separate Trials; each Trial records Ludii's actual Player-to-Agent mapping and results.

The desktop stack is Tauri 2, React 19, TypeScript, TanStack Router and Query, Rust, Tokio, SQLx, SQLite, Kotlin/JVM, and Ludii 1.3.14. Rust owns application state, one SQLite database, Simulation scheduling, and worker supervision. The Kotlin worker inspects and compiles games, discovers agents, and executes individual Trials; it does not own scheduling or concurrency policy.

## Architecture

See [Architecture](docs/architecture.md) for system boundaries and playtest domain responsibilities, [Development](docs/development.md) for setup and build commands, [Licensing](docs/licensing.md) for project and dependency licensing, and the [Player and agent model redesign plan](docs/playtest-execution-plan.md) for the breaking backend, database, worker, and frontend refactor.

## Repository layout

```text
client/src/                 React/TypeScript application, routes, features, and UI
client/src-tauri/           Tauri shell, Rust domain/application code, initial SQLite schema
ludii-service/              Single-module Kotlin/JVM Ludii worker
docs/                       Architecture, development, and implementation guidance
AGENTS.md                   Repository-specific contribution instructions
```

The pinned Ludii 1.3.14 JAR is a build dependency of `ludii-service/ludii-worker`. Source archives may omit this binary dependency; supply the exact pinned JAR before building the Kotlin worker.
