# Ludii sidecar

The Kotlin/JVM process is a narrow adapter around Ludii 1.3.14. Volvelle's Rust/Tauri backend owns the application domain, Simulation lifecycle, persistence, and orchestration. The sidecar owns game loading, inspection, compilation, and temporary Phase 0 Ludii diagnostics.

See the repository [architecture](../docs/architecture.md), [domain model](../docs/domain-model.md), [development guide](../docs/development.md), and the authoritative [Phase 0 capability report](docs/phase-0-capability-probe.md).

## Runtime dependency

The Gradle build expects the project-owned Ludii JAR at:

```text
modules/service/libs/Ludii-1.3.14.jar
```

The JAR is intentionally excluded from source ZIPs. Restore it from the project's locally managed dependency before building or running Ludii integration tests. Do not commit a duplicate JAR into source-only archives.

## RPC contract

The sidecar uses LSP4J JSON-RPC with Content-Length framing.

| Method | Behavior |
|---|---|
| `ping` | Health check. |
| `game.inspect` | Loads source and returns metadata, default options in effect, option categories/choices, rulesets, and expanded ruleset configurations. |
| `game.compile` | Compiles one requested option-settings list and returns success, options in effect, metadata, and diagnostics. Empty settings are valid. |
| `ludii.capabilities` | Temporary Phase 0 reflection/runtime inventory and RNG source report. |
| `ludii.probeSimulation` | Temporary Phase 0 seeded playout, Trial result, player mapping, serialization, and timing experiment. |
| `ludii.agentsForGame` | Temporary Phase 0 game-filtered built-in AI registry and seedability classification. |
| `ludii.probeAgentControls` | Temporary Phase 0 time/iteration/depth forwarding and cooperative-interruption experiment. |

The four `ludii.*` methods are diagnostics, not a production Simulation API. Their request/response details and tested limitations are documented in the [Phase 0 report](docs/phase-0-capability-probe.md).

`game.compile` reports candidate compilation failures as normal responses with `successOfCompilation: false`; malformed request shapes use JSON-RPC `InvalidParams`. Inspection failures use JSON-RPC errors with stable data codes. Requests carry source text rather than arbitrary filesystem paths; the service materializes it in an isolated temporary directory and cleans up after the operation. Relative companion resources are not currently transferred.

## Build and test

From this directory:

```sh
./gradlew ktlintFormat ktlintCheck detekt test
./gradlew :app:installDist
```

The build requires Java 25 or newer, Gradle 9.6.1 via the wrapper, and the local Ludii JAR at the path listed above. The Detekt `LongMethod` rule is disabled under `complexity`; `ComplexCondition` remains enabled.

The runtime distribution is generated under `modules/app/build/install/ludii-service/`. The desktop client's `prepare-ludii-service.sh` stages its `lib/` directory for Tauri packaging. The Rust process launcher starts `com.gabdumal.volvelle.app.MainKt` with that distribution on the classpath.
