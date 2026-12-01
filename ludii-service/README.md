# Ludii sidecar

The Kotlin/JVM services are narrow adapters around Ludii 1.3.14. Volvelle's Rust/Tauri backend owns the application domain, Simulation lifecycle, persistence, scheduling, and process supervision. The shared sidecar owns game inspection/compilation and temporary Phase 0 diagnostics; an isolated Simulation worker executes exactly one Trial per request.

See the repository [architecture](../docs/architecture.md), [domain model](../docs/domain-model.md), [development guide](../docs/development.md), the authoritative [Phase 0 capability report](docs/phase-0-capability-probe.md), and the [Phase 2 → Phase 3 handoff](../docs/phase-2-to-phase-3-handoff.md).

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
| `simulation.executeTrial` | Production one-Trial operation, exposed by the dedicated Simulation worker process only. |

The dedicated worker entry point is `com.gabdumal.volvelle.app.SimulationWorkerMainKt`. It exposes only `ping` and `simulation.executeTrial`; it does not initialize inspection/compilation or Phase 0 diagnostic services. Rust launches one isolated worker for an active Simulation and can terminate only that process on Cancel. Stop waits for the active Trial to return. The shared `MainKt` sidecar remains available.

The production Trial executor validates the expected Ludii/Java runtime versions, complete player/Agent-slot assignments, and positive per-player/per-Agent limits before execution. It uses `Model.startNewStep` so per-Agent thinking-time, iteration, and depth limits are forwarded for alternating and simultaneous games. A Trial that reaches Volvelle's per-player turn cap without Ludii naturally ending the game returns `truncated` with no winner or ranking. Natural completion returns Ludii's ranking, serialized move history, timing by original Agent slot, turn counts, and initial/final player-to-Agent mappings. Unsupported Agent parameter maps currently fail explicitly rather than being silently ignored.

The four `ludii.*` methods are diagnostics, not the production Simulation API. Their request/response details and tested limitations are documented in the [Phase 0 report](docs/phase-0-capability-probe.md). The production worker's one-Trial implementation and current constraints are documented in the [Simulation implementation status](../docs/simulations-implementation-status.md).

`game.compile` reports candidate compilation failures as normal responses with `successOfCompilation: false`; malformed request shapes use JSON-RPC `InvalidParams`. Inspection failures use JSON-RPC errors with stable data codes. Requests carry source text rather than arbitrary filesystem paths; the service materializes it in an isolated temporary directory and cleans up after the operation. Relative companion resources are not currently transferred.

## Build and test

From this directory:

```sh
./gradlew ktlintFormat ktlintCheck detekt test
./gradlew :app:installDist
```

The build requires Java 25 or newer, Gradle 9.6.1 via the wrapper, and the local Ludii JAR at the path listed above. The Detekt `LongMethod` rule is disabled under `complexity`; `ComplexCondition` remains enabled.

The runtime distribution is generated under `modules/app/build/install/ludii-service/`. The desktop client's `prepare-ludii-service.sh` stages its `lib/` directory for Tauri packaging. Rust starts `com.gabdumal.volvelle.app.MainKt` for the shared sidecar and `com.gabdumal.volvelle.app.SimulationWorkerMainKt` for isolated Simulation execution.
