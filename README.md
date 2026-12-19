# Volvelle

Volvelle is a local-first desktop workspace for tabletop-game design and experimentation. Projects organize Ludii Prototypes; Variants capture concrete option selections; Simulations freeze a game configuration, agent assignments, execution settings, and a requested number of Trials; Results expose paginated Trial summaries and detailed individual outcomes.

The desktop stack is Tauri 2, React 19, TypeScript, TanStack Router and Query, Rust, Tokio, SQLx, SQLite, Kotlin/JVM, and Ludii 1.3.14. Rust owns application state, one SQLite database, Simulation scheduling, and worker supervision. The Kotlin worker inspects and compiles games, discovers agents, and executes individual Trials; it does not own scheduling or concurrency policy.

## Architecture

See [Architecture](docs/architecture.md) for application lifecycle, ownership, persistence, routing, querying, and execution rules. See [Development](docs/development.md) for setup and build commands.

## Repository layout

```text
client/src/                 React/TypeScript application, routes, features, and UI
client/src-tauri/           Tauri shell, Rust domain/application code, one SQLite migration
ludii-service/              Single-module Kotlin/JVM Ludii worker
docs/                       Architecture and development guidance
AGENTS.md                   Repository-specific contribution instructions
```

The pinned Ludii 1.3.14 JAR is a build dependency of `ludii-service/ludii-worker`. Source archives may omit this binary dependency; supply the exact pinned JAR before building the Kotlin worker.
