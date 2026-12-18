# Ludii worker protocol

The desktop application starts one `ludii-worker` JVM process when Ludii functionality is needed. Rust supervises the process and owns Simulation scheduling, concurrency admission, cancellation policy, persistence, and recovery. The worker is an adapter around the pinned Ludii distribution; it never opens Volvelle databases and executes one Trial per request.

## Transport

- JSON-RPC 2.0 over standard input/output using LSP4J's Content-Length message framing.
- Standard output is reserved for protocol messages. The entry point redirects `System.out` to standard error before composing Ludii services; diagnostics are written to standard error.
- Requests return `CompletableFuture` values so the launcher can correlate concurrent responses. Rust remains the sole authority for how many Trial requests may be admitted.
- `ServiceOfHost.log` is an optional host notification interface; it is not a database or execution event channel.
- Before exposing a newly started worker generation, Rust calls `worker.getProtocolInfo` with a 15-second timeout and requires a compatible major version. This is the Volvelle wire-contract version; it is separate from JSON-RPC's protocol version.
- The current worker contract is major version `1`. Increment it when a wire change is incompatible; additive, backward-compatible changes do not require a major-version increment.

## Methods

| Method | Request | Response | Responsibility |
|---|---|---|---|
| `worker.getProtocolInfo` | `RequestToGetWorkerProtocolInfo` | `ResponseOfWorkerProtocolInfo` | Report the worker protocol major version and whether the requested client major is compatible. |
| `game.inspect` | `RequestToInspectGame` | `ResponseOfLudiiGameInspection` | Inspect a Ludii source definition and expose its options/origins. |
| `game.compile` | `RequestToCompileGame` | `ResponseOfLudiiGameCompilation` | Validate a source definition with a complete option selection. |
| `ludii.listAgentsForGame` | `RequestToInspectLudiiAgents` | `LudiiAgentsForGame` | Discover agents compatible with the selected game configuration. |
| `ludii.inspectAgents` | `RequestToInspectLudiiAgentConfigurations` | `List<LudiiRegisteredAgent>` | Inspect configuration parameters for registered agents. |
| `simulation.executeTrial` | `RequestToExecuteLudiiTrial` | `ResponseOfLudiiTrialExecution` | Execute one independent Trial and return its complete result. |

Game DTOs are grouped in `transport/games/dto/GameDtos.kt`; agent DTOs are grouped in `transport/ludii/dto/LudiiAgentDtos.kt`; protocol handshake DTOs are grouped in `transport/dto/WorkerProtocolDtos.kt`; the one handshake method is part of the `ServiceOfVolvelle` contract; Trial request/result DTOs are in `transport/simulations/dto/LudiiTrialExecution.kt`. Keep additions with their feature rather than introducing one source file per small DTO.

## Serialization boundary

LSP4J's `Launcher.createIoLauncher` accepts a `Consumer<GsonBuilder>` for JSON customization. The worker uses that integration point for required-field validation and stable string enum representations. This is one small adapter at the transport boundary, not a second application serialization layer.

Moving directly to kotlinx.serialization is not a configuration-only change: LSP4J's launcher is built around Gson. A replacement would also have to own the JSON-RPC message framing, request IDs/correlation, notifications, concurrent response routing, and error handling. Retain the supported LSP4J/Gson integration unless a concrete requirement justifies replacing the transport itself.
