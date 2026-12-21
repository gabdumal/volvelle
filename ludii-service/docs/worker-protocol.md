# Ludii worker protocol

The desktop application starts one `ludii-worker` JVM process when Ludii functionality is needed. Rust supervises the process and owns Simulation scheduling, concurrency admission, cancellation policy, persistence, and recovery. The worker is an adapter around the pinned Ludii distribution; it never opens Volvelle databases and executes one Trial per request.

## Transport

- JSON-RPC 2.0 over standard input/output using LSP4J's Content-Length message framing.
- Standard output is reserved for protocol messages. The entry point redirects `System.out` to standard error before composing Ludii services; diagnostics are written to standard error.
- Requests return `CompletableFuture` values so the launcher can correlate concurrent responses. Rust remains the sole authority for how many Trial requests may be admitted.
- `ServiceOfHost.log` is an optional host notification interface; it is not a database or execution event channel.
- The JSON-RPC method identifier `ludii.listAgentsForGame` remains an Agent-oriented name because it discovers technical Agent strategies. Trial execution uses a separate Participant-oriented contract. The desktop and worker are developed and shipped together against one current DTO contract. Rust and Kotlin validate the messages they receive; there is no separate Volvelle contract-version handshake or negotiation of alternate wire shapes.

## Methods

| Method | Request | Response | Responsibility |
|---|---|---|---|
| `game.inspect` | `RequestToInspectGame` | `ResponseOfLudiiGameInspection` | Inspect a Ludii source definition and expose its options/origins. |
| `game.compile` | `RequestToCompileGame` | `ResponseOfLudiiGameCompilation` | Validate a source definition with a complete option selection. |
| `ludii.listAgentsForGame` | `RequestToDiscoverCompatibleRegisteredAgentStrategiesForLudiiGame` | `DiscoveryOfCompatibleRegisteredAgentStrategiesForLudiiGame` | Discover registered strategies compatible with the selected game configuration. |
| `simulation.executeTrial` | `RequestToExecuteLudiiTrial` | `ResponseOfLudiiTrialExecution` | Execute one independent Trial and return its complete result. |

Game DTOs are grouped in `transport/games/dto/GameDtos.kt`; discovery DTOs are grouped in `transport/ludii/dto/RegisteredAgentStrategyDiscoveryDtos.kt`; Trial request/result DTOs are in `transport/simulations/dto/LudiiTrialExecution.kt`. A Trial request has a `participants` array. Each `numberOfParticipant` is a stable Participant number and each `registeredAgentStrategyName` selects the technical Agent strategy that performs that Participant's play. These fields do not assign Participant identities to Player roles; Ludii determines the Player-to-Participant mapping during the Trial. Discovery metadata uses `versionOfLudii`, `versionOfJava`, `nameOfLudiiGame`, and `registeredAgentStrategyNames`. Result DTOs use Player- and Participant-specific names for rankings, timings, mappings, turns, and decisions. Keep additions with their feature rather than introducing one source file per small DTO.

## Serialization boundary

LSP4J's `Launcher.createIoLauncher` accepts a `Consumer<GsonBuilder>` for JSON customization. The worker uses that integration point for strict DTO-field validation and stable string enum representations. Each DTO declares required fields; the adapter derives accepted property names from the DTO's declared fields, so optional properties do not need a duplicate schema list. Unknown properties and missing required fields are rejected before Gson populates the DTO. The same check applies to nested DTOs, including objects whose fields are all optional. This is one small adapter at the transport boundary, not a second application serialization layer.

Moving directly to kotlinx.serialization is not a configuration-only change: LSP4J's launcher is built around Gson. A replacement would also have to own the JSON-RPC message framing, request IDs/correlation, notifications, concurrent response routing, and error handling. Retain the supported LSP4J/Gson integration unless a concrete requirement justifies replacing the transport itself.

## Shared contract fixtures

The representative Trial request and completed Trial response are stored in `ludii-worker/src/test/resources/contracts/`. Kotlin transport tests load these fixtures as test resources; Rust's integration tests include the same files directly. Rust verifies that its typed request serializes to the shared request and that it can decode the shared response. Kotlin verifies that it can decode the shared request and serialize the response to the shared representation. Update the participating DTOs and these fixtures together when the shared wire contract changes. The fixtures are interchange examples, not a second schema definition.
