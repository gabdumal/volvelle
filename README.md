# Volvelle

Volvelle is a local-first desktop workspace for tabletop-game design. Projects contain prototypes; each prototype stores immutable Ludii source and owns a compiled variant catalogue. The stack is React, TypeScript, Tauri, Rust, SQLite, Kotlin/JVM, and Ludii 1.3.14.

## Current status

The application supports project and prototype management, `.lud` source import, game inspection and compilation, variant catalogue generation, provenance, activation, annotations, and theme selection. The Rust simulation domain, persistence, coordinator, and Tauri commands are implemented. The Kotlin one-trial executor and dedicated worker are implemented.

The Phase 2 runtime acceptance sequence has been completed: real trial execution, persistence after application restart, worker-crash recovery, RPC-timeout handling, and recovery after abrupt application shutdown. The simulation creation and monitoring frontend is still outstanding; the Overview remains a placeholder.

## Documentation

- [Architecture, domain model, Ludii behavior, and implementation status](docs/architecture.md)
- [Development setup, checks, packaging, and engineering conventions](docs/development.md)

## Repository layout

```text
client/          React, TypeScript, Tauri, Rust, and SQLite migrations
ludii-service/   Kotlin/JVM production services, separate sidecar/worker apps, diagnostics module, and Gradle build
docs/            Canonical project documentation
```

The local dependency `ludii-service/modules/service/libs/Ludii-1.3.14.jar` is excluded from source archives. Restore it before building or testing the Kotlin service; see the [development guide](docs/development.md).
