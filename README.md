# Volvelle

Volvelle is a local-first desktop workspace for tabletop-game design. It organizes work into **projects**, **prototypes**, and the compiled **variants** generated from each prototype's Ludii game description.

The desktop application is built with React, TypeScript, Tauri, Rust, and SQLite. Kotlin/JVM services integrate with Ludii 1.3.14: a shared sidecar inspects `.lud` source and compiles variant configurations, while isolated simulation workers execute one trial per request. Rust owns Volvelle's domain model, variant identity, catalogue generation, simulation orchestration, and persistence.

## Current implementation

- Create, view, edit, and delete projects.
- Create, view, edit, and delete prototypes within projects.
- Import a `.lud` file as immutable prototype source content, inspect it with Ludii, and generate a variant catalogue.
- View compiled variant configurations and their origins; assign optional names and notes; include or hide variants in batches.
- Persist projects, prototypes, and variant catalogues in a local SQLite database.
- Configure the light, dark, or system appearance.

The Overview page is still a placeholder. Phase 1's Rust simulation domain, persistence, Tauri commands, aggregation, async coordinator, and process supervision are implemented. Phase 2's Kotlin one-trial executor and dedicated worker entry point are implemented; focused executor and worker-process tests are present, while a full Tauri-to-worker-to-SQLite acceptance test remains an explicit backend integration gate. The React simulation creation and monitoring workflow has not started. Companion assets referenced by `.lud` files are not transferred.

## Start here

- [Project-wide implementation brief for coding agents](.agents/IMPLEMENTATION_BRIEF.md) — architecture, invariants, conventions, current status, and implementation priorities.
- [Architecture](docs/architecture.md) — application boundaries, runtime, RPC, and code map.
- [Domain model and variant catalogue](docs/domain-model.md) — entity rules, configuration identity, provenance, generation, and persistence.
- [Development guide](docs/development.md) — prerequisites, setup, build, tests, and local configuration.
- [Engineering conventions](docs/conventions.md) — naming, Rust entity APIs, frontend composition, and generated contracts.
- [Consistency review](docs/consistency-review.md) — structural boundaries, naming rules, componentization, and follow-up contract migrations.
- [Recommended next steps and review notes](docs/roadmap.md) — implementation gaps and engineering priorities.
- [Simulation feature brief](.agents/SIMULATION_FEATURE_BRIEF.md) — product and architecture decisions, reproducibility policy, lifecycle/trial semantics, and implementation rules.
- [Simulation implementation status](docs/simulations-implementation-status.md) — delivered Phase 1 foundation, Phase 2 implementation, verification status, and limitations.
- [Phase 2 → Phase 3 handoff](docs/phase-2-to-phase-3-handoff.md) — concrete frontend backlog, missing agent-discovery API, generated-binding workflow, and acceptance criteria.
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
│   ├── src/                 # frontend
│   └── src-tauri/           # Rust backend, SQLite migrations, Tauri setup
└── ludii-service/           # Kotlin/JVM Ludii sidecar and Gradle build
```

The source archive does not include `ludii-service/modules/service/libs/Ludii-1.3.14.jar`. This local dependency must be restored before building the sidecar or running its Ludii integration tests. See the [development guide](docs/development.md).
