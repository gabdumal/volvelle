# Ludii sidecar

This Kotlin/JVM process is launched and supervised by Volvelle's Rust/Tauri backend. It communicates over LSP4J JSON-RPC using the existing Content-Length-framed process transport. See [the client architecture](../client/docs/architecture.md) for the application boundary.

## Implemented operations

The sidecar exposes:

- `ping` — process health check.
- `game.inspect` — loads the supplied `.lud` source without option overrides and returns game metadata, default options in effect, option categories/choices, and declared rulesets with expanded variation configurations.
- `game.compile` — compiles exactly one supplied option-settings list and returns the request options and the options in effect, metadata, and structured diagnostics. An empty option list is valid.

Rust remains responsible for Cartesian-product generation, Variant identity, deduplication, provenance, and persistence. Kotlin does not create or store Volvelle Variants.

## Gradle modules

- `:app` — executable and dependency composition.
- `:transport` — JSON-RPC interfaces and serializable DTOs.
- `:service` — service handlers and the Ludii 1.3.14 adapter.

All Ludii calls are centralized under `modules/service/.../ludii/`. A single worker currently serializes Ludii operations because the thread-safety of shared Ludii internals has not been established.

## Build

Use Java 25 or newer. The service module requires the locally supplied Ludii JAR at:

```text
modules/service/libs/Ludii-1.3.14.jar
```

The JAR is intentionally absent from source-only handoff archives. Restore it at the expected path before building.

From this directory:

```sh
./gradlew test
./gradlew :app:installDist
```

The application distribution is generated under `modules/app/build/install/ludii-service/`.

## Source transfer

Both game operations accept `contentOfSource`, the exact `.lud` text held by Rust. Kotlin materializes it verbatim into an isolated temporary `.lud` file for Ludii's file-based loader and removes the temporary directory after the operation. The current contract does not transfer adjacent external assets; source descriptions that depend on relative image/resource files need a future managed asset-transfer contract.

## Runtime I/O

stdout is reserved exclusively for Content-Length-framed JSON-RPC. Startup logs and Ludii diagnostics are written to stderr. The executable entry point remains `com.gabdumal.volvelle.app.MainKt`, matching the Rust launcher.
