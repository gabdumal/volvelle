# Development guide

## Prerequisites

| Tool | Requirement |
|---|---|
| Node.js | `^22.18.0`, `^24.11.0`, or `>=26.0.0` |
| pnpm | `12.23.0` (declared in `client/package.json`) |
| Rust | Stable toolchain from `client/src-tauri/rust-toolchain.toml` |
| Java | JDK 25 or newer |
| Ludii | `Ludii-1.3.14.jar` at `ludii-service/modules/service/libs/` |
| Native tools | Tauri 2 prerequisites for the host OS |

The Ludii JAR is a local dependency and is not included in source archives. Restore it as `ludii-service/modules/service/libs/Ludii-1.3.14.jar` before building or testing the Kotlin service. Java 25 is required by Gradle and checked by the Rust launcher (`JAVA_HOME` first, then `PATH`).

## Run the desktop application

```sh
cd client
corepack enable
pnpm install
pnpm tauri dev
```

The Tauri `beforeDevCommand` stages the Kotlin runtime distribution with `prepare-ludii-service.sh`, exports Rust/Specta bindings, then starts Vite. `pnpm dev` starts only the frontend server. For a desktop package, run `pnpm tauri build`.

## Checks

Frontend, from `client/`:

```sh
pnpm check
pnpm test
pnpm build
```

Rust, from `client/src-tauri/`:

```sh
cargo fmt --check
cargo clippy --all-targets
cargo test
cargo check
```

Kotlin, from `ludii-service/`:

```sh
./gradlew ktlintCheck detekt test
./gradlew :app:installDist
```

The Kotlin tests include fixture-based Ludii executor tests and an app-module test that starts the packaged `SimulationWorkerMainKt` in a separate JVM and sends real Content-Length JSON-RPC requests. Rust tests cover domain rules, persistence, coordinator lifecycle, process/transport failure handling, and wire serialization. These do not replace the final Tauri-command-to-real-worker-to-SQLite restart acceptance run.

## Generated bindings and packaging

Run the Specta exporter from `client/` after changing Rust Tauri DTOs:

```sh
cargo run --manifest-path src-tauri/Cargo.toml --bin export_bindings
```

Stage the Kotlin distribution with:

```sh
./prepare-ludii-service.sh
```

The distribution is built from Gradle's `:app:installDist` output under `ludii-service/modules/app/build/install/ludii-service/`, then copied into `client/src-tauri/resources/ludii-service/lib/`. Both `MainKt` and `SimulationWorkerMainKt` must be present. Do not commit generated runtime JARs or the local Ludii dependency to source-only archives.

## Local SQLite data

The application database is `volvelle.sqlite3` in Tauri's application-data directory. Its schema is organized into three SQLx migrations in `client/src-tauri/migrations/`: `001_projects_and_prototypes.sql`, `002_variants.sql`, and `003_simulations.sql`. During active development, these files define the current schema rather than a supported upgrade path. When a schema or persisted JSON contract change makes an existing local database incompatible, close the application and delete `volvelle.sqlite3`; startup creates a fresh database from the three migrations. After the first public release, treat applied migrations as immutable and add forward-only migrations.
