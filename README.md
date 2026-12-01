# Volvelle

Volvelle is a local-first desktop workspace for tabletop-game design. It organizes work into **Projects**, **Prototypes**, and the compiled **Variants** generated from each Prototype's Ludii game description.

The desktop application is built with React, TypeScript, Tauri, Rust, and SQLite. A Kotlin/JVM sidecar integrates with Ludii 1.3.14 to inspect `.lud` source and compile one requested game configuration at a time. Its temporary Phase 0 diagnostics also document Ludii's agent registry, seed surfaces, execution limits, Trial results, player swaps, and cooperative interruption. Rust owns Volvelle's domain model, Variant identity, catalogue generation, and persistence.

## Current implementation

- Create, view, edit, and delete Projects.
- Create, view, edit, and delete Prototypes within Projects.
- Import a `.lud` file as immutable Prototype source content, inspect it with Ludii, and generate a Variant catalogue.
- View compiled Variant configurations and their origins; assign optional names and notes; include or hide Variants in batches.
- Persist Projects, Prototypes, and Variant catalogues in a local SQLite database.
- Configure the light, dark, or system appearance.

The Overview page is still a placeholder. A Phase 1 Rust foundation for Simulation configuration, Trial records, reproducibility classification, lifecycle, persistence, and the Kotlin one-Trial execution contract has been started. Production job execution, Tauri commands, aggregation, and the Simulation UI are not implemented yet. Companion assets referenced by `.lud` files are not transferred.

## Start here

- [Project-wide implementation brief for coding agents](.agents/IMPLEMENTATION_BRIEF.md) — architecture, invariants, conventions, current status, and implementation priorities.
- [Architecture](docs/architecture.md) — application boundaries, runtime, RPC, and code map.
- [Domain model and Variant catalogue](docs/domain-model.md) — entity rules, configuration identity, provenance, generation, and persistence.
- [Development guide](docs/development.md) — prerequisites, setup, build, tests, and local configuration.
- [Engineering conventions](docs/conventions.md) — naming, Rust entity APIs, frontend composition, and generated contracts.
- [Recommended next steps and review notes](docs/roadmap.md) — implementation gaps and engineering priorities.
- [Simulation feature brief](.agents/SIMULATION_FEATURE_BRIEF.md) — best-effort reproducibility policy, duplicate rule, lifecycle/Trial semantics, Rust/Kotlin execution boundary, and Phase 1 status.
- [Ludii 1.3.14 Phase 0 capability report](ludii-service/docs/phase-0-capability-probe.md) — tested runtime APIs, agent discovery, RNG, execution limits, mapping, results, serialization, and cancellation findings.
- [Client README](client/README.md) — frontend/Tauri project entry point.
- [Ludii service README](ludii-service/README.md) — sidecar contract and build requirements.

## Repository layout

```text
.
├── README.md
├── .agents/                 # Project-wide coding-agent implementation brief
│   └── IMPLEMENTATION_BRIEF.md
├── docs/                    # Canonical project documentation
├── client/                  # React + TypeScript + Tauri + Rust application
│   ├── src/                 # Frontend
│   └── src-tauri/           # Rust backend, SQLite migrations, Tauri setup
└── ludii-service/           # Kotlin/JVM Ludii sidecar and Gradle build
```

The source archive does not include `ludii-service/modules/service/libs/Ludii-1.3.14.jar`. This local dependency must be restored before building the sidecar or running its Ludii integration tests. See the [development guide](docs/development.md).
