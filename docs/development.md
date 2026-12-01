# Development guide

Paths are relative to the repository root unless a command says otherwise.

## Prerequisites

| Tool | Requirement |
|---|---|
| Node.js | `^22.18.0`, `^24.11.0`, or `>=26.0.0` |
| pnpm | `12.23.0` (declared in `client/package.json`) |
| Rust | Stable toolchain from `client/src-tauri/rust-toolchain.toml` |
| Java | JDK 25 or newer |
| Ludii | `Ludii-1.3.14.jar` at `ludii-service/modules/service/libs/` |
| Native tools | Tauri 2 prerequisites for the host OS |

The Ludii JAR is a local dependency and is not included in source archives. Restore it at `ludii-service/modules/service/libs/Ludii-1.3.14.jar` before building or testing the Kotlin service. Java 25 is required by Gradle and checked by the Rust launcher (`JAVA_HOME` first, then `PATH`).

## Run the desktop application

```sh
cd client
corepack enable
pnpm install
pnpm tauri dev
```

The Tauri `beforeDevCommand` stages the Kotlin runtime distribution with `prepare-ludii-service.sh`, exports Rust/Specta bindings, then starts Vite. `pnpm dev` starts only the frontend server. To build a desktop package, run `pnpm tauri build`.

## Checks and tests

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
./gradlew :sidecar:installDist :simulation-worker:installDist
```

The Kotlin build has five Gradle modules: `:transport` (production RPC contracts), `:service` (production Ludii integration), `:diagnostics` (Phase 0 probes and diagnostic tests only), `:sidecar` (the long-lived sidecar), and `:simulation-worker` (the dedicated trial worker). The Kotlin tests include fixture-based Ludii executor tests and a simulation-worker test that starts the packaged `com.gabdumal.volvelle.simulation.worker.MainKt` in a separate JVM and sends real Content-Length JSON-RPC requests. Rust tests cover domain rules, persistence, coordinator lifecycle, process/transport failure handling, and wire serialization. Unit and integration tests do not replace the full desktop acceptance flow.

The completed Phase 2 acceptance flow verified a real trial through Tauri and the worker, retrieval after normal restart, recovery after worker termination, RPC timeout propagation, and recovery after abrupt Tauri application termination. On abrupt application termination, the database correctly marks the active trial failed and pending trials skipped. The dedicated worker was gone by the post-restart process check; it briefly survived as a reparented process immediately after the Tauri process was killed.

## Generated bindings and packaging

After changing Rust Tauri DTOs, run the Specta exporter from `client/`:

```sh
cargo run --manifest-path src-tauri/Cargo.toml --bin export_bindings
```

Stage the Kotlin distribution with:

```sh
./prepare-ludii-service.sh
```

The sidecar and worker are built as independent Gradle application distributions:
- `:sidecar:installDist` produces `ludii-service/modules/sidecar/build/install/ludii-sidecar/`.
- `:simulation-worker:installDist` produces `ludii-service/modules/simulation-worker/build/install/ludii-simulation-worker/`.

`prepare-ludii-service.sh` stages them separately under `client/src-tauri/resources/ludii-service/sidecar/lib/` and `client/src-tauri/resources/ludii-service/simulation-worker/lib/`. Rust launches each process from its matching classpath. Do not merge the distributions or assume both entry points share one application JAR. Do not commit generated runtime JARs or the local Ludii dependency to source-only archives.

## Local SQLite data

The application database is `volvelle.sqlite3` in Tauri's application-data directory. Its schema is organized into three SQLx migrations in `client/src-tauri/migrations/`:

1. `001_projects_and_prototypes.sql`
2. `002_variants.sql`
3. `003_simulations.sql`

During active development, these files define the current schema rather than a supported upgrade path. When a schema or persisted JSON contract change makes an existing local database incompatible, close the application and delete `volvelle.sqlite3`; startup creates a fresh database from the three migrations. After the first public release, treat applied migrations as immutable and add forward-only migrations.

## Engineering conventions

### Language and names

- Entity names are ordinary nouns in prose: write “a variant” mid-sentence and “A variant” at the beginning of a sentence. Do not capitalize a noun specially because it names a domain entity.
- Code symbols retain language casing: Rust/Kotlin types use PascalCase; Rust fields/functions use `snake_case`; Kotlin/TypeScript fields and functions use `camelCase`; TypeScript components/types use PascalCase; filenames use kebab-case.
- Prefer noun-first relationship names: `[noun][of/to/from/with/etc.][noun]`. Examples: `nameOfGame`, `countOfPlayers`, `slotOfAgent`, `indexOfDeclaration`, `totalThinkingTimeInMilliseconds`. Use the same semantic name at every boundary.
- Use `count` for quantities and `number` for an individual player's index. Do not invent synonyms for the same concept across layers.
- User-facing sentences use sentence case. Keep product names and actual type/API symbols in their defined casing.

### Boundaries and composition

- Keep domain-specific logic in its feature. Promote code to `shared/` only when it has multiple real consumers or is a stable cross-feature primitive.
- Keep React components presentational. Feature API/query/mutation modules own server-state access; Rust owns authoritative validation, lifecycle, and persistence policy.
- Extract shared components when behavior is genuinely shared, including validation display, descriptions, counters, accessibility wiring, and error presentation. Keep feature-specific interactions in the feature.
- Prefer small composed components over components with many feature flags. Avoid abstractions that only hide a few unrelated lines.
- Reuse the shared data-table engine and form primitives; do not reimplement sorting, filtering, pagination, or field-state presentation per entity.
- Rust entities use `build(attributes)` for new values and `reconstitute(id, attributes)` for persisted identity. Keep constructor attributes in named structs rather than long positional argument lists.

### Contracts and persistence

- Rust is authoritative for Tauri DTOs and application rules. Kotlin DTOs mirror the JSON-RPC contract exactly. Frontend schemas and call sites must match the generated TypeScript API.
- Use one current wire name. Do not add deserialization aliases, alternate field names, or compatibility annotations. When a serialized field changes, update every producer, consumer, and test in the same change.
- Keep JSON boundaries strict: reject unknown fields and use one field name per concept. During active development, persisted JSON follows the current contract; reset the local database when a contract change invalidates old development records.
- Keep the active-development schema in the three ordered feature migrations listed above. Because the application is pre-release, update or restructure these migrations directly when the schema changes; developers reset local databases instead of maintaining upgrades for discarded development data. Once the schema is released to users, switch to append-only migrations.
- Generate files with their owning tool. Specta TypeScript bindings, route trees, and other generated artifacts must not become independent sources of truth. Regenerate after changing their source contracts.

### Tests and documentation

- Test behavior at the owning boundary: domain validation in Rust, JSON shape in contract tests, real worker framing in the simulation-worker process test, and user-visible behavior in frontend tests.
- Prefer fixtures and injectable boundaries over long sleeps, global state, or duplicated test implementations.
- Keep project documentation in the root README and the two canonical guides linked there. Keep implementation status current and distinguish implemented code from behavior verified by tests and acceptance runs.
