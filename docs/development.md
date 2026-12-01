# Development guide

The repository contains two cooperating projects: the Tauri desktop client in `client/` and the Kotlin Ludii sidecar in `ludii-service/`.

## Prerequisites

| Tool or dependency | Requirement in this repository | Why it is needed |
|---|---|---|
| Node.js | `package.json` allows `^22.18.0`, `^24.11.0`, or `>=26.0.0` | Vite Plus and frontend tooling |
| pnpm | `pnpm@12.23.0` from `client/package.json` | Frontend package manager |
| Rust | Stable toolchain (`client/src-tauri/rust-toolchain.toml`) | Tauri and domain backend |
| Java/JDK | Java 25 or newer | Kotlin build, and runtime for the sidecar |
| Ludii | `Ludii-1.3.14.jar` at `ludii-service/modules/service/libs/Ludii-1.3.14.jar` | Required file dependency for `:service` and runtime compilation |
| Tauri platform prerequisites | The prerequisites for Tauri 2 on the host OS | Native desktop build and runtime |

The Ludii JAR is not included in the source-only archive. Restore the exact project dependency at the path above. The Gradle build intentionally fails with a clear error when it is absent; this dependency is not optional for the Kotlin service.

The Kotlin Gradle build declares a Java 25 toolchain. The Rust launcher independently checks the installed `java` executable at application startup and requires major version 25 or newer. It checks `JAVA_HOME` first, then `PATH`; on macOS it also checks `/usr/bin/java`.

## Run the desktop application

From the client directory:

```sh
cd client
corepack enable
pnpm install
pnpm tauri dev
```

The Tauri development command runs the configured `beforeDevCommand` in `client/src-tauri/tauri.conf.json`. That command:

1. Runs `./prepare-ludii-service.sh` to build and stage the Kotlin runtime distribution.
2. Runs the Rust `export_bindings` binary to regenerate Specta TypeScript bindings.
3. Starts the Vite development server with `pnpm dev`.

For a packaged desktop build, use:

```sh
pnpm tauri build
```

Tauri's `beforeBuildCommand` performs the same service-staging and binding-export steps before the frontend build.

`pnpm dev` by itself starts only the frontend development server. It does not build/start the Ludii sidecar and does not export Specta bindings. It is useful for frontend-only work, but it is not the complete desktop workflow.

## Checks and tests

### Frontend

Run from `client/`:

```sh
pnpm check
pnpm test
pnpm build
```

- `pnpm check` runs Vite Plus checks and the filename convention check.
- `pnpm test` runs the frontend tests under `client/src/`.
- `pnpm build` runs the frontend build/check path; it is not a substitute for `pnpm tauri build`.

### Rust/Tauri backend

Run from `client/src-tauri/`:

```sh
cargo fmt --check
cargo test
cargo check
```

The Rust tests include domain, catalogue generation, persistence, database-schema, Tauri command-related coverage, and simulation coordinator tests. The coordinator tests use an injectable worker to verify sequential trial persistence, Pause/Resume, Stop, Cancel, worker startup/execution/transport failures, and restart recovery (including recovery of an in-progress cancellation). The JSON-RPC integration module also tests the camelCase request/response wire contract and the blocking-pool bridge. These tests do not replace a full Tauri command → real JVM process → SQLite restart acceptance run.

### Kotlin sidecar and simulation worker

Run from `ludii-service/`:

```sh
./gradlew ktlintCheck detekt test
./gradlew :app:installDist
```

`test` runs the Kotlin transport and service tests, including Ludii integration tests that load the fixture games under `modules/service/src/test/resources/games/`. The app-module test also starts the packaged `SimulationWorkerMainKt` in a separate JVM process, sends Content-Length JSON-RPC `ping` and `simulation.executeTrial` requests, and asserts that one real Tic-Tac-Toe trial returns its structured result. This is the process-boundary acceptance test; it is distinct from the executor's direct unit/integration tests.

The local Ludii JAR and Java 25 toolchain are required. The `installDist` task builds the runtime JAR distribution consumed by the Tauri staging script. `client/prepare-ludii-service.sh` verifies that the staged distribution contains both `MainKt` and `SimulationWorkerMainKt` before copying its libraries into Tauri resources.

The build also applies ktlint and detekt to the Kotlin modules; use the corresponding Gradle verification tasks when making Kotlin changes.

## Variant data source in frontend development

variant API mocks are opt-in. They are enabled only when both conditions are true:

- Vite mode is `development`.
- `VITE_VARIANTS_DATA_SOURCE=mock` is set.

For example, create `client/.env.development.local` with:

```dotenv
VITE_VARIANTS_DATA_SOURCE=mock
```

With the variable unset or set to `tauri`, the variant API calls the generated Tauri commands. The mock implementation is not used in test or production mode. This differs from an older feature note that described mocks as the development default.

## Cartero request collection

The HTTP request definitions under `client/requests/` use `SERVER_URL` and `ORIGIN_URL`. Copy `client/requests/.env.example` to `client/requests/.env`, set both values for the local request environment, and keep `.env` out of version control. The included `ludii_ping.cartero` file is a ping request template; it is not the app's internal Rust-to-Kotlin JSON-RPC transport.

## Generated files

Do not hand-edit `client/src/shared/api/generated/`. Change the Rust command/DTO/rule/name/error contracts and regenerate the TypeScript bindings:

```sh
cd client
cargo run --manifest-path src-tauri/Cargo.toml --bin export_bindings
```

The Tauri `dev` and `build` workflows already run this command before starting/building the frontend.

## SQLite development data

The application database is `volvelle.sqlite3` in Tauri's application-data directory. SQLite also uses `-wal` and `-shm` sidecar files while WAL journaling is active.

The repository starts from `0001_initial_schema.sql` and adds simulation/trial persistence in `0002_simulations.sql`. During development, an existing database created from a different experimental schema may not be upgraded by that baseline. For disposable local data only, close the application and remove the database plus its WAL/SHM sidecars so the migrations can create a fresh database. For any retained or user data, add a forward migration instead of deleting the database or rewriting an already released migration.
