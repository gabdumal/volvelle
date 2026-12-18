# Development guide

Commands are shown relative to the repository root unless a section explicitly changes directory.

## Prerequisites

| Tool | Requirement | Source of truth |
| --- | --- | --- |
| Node.js | `^22.18.0`, `^24.11.0`, or `>=26.0.0` | `client/package.json` |
| pnpm | Version in `client/package.json` | `packageManager` |
| Rust | Stable toolchain (1.94 or newer; required by the Tauri single-instance and dialog plugins) | `client/src-tauri/rust-toolchain.toml` |
| Java | JDK 25 or newer, including `java` and `jar` | `ludii-service/build.gradle.kts` |
| Gradle | Wrapper-managed version | `ludii-service/gradle/wrapper/gradle-wrapper.properties` |
| Ludii | `Ludii-1.3.14.jar` | `ludii-service/ludii-worker/libs/` |
| Native libraries | Tauri 2 prerequisites for the host OS | Tauri platform requirements |

The compiled Ludii JAR is a local build dependency and is not included in the source archive. Restore it at:

```text
ludii-service/ludii-worker/libs/Ludii-1.3.14.jar
```

The Kotlin worker build and packaging script fail when this file is missing. The matching Ludii source JAR is optional and is not consumed by the build. Do not modify the compiled Ludii JAR; implement integration behavior around its public APIs.

## Install frontend dependencies

```sh
cd client
corepack enable
pnpm install
```

Use a Node and pnpm version supported by `client/package.json`.

## Run the desktop application

From `client/`:

```sh
pnpm tauri dev
```

Tauri's `beforeDevCommand` prepares the Kotlin `:ludii-worker` distribution, regenerates Rust-owned Specta TypeScript bindings, and starts the frontend development server before launching the desktop application.

`pnpm dev` starts only the frontend. It does not start Tauri commands, Rust persistence, or the Ludii worker.

On first launch, the desktop app acquires single-instance ownership and creates a new `volvelle-v1/` directory under Tauri's application-data directory. It stores `workspace.sqlite3`, `simulation-runs.sqlite3`, and machine settings there, and applies the two independent SQLx migrations. A second launch focuses the existing window. The previous `volvelle.sqlite3` database and old settings remain untouched as a reference; this incompatible redesign does not automatically import or migrate old data.

The Settings page can create a backup in a user-selected parent directory or restore a selected backup folder. Keep backups outside Volvelle's `volvelle-v1/` application-data directory; that directory is replaced during restoration. Backups are not encrypted. The self-contained folder records the applied SQLx migration IDs (the initial v1 migration in each database) and SHA-256 hashes for accidental-corruption detection; it does not introduce a separate schema or API versioning layer. Restore stages and validates the folder, then restarts Volvelle so the databases can be replaced before SQLite connections are opened. A backup from a different database schema is rejected; restore does not migrate data.

To build a desktop package, run from `client/`:

```sh
pnpm tauri build
```

The preparation script builds and stages the single Kotlin worker distribution and regenerates the Tauri API bindings before packaging.

## Tauri API contracts and generated bindings

Rust command declarations are authoritative. Tauri Specta generates the TypeScript transport bindings. Feature API adapters should call those generated functions rather than invoking Tauri commands by string name. Runtime registration and per-feature binding exports share the same feature-group command declarations in `app/setup.rs`; keep each command listed once. Change the Rust command/DTO source first, then regenerate bindings from `client/`:

```sh
cargo run --manifest-path src-tauri/Cargo.toml --bin export_bindings
```

Review generated changes and commit them when the contract changes. Do not hand-edit generated files or silence an exporter error. Specta does not represent wide Rust integer types as JavaScript numbers without precision loss; use fixed-width supported counts or decimal strings where exact 64-bit precision is required.

## Kotlin worker

The Kotlin project contains a single production module:

```sh
cd ludii-service
./gradlew ktlintFormat ktlintCheck detekt
./gradlew test
```

The Gradle application is `:ludii-worker`; its installed distribution is under `ludii-worker/build/install/ludii-worker/`. The worker uses JSON-RPC over stdio and the JDK `CompletableFuture` API. Rust remains the authority for scheduling and concurrency admission.

## Full checks

See [Testing](testing-and-performance.md) for product test scope and commands. Run the configured formatting, lint, type-check, and tests without disabling or weakening rules. State clearly when a check could not run because a required toolchain or local Ludii dependency was unavailable.
