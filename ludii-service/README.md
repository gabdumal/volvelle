# Ludii sidecar

This Kotlin/JVM process is launched and supervised by Volvelle's Rust/Tauri backend. It communicates over LSP4J JSON-RPC using the existing Content-Length-framed process transport. See [the client architecture](../client/docs/architecture.md) for the application boundary.

## Current implementation

The Gradle project has three modules: `app` (executable), `transport` (RPC contracts/server), and `service` (Ludii dependency boundary). The only implemented RPC request is `ping`, which returns `pong`. `HostService.log` is declared as a callback contract, but Rust callback routing is not connected end to end. Game inspection, option/ruleset mapping, ruleset-variation expansion, game compilation, and simulation are future work.

## Build

Use Java 25 or newer. The service module requires Ludii 1.3.14 at:

```text
modules/service/libs/Ludii-1.3.14.jar
```

This local JAR is not included in source-only handoff archives. Restore it at the expected path before running the Gradle build.

From this directory:

```sh
./gradlew test
./gradlew :app:installDist
```

The application distribution is generated under `modules/app/build/install/ludii-service/`.

## Run through Volvelle

From the repository root:

```sh
cd client
pnpm tauri dev
```

The Tauri command runs `prepare-ludii-service.sh`, which builds the Gradle distribution and stages its runtime libraries under `src-tauri/resources/ludii-service/`. That staging directory is generated; do not edit it manually.

## Design proposal

The detailed Ludii inspection, configuration, Variant, and simulation design is in [LUDII_SERVICE_IMPLEMENTATION_BRIEF.md](.agents/LUDII_SERVICE_IMPLEMENTATION_BRIEF.md). Its `[PROPOSED]` sections are a target design, not a description of implemented service features.
