# Volvelle

Volvelle is a local-first desktop workspace for tabletop-game design. Projects contain prototypes; each prototype stores immutable Ludii source and owns a compiled variant catalogue. The stack is React, TypeScript, Tauri, Rust, SQLite, Kotlin/JVM, and Ludii 1.3.14.

## Current scope

The application supports project and prototype management, `.lud` source import, game inspection and compilation, variant catalogue generation, provenance, activation, annotations, and theme selection. The Rust simulation domain, persistence, coordinator, and Tauri commands are implemented. The Kotlin one-trial executor and isolated worker are implemented with focused tests. The simulation React workflow and full Tauri-to-worker-to-SQLite acceptance run remain outstanding.

## Documentation

- [Architecture and domain rules](docs/architecture.md)
- [Development setup and checks](docs/development.md)
- [Engineering conventions](docs/conventions.md)
- [Implementation roadmap](docs/roadmap.md)
- [Ludii 1.3.14 capability report](ludii-service/docs/phase-0-capability-probe.md)

## Repository layout

```text
client/          React, TypeScript, Tauri, Rust, and SQLite migrations
ludii-service/   Kotlin/JVM sidecar, simulation worker, and Gradle build
docs/            Canonical project documentation
```

The local dependency `ludii-service/modules/service/libs/Ludii-1.3.14.jar` is excluded from source archives. Restore it before building the Kotlin service; see the [development guide](docs/development.md).
