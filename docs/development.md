# Development guide

Commands are shown relative to the repository root unless a section explicitly changes directory.

## Prerequisites

| Tool | Requirement | Source of truth |
| --- | --- | --- |
| Node.js | `^22.18.0`, `^24.11.0`, or `>=26.0.0` | `client/package.json` |
| pnpm | `12.25.1` | `client/package.json` (`packageManager`) |
| Rust | Stable toolchain | `client/src-tauri/rust-toolchain.toml` |
| Java | JDK 25 or newer, including `java` and `jar` | `ludii-service/build.gradle.kts`, `client/prepare-ludii-service.sh` |
| Gradle | Wrapper-managed Gradle 9.6.1 | `ludii-service/gradle/wrapper/gradle-wrapper.properties` |
| Ludii | `Ludii-1.3.14.jar` | `ludii-service/modules/service/libs/` |
| Native libraries | Tauri 2 prerequisites for the host OS | Tauri platform requirements |

The Ludii JAR is a local dependency and is not included in source archives. Restore it at:

```text
ludii-service/modules/service/libs/Ludii-1.3.14.jar
```

The service build and packaging script fail when this file is missing. Java is resolved from `JAVA_HOME` first and then `PATH`. Do not modify the Ludii JAR; implement integration behavior around its public APIs.

## Install dependencies

```sh
cd client
corepack enable
pnpm install
```

Use the Node.js and pnpm versions above. `pnpm install` installs the frontend, Tauri CLI, Vite Plus, and frontend test tooling.

## Run the desktop application

From `client/`:

```sh
pnpm tauri dev
```

The Tauri `beforeDevCommand` performs the full development preparation sequence:

1. `prepare-ludii-service.sh` builds the Kotlin sidecar and simulation-worker distributions and stages their runtime libraries under `src-tauri/resources/ludii-service/`.
2. The Rust `export_bindings` binary regenerates Specta TypeScript API bindings.
3. `pnpm dev` starts the Vite Plus development server.
4. Tauri starts the native application and Rust backend.

`pnpm dev` by itself starts only the frontend development server. It does not start the Tauri application, Rust commands, or Ludii processes. Use it only when working on the browser frontend in isolation.

To build a desktop package, run from `client/`:

```sh
pnpm tauri build
```

The Tauri `beforeBuildCommand` stages the Kotlin distributions, regenerates API bindings, checks/builds the frontend, and then packages the app resources.

## Checks and tests

### Frontend

Run from `client/`:

```sh
pnpm check
pnpm check:fix
pnpm test
pnpm build
```

- `pnpm check` runs Vite Plus checks and the filename rules in `config/oxlint.filename.config.ts`.
- `pnpm check:fix` runs Vite Plus with automatic fixes, then checks filenames.
- `pnpm test` runs the Vite Plus test runner.
- `pnpm build` runs the non-formatting/non-linting Vite Plus checks and builds the frontend.

### Rust and Tauri

Run from `client/src-tauri/`:

```sh
cargo fmt --check
cargo clippy --all-targets --all-features -- -D warnings
cargo test
cargo check
```

The Rust toolchain is selected by `rust-toolchain.toml`. Rust owns application rules, Tauri commands, SQLite persistence and migrations, the global simulation scheduler, lifecycle coordination, and JVM process supervision.

### Kotlin and Ludii

Run from `ludii-service/`:

```sh
./gradlew ktlintCheck detekt test
```

To apply Kotlin formatting fixes, run:

```sh
./gradlew ktlintFormat
```

The Gradle build has five modules:

| Module | Responsibility |
| --- | --- |
| `:transport` | Production JSON-RPC interfaces and DTO contracts |
| `:service` | Ludii source loading, inspection, compilation, agent discovery/inspection, and trial execution implementation |
| `:diagnostics` | Diagnostic probes and tests; not a production application distribution |
| `:sidecar` | Long-lived production process for game inspection/compilation and agent discovery |
| `:simulation-worker` | Independent one-trial worker executable, launched as reusable JVM processes by Rust |

Build the two production distributions with:

```sh
./gradlew :sidecar:installDist :simulation-worker:installDist
```

The sidecar and simulation worker are separate distributions and entry points. Do not combine them into one assumed application JAR. The worker pool starts multiple instances of the simulation-worker distribution; every process has its own JSON-RPC peer and executes at most one trial at a time.

## Simulation execution configuration

The Rust worker pool is lazy, reusable, and bounded. Its default capacity is two processes. Configure it with:

```sh
VOLVELLE_SIMULATION_WORKER_COUNT=4 pnpm tauri dev
```

The accepted range is 1–8; invalid values are logged and fall back to the default of 2. The setting applies to the application-wide pool, not to an individual simulation. Each trial uses one worker process, and multiple trials from the one active simulation can be dispatched concurrently up to pool capacity.

The application has two separate JVM process roles:

- **Sidecar:** starts lazily for game inspection, compilation, agent discovery, and selected-agent configuration inspection. Launching the application alone does not start it.
- **Simulation workers:** start lazily when the scheduler has an active simulation with pending trials. Healthy workers are reused across trials and simulations; unhealthy or force-cancelled workers are retired and replaced on a later acquisition.

The sidecar's blocking JSON-RPC waits are moved to the Tauri blocking pool so the asynchronous runtime can continue processing the sidecar's stdout responses. Do not replace these calls with synchronous waits directly on an async executor thread.

The global scheduler allows exactly one simulation to own the SQLite execution lease at a time. Trials of that simulation can overlap on separate workers. See [Architecture](architecture.md) for FIFO, pause/resume, stop/cancel, failure, recovery, and shutdown semantics.

## Generated bindings and routes

Rust Tauri DTOs and commands are the source of truth for generated TypeScript API bindings. After changing a Tauri DTO or command, run from `client/`:

```sh
cargo run --manifest-path src-tauri/Cargo.toml --bin export_bindings
```

The generated modules are written under `client/src/shared/api/generated/`. Do not hand-edit those files; change the Rust source and regenerate.

TanStack Router generates `client/src/routeTree.gen.ts` from `client/src/routes/`. Do not edit the generated route tree by hand. Add or change route files, then allow the router plugin to regenerate the tree during development/build.

`prepare-ludii-service.sh` stages the separately built production distributions under:

```text
client/src-tauri/resources/ludii-service/sidecar/lib/
client/src-tauri/resources/ludii-service/simulation-worker/lib/
```

These are build resources, not source-of-truth files. Do not commit generated runtime distributions or the local Ludii dependency to source-only archives.

## Local SQLite data and migrations

The application database is `volvelle.sqlite3` in Tauri's platform-specific application-data directory. SQLx applies the ordered migrations in `client/src-tauri/migrations/` at startup:

1. `001_projects_and_prototypes.sql` — projects and immutable source prototypes.
2. `002_variants.sql` — variant catalogues, compiled variants, provenance, diagnostics, and activation.
3. `003_simulations.sql` — simulation snapshots, trials, FIFO queue ordering, execution lease, worker ownership, and lifecycle constraints.
4. `004_simulation_deletion.sql` — terminal-state deletion guard and cascading deletion of a simulation's trial history, while preventing standalone trial deletion.

Treat committed/applied migrations as immutable. Schema changes should be added as a new forward migration (for example, `005_description_of_change.sql`), with corresponding persistence, constraint, and migration tests. Do not edit `003_simulations.sql` to make a later change fit the current schema.

The database uses SQLite foreign keys and WAL mode. The connection pool configures a busy timeout and disables `trusted_schema` for every connection. Keep write transactions short, especially for queue/lease changes and trial claims. Never hold a SQLite transaction while a Kotlin worker executes a trial.

Only delete the local database when intentionally discarding local development data or recovering from an incompatible development state. Close the application first; deleting the database permanently removes local projects, prototypes, variants, simulations, and trial history. Normal schema evolution must use migrations, not database resets.

## Engineering conventions

### Language and names

- Entity names are ordinary nouns in prose: write “a variant” mid-sentence and “A variant” at the beginning of a sentence. Do not capitalize a noun specially because it names a domain entity.
- Rust/Kotlin types use PascalCase; Rust fields/functions use `snake_case`; Kotlin/TypeScript fields and functions use `camelCase`; TypeScript components/types use PascalCase; filenames use kebab-case.
- Prefer noun-first relationship names: `[noun][of/to/from/with/etc.][noun]`. Examples: `nameOfGame`, `countOfPlayers`, `slotOfAgent`, `indexOfDeclaration`, and `totalThinkingTimeInMilliseconds`. Use the same semantic name at each boundary.
- Use `count` for quantities and `number` for an individual player's index.
- User-facing sentences use sentence case. Keep product names and actual type/API symbols in their defined casing.

### Boundaries and composition

- Keep domain-specific logic in its feature. Promote code to `shared/` only when it has multiple real consumers or is a stable cross-feature primitive.
- Feature `data-access/` modules own frontend API adapters, query definitions, mutations, and response schemas; Rust owns authoritative validation, lifecycle, scheduling, persistence, and execution policy.
- Use the shared entity-form infrastructure (`useFormForEntity`, `form.FormForEntity`, `FormForEntityLayout`, shared fields and actions) for standard create/edit behavior. A `PageFor...` component owns its `Page`, title, and breadcrumbs, and composes the corresponding `FormOf...` component as page content. Forms own fields, validation, and form state; page components own mutations and navigation. Keep domain-specific discovery and pre-form states in the feature and route boundary. The shared form layout owns the single outer `FieldGroup`; feature forms should compose semantic `FieldSet`/`FieldLegend` groups without adding redundant nested groups.
- `useFormForEntity` accepts the submitted entity/result type independently of its shape. Supply `getNameOfRecord` to produce the display label used in success and navigation feedback; this supports nullable/optional names such as unnamed variants. `getServerFieldError` is optional when an API does not expose field-specific errors.
- Variant activation drafts belong to `features/variants/hooks/use-variant-activation-draft.ts`. Keep the `ProviderOfVariantWorkspaceState` above the Prototype tab outlet: moving draft state into the management panel or tab content would discard changes when that content unmounts. The hook owns derived counts/update requests and the individual, filtered-bulk, discard, and saved-catalogue transitions; the panel owns the mutation lifecycle and feedback.
- Keep `TableOfVariants` specific to variant behavior. Stable origin/status filter choices stay inside the table; use the filtered-activation callback for Include/Hide filtered, the static footer slot for post-table management feedback/actions, and the results renderer only when a view has a genuinely different summary.
- `loadEntityOfRoute` returns the successfully loaded entity data. Use that return value for route relationship validation rather than immediately querying the same key again. Project and Prototype parent routes may explicitly return `null` when they intentionally do not expose loader data.
- Reuse the shared DataTable engine for sorting, filtering, pagination, and responsive row presentation.
- Prefer small composed components over components with many feature flags. Avoid abstractions that only hide a few unrelated lines. Keep feature folders responsibility-oriented (`data-access/`, `model/`, `forms/`, `pages/`, `tables/`, and `views/`) rather than collecting unrelated React components in generic `components/` folders. Keep imports direct to their defining modules instead of adding barrel `index.ts` files for convenience.
- Use `stateOfQuery` from `shared/query/state-of-query.ts` to interpret query lifecycle consistently. `loading` means the initial request is active; `error` means no data is available; `data` means usable data exists and may also carry a refresh error; `idle` means the query is not currently fetching and has no data. Keep skeleton, retry, stale-data warning, and empty-result decisions in the owning page or section.
- Keep React components named for their role: `PageFor...` for route screens, `FormOf...` for form composition, `TableOf...` for feature collection tables, `SectionOf...` for page sections, `...State` for content states, and `SkeletonOf...` for layout-specific placeholders. Keep hook names `use...`, prop interfaces `PropsOf...`, and source filenames kebab-case. Avoid vague `Wrapper`, `Base`, or `Container` names unless the component actually provides that structural contract.
- Keep only meaningful wrappers. Feature-configured tables, route adapters, and reusable layout compositions are valid boundaries; components that only forward props or duplicate a one-use inner render component should be inlined.
- Run `pnpm check:architecture` when changing imports or folder ownership. It is also included in `pnpm check` and `pnpm check:fix` alongside lint/type checks and filename validation.
- Keep `client/src/shared/components/ui/` close to its upstream shadcn implementations. Do not customize or refactor those primitive files for application-specific needs; compose them from feature/shared application components instead.
- Keep route-level required data loading in TanStack Router loaders. Use TanStack Query for cache ownership and secondary data dependencies; do not render a duplicate form just to represent a loading state.
- Keep prototype-specific preferences, `.lud` file handling and prototype detail content inside `features/prototypes/`. The prototype tab URL search parameter is authoritative; local storage only seeds the initial tab when the URL omits it.
- Keep simulation orchestration inside `features/simulations/hooks/`: `useAgentConfigurationsForAssignments` owns selected-agent inspection by player position; `useSimulationQueueViewModel` owns queue query/view-model state; and `useSimulationDetails` owns summary/trial polling, lifecycle mutations, and the final refresh after terminal transition. The simulation-create route loader returns required compatible-agent discovery data, and its route component renders the no-compatible-agent page before mounting the form.
- Keep the global queue and queue-status queries polling every second while idle. This is deliberate cross-window/process freshness: a different application window or process can enqueue or advance simulations without invalidating this window's local React Query cache.
- Keep asynchronous file-read identity/cancellation protection with the feature-local file input component or a feature-local hook. Test successful reads, unsupported file types, read failures, clear behavior and stale completion after unmount.
- Record approved frontend cleanup and decomposition work in the repository-root [Frontend refactoring plan](../FRONTEND_REFACTORING_PLAN.md). Update its phase status and progress log in the same patch as each completed refactoring step.
- Rust entities use `build(attributes)` for new values and `reconstitute(id, attributes)` for persisted identity. Keep constructor attributes in named structs rather than long positional argument lists.

### Contracts and persistence

- Rust is authoritative for Tauri DTOs and application rules. Kotlin DTOs mirror the JSON-RPC contract exactly. Frontend schemas and call sites must match generated TypeScript APIs.
- Use one current wire name. Do not add deserialization aliases, alternate field names, or compatibility annotations. When a serialized field changes, update every producer, consumer, generated artifact, and test in the same change.
- Keep JSON boundaries strict: reject unknown fields and use one field name per concept. Treat migrations as the source of truth for persisted SQLite shape.
- Do not modify the Ludii JAR. Keep the Kotlin worker boundary at one trial per request and isolate each worker process. Reuse worker processes, not mutable Ludii `Game`, `Context`, `Model`, or agent instances.
- A simulation has one immutable player-to-agent assignment per Ludii player position. Repeated algorithms are allowed in different positions but use distinct agent instances. Do not override Ludii's starting player or turn progression.
- Every simulation receives an internally generated master seed. The GUI does not accept a seed or promise deterministic replay. Trial child seeds must not depend on worker identity or scheduling order; uncontrolled randomness inside stock Ludii agents means exact reproducibility is not guaranteed.
- A repeated simulation configuration is a distinct experiment. Do not deduplicate simulations by configuration fingerprint or seed. Request idempotency for retries is separate from intentional repeated creation.

### Tests

- Test behavior at the owning boundary: domain validation and scheduling in Rust, JSON shape in contract tests, real worker framing/isolation in Kotlin process tests, and user-visible behavior in frontend tests.
- Prefer fixtures, fake workers, barriers, and injectable boundaries over long sleeps, global state, or duplicated test implementations.
- Keep concurrency tests distinct from parallel-execution tests. Fake-worker barriers prove overlapping lifetimes and scheduler behavior; separate real JVM worker processes prove the process boundary. Benchmarks, not concurrency tests, are required to establish throughput or speedup.
