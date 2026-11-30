# Ludii sidecar

The Kotlin/JVM service is a long-lived process started and supervised by Volvelle's Rust/Tauri backend. It adapts the Ludii 1.3.14 Java APIs to a small JSON-RPC contract. It does not own Projects, Prototypes, Variants, application persistence, or catalogue generation.

See the repository [architecture](../docs/architecture.md), [domain model](../docs/domain-model.md), and [development guide](../docs/development.md) for the end-to-end workflow and setup.

## Current RPC contract

The sidecar exposes these client-to-service methods over LSP4J JSON-RPC with Content-Length framing:

| Method | Behavior |
|---|---|
| `ping` | Health check; returns `pong`. |
| `game.inspect` | Loads the supplied `.lud` source without overrides and returns game metadata, default options in effect, declared option categories/choices, rulesets, and expanded ruleset configurations. |
| `game.compile` | Compiles one requested option-settings list (an empty list is valid) and returns success, echoed request options, options in effect, game metadata, and diagnostics. |

`game.compile` verifies that each requested selection appears in the compiled options in effect. A candidate failure is returned as a normal response with `successOfCompilation: false`; it does not terminate the service. Invalid request shapes use JSON-RPC `InvalidParams`. Inspection failures use JSON-RPC errors with stable data codes such as `GAME_LOAD_FAILED`.

Rust generates candidates, checks response consistency, identifies Variants by options in effect, merges provenance, applies activation defaults, and persists the resulting catalogue. Kotlin reports Ludii facts and diagnostics only.

## Modules

- `:app` contains `Main.kt` and `ServiceApplication.kt`, the executable and dependency composition root.
- `:transport` contains the RPC interfaces and wire DTOs.
- `:service` contains request handlers and the Ludii adapter packages for loading, inspection, and compilation.

All direct Ludii calls are under `modules/service/src/main/kotlin/.../service/ludii/`. `LoaderOfLudiiGame` is the only gateway to Ludii's file-based `GameLoader` API. `executeLudiiOperation` converts ordinary Ludii `Exception` values into a service-specific exception while allowing JVM `Error` values to propagate.

Inspection and compilation are dispatched away from the LSP4J reader thread and serialized on a single worker because Ludii thread-safety has not been established.

## Source handling and process I/O

Requests carry `contentOfSource`, not an arbitrary client filesystem path. The service writes the exact UTF-8 source text to an isolated temporary `.lud` file for each request and removes that directory after use. Adjacent images or other relative companion resources are not transferred by the current protocol.

stdout is reserved exclusively for framed JSON-RPC. Startup messages and diagnostics go to stderr. `ServerOfRpc` captures the protocol output stream and redirects ordinary `System.out` output to stderr before starting the LSP4J launcher.

## Build and runtime dependency

Use Java 25 or newer. The Gradle Kotlin toolchain is configured for Java 25. The service module requires the local Ludii JAR at:

```text
modules/service/libs/Ludii-1.3.14.jar
```

That JAR is intentionally omitted from source-only archives and must be restored before building or running Ludii integration tests.

From this directory:

```sh
./gradlew test
./gradlew :app:installDist
```

The runtime distribution is generated under `modules/app/build/install/ludii-service/`. The desktop client's `prepare-ludii-service.sh` script copies its `lib/` directory to `client/src-tauri/resources/ludii-service/lib/` for Tauri packaging. The Rust process launcher uses that directory as a wildcard classpath and starts `com.gabdumal.volvelle.app.MainKt`.

## Not implemented

The current sidecar has no simulation methods or asynchronous simulation-job API. Simulation execution, result extraction, cancellation, agent selection, and simulation persistence remain future work. Any such work should keep Volvelle domain state in Rust and confirm the exact Ludii APIs and measurement semantics before defining the RPC contract.
