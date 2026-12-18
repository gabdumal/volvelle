# Volvelle

Volvelle is a local-first desktop workspace for tabletop-game design and experimentation. Projects organize Ludii game Prototypes; Configurations/Variants capture concrete option selections; Simulations freeze a configuration, agent assignments, execution settings, and a requested number of Trials; Results expose compact Trial summaries and detailed individual outcomes.

The desktop stack is Tauri 2, React 19, TypeScript, TanStack Router/Query, Rust, Tokio, SQLx, SQLite, Kotlin/JVM, and Ludii 1.3.14. Rust owns application state, the separate workspace and Simulation databases, Simulation scheduling, concurrency admission, and worker supervision. Trial history is paginated and stores full results separately from compact Trial rows. The Kotlin worker is a thin Ludii adapter: it inspects and compiles games, discovers agents, and executes individual Trial requests. It does not own scheduling or a separate concurrency policy.

The Kotlin worker is a single Gradle application module (`:ludii-worker`) with JSON-RPC over stdio. The previous transport/service/runtime Gradle module split, worker-side admission gate, production benchmark instrumentation, and benchmark campaign scripts are not part of the simplified design.

## Documentation

- [Architecture](docs/architecture.md) — intended ownership boundaries and current migration status.
- [Development](docs/development.md) — prerequisites, setup, builds, bindings, and checks.
- [Testing](docs/testing-and-performance.md) — behavior-focused tests and separate performance tooling.
- [Kotlin style](docs/kotlin-style-guide.md) — conventions for the small JVM adapter.

## Repository layout

```text
client/src/              React/TypeScript application, routes, features, and shared UI
client/src-tauri/        Tauri shell, Rust domain/application code, separate SQLite migrations, and tests
ludii-service/           Single-module Kotlin/JVM Ludii worker
ludii-service/ludii-worker/src/main/   Worker implementation
ludii-service/ludii-worker/src/test/   Worker tests and Ludii fixtures
client/src-tauri/migrations/workspace/  Initial schema for workspace-owned data
client/src-tauri/migrations/execution/  Initial schema for Simulation and Trial data
docs/                    Architecture, development, testing, and Kotlin guidance
AGENTS.md                Repository-specific coding-agent workflow
```

The compiled Ludii 1.3.14 JAR is the pinned build dependency at `ludii-service/ludii-worker/libs/Ludii-1.3.14.jar`. It is intended to be tracked in Git but is omitted from source archives created with `git archive`; normal Git checkouts include it, while users working from a source ZIP must supply that exact dependency before building or testing the Kotlin worker. The matching Ludii source JAR is optional reference material and is not consumed by the build.
