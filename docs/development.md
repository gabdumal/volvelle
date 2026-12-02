# Development guide

Paths are relative to the repository root unless a command says otherwise.

## Prerequisites

| Tool | Requirement |
| --- | --- |
| Node.js | `^22.18.0`, `^24.11.0`, or `>=26.0.0` |
| pnpm | `12.23.0` (declared in `client/package.json`) |
| Rust | Stable toolchain from `client/src-tauri/rust-toolchain.toml` |
| Java | JDK 25 or newer |
| Ludii | `Ludii-1.3.14.jar` at `ludii-service/modules/service/libs/` |
| Native tools | Tauri 2 prerequisites for the host OS |

The Ludii JAR is a local dependency and is not included in source archives. Restore it at `ludii-service/modules/service/libs/Ludii-1.3.14.jar` before building or testing the Kotlin service. Java 25 is required by Gradle and checked by the Rust launcher (`JAVA_HOME` first, then `PATH`). Do not modify the Ludii JAR; implement integration behavior around its public APIs.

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

The Kotlin build has five Gradle modules: `:transport` (production RPC contracts), `:service` (production Ludii integration), `:diagnostics` (diagnostic probes and tests only), `:sidecar` (the long-lived sidecar), and `:simulation-worker` (the one-trial worker executable). The packaged simulation-worker distribution is launched as independent JVM processes by the Rust worker pool; do not combine it with the sidecar distribution or assume both entry points share one application JAR. Rust starts processes lazily, health-checks them through `ping`, and reuses healthy processes across simulation boundaries.

The current repository uses a persistent FIFO simulation queue, one application-wide scheduler, a lazy reusable JVM worker pool, and a parallel trial dispatcher. Exactly one simulation owns the execution lease; its trials are dispatched concurrently to distinct worker processes up to pool capacity. The pool defaults to two processes and is configurable with `VOLVELLE_SIMULATION_WORKER_COUNT` (valid range: 1–8). Workers are health-checked before reuse, retired after transport failures or cancellation, and replaced on subsequent acquisition. The coordinator implements pause/drain/release, resume-to-tail, stop/drain/skip, simulation-scoped cancellation, fail-fast drain, startup recovery without automatic retry, and bounded scheduler joining during application shutdown. Lifecycle tests use fake workers and barriers; real process tests exercise separate JVM workers. See the [architecture and Simulation execution plan](architecture.md) for the authoritative behavior and acceptance criteria. Tests must preserve the distinction between concurrency and parallelism:

- **Concurrency tests** use injectable/fake workers and synchronization barriers to prove overlapping trial lifetimes, correct scheduling, atomic claims, lifecycle transitions, and failure recovery. Avoid tests whose only evidence is elapsed time or long sleeps.
- **Parallel execution tests** use multiple real JVM worker processes to prove that distinct trials can execute simultaneously in isolated processes.
- **Performance benchmarks** compare worker counts and measure throughput, CPU utilization, peak memory, startup, and replacement overhead. Passing a concurrency test does not establish a speedup.

Continue covering FIFO simulation activation, exclusive execution-lease acquisition, worker reuse across trials and simulations, out-of-order trial completion, worker replacement, pause/drain/requeue, stop, cancellation isolation, fail-fast behavior, late-response cancellation races, shutdown joining, and application restart during execution. The architecture document defines the acceptance criteria for each milestone.

## Generated bindings and packaging

After changing Rust Tauri DTOs, run the Specta exporter from `client/`:

```sh
cargo run --manifest-path src-tauri/Cargo.toml --bin export_bindings
```

Stage the Kotlin distribution with:

```sh
./prepare-ludii-service.sh
```

The sidecar and simulation worker are built as independent Gradle application distributions:

- `:sidecar:installDist` produces `ludii-service/modules/sidecar/build/install/ludii-sidecar/`.
- `:simulation-worker:installDist` produces `ludii-service/modules/simulation-worker/build/install/ludii-simulation-worker/`.

`prepare-ludii-service.sh` stages them separately under `client/src-tauri/resources/ludii-service/sidecar/lib/` and `client/src-tauri/resources/ludii-service/simulation-worker/lib/`. The worker pool starts up to the configured number of instances of the simulation-worker distribution, each with its own process and JSON-RPC peer. Set `VOLVELLE_SIMULATION_WORKER_COUNT` to an integer from 1 to 8; the default is 2. The trial dispatcher leases multiple processes concurrently for the active simulation and each process executes one trial at a time. Rust launches each process from its matching classpath. Do not commit generated runtime JARs or the local Ludii dependency to source-only archives.

## Local SQLite data

The application database is `volvelle.sqlite3` in Tauri's application-data directory. The active-development schema is defined by three SQLx migrations in `client/src-tauri/migrations/`:

1. `001_projects_and_prototypes.sql`
2. `002_variants.sql`
3. `003_simulations.sql`

The Simulation queue and parallel-trial redesign must update `003_simulations.sql` directly. Do not add a new migration for this redesign. The repository is pre-release, so these files define the current schema rather than a supported upgrade path. When a schema or persisted JSON contract change makes a local database incompatible, close the application and delete `volvelle.sqlite3`; startup creates a fresh database from the three migrations. Once the application is released publicly, treat applied migrations as immutable and add forward-only migrations.

Use short database write transactions for simulation lease changes and trial claims. Never hold a SQLite transaction open while a Kotlin worker executes a trial. The target schema must allow multiple running trials within one simulation while enforcing that no more than one simulation owns the global execution lease; see the architecture plan for the complete invariants.

## Engineering conventions

### Language and names

- Entity names are ordinary nouns in prose: write “a variant” mid-sentence and “A variant” at the beginning of a sentence. Do not capitalize a noun specially because it names a domain entity.
- Code symbols retain language casing: Rust/Kotlin types use PascalCase; Rust fields/functions use `snake_case`; Kotlin/TypeScript fields and functions use `camelCase`; TypeScript components/types use PascalCase; filenames use kebab-case.
- Prefer noun-first relationship names: `[noun][of/to/from/with/etc.][noun]`. Examples: `nameOfGame`, `countOfPlayers`, `slotOfAgent`, `indexOfDeclaration`, `totalThinkingTimeInMilliseconds`. Use the same semantic name at every boundary.
- Use `count` for quantities and `number` for an individual player's index. Do not invent synonyms for the same concept across layers.
- User-facing sentences use sentence case. Keep product names and actual type/API symbols in their defined casing.

### Boundaries and composition

- Keep domain-specific logic in its feature. Promote code to `shared/` only when it has multiple real consumers or is a stable cross-feature primitive.
- Keep React components presentational. Feature API/query/mutation modules own server-state access; Rust owns authoritative validation, lifecycle, scheduling, persistence, and execution policy.
- Extract shared components when behavior is genuinely shared, including validation display, descriptions, counters, accessibility wiring, and error presentation. Keep feature-specific interactions in the feature.
- Prefer small composed components over components with many feature flags. Avoid abstractions that only hide a few unrelated lines.
- Reuse the shared data-table engine and form primitives; do not reimplement sorting, filtering, pagination, or field-state presentation per entity.
- Rust entities use `build(attributes)` for new values and `reconstitute(id, attributes)` for persisted identity. Keep constructor attributes in named structs rather than long positional argument lists.

### Contracts and persistence

- Rust is authoritative for Tauri DTOs and application rules. Kotlin DTOs mirror the JSON-RPC contract exactly. Frontend schemas and call sites must match the generated TypeScript API.
- Use one current wire name. Do not add deserialization aliases, alternate field names, or compatibility annotations. When a serialized field changes, update every producer, consumer, generated artifact, and test in the same change.
- Keep JSON boundaries strict: reject unknown fields and use one field name per concept. During active development, persisted JSON follows the current contract; reset the local database when a contract change invalidates old development records.
- Do not modify the Ludii JAR. Keep the Kotlin worker boundary at one trial per request and isolate each worker process. Reuse worker processes, not mutable Ludii `Game`, `Context`, `Model`, or agent instances.
- A simulation has one immutable player-to-agent assignment per Ludii player position. Repeated algorithms are allowed in different positions but use distinct agent instances. Do not override the starting player or turn progression established by Ludii.
- Every simulation receives an internally generated master seed. The GUI does not accept a seed or promise deterministic replay. Trial child seeds must not depend on worker identity or scheduling order; uncontrolled randomness inside stock Ludii agents means exact reproducibility is not guaranteed.
- A repeated simulation configuration is a distinct experiment. Do not deduplicate simulations by configuration fingerprint or seed. Request idempotency for network retries is separate from intentional repeated creation.
- Generate files with their owning tool. Specta TypeScript bindings, route trees, and other generated artifacts must not become independent sources of truth. Regenerate after changing their source contracts.

### Tests and documentation

- Test behavior at the owning boundary: domain validation and scheduling in Rust, JSON shape in contract tests, real worker framing and isolation in Kotlin process tests, and user-visible behavior in frontend tests.
- Prefer fixtures, fake workers, barriers, and injectable boundaries over long sleeps, global state, or duplicated test implementations.
- Keep README focused on the project and documentation index. Keep architecture, current implementation status, target design, and the authoritative Simulation roadmap in `docs/architecture.md`. Keep environment setup, commands, schema workflow, and engineering conventions in this guide. Do not maintain a separate competing Simulation roadmap.
