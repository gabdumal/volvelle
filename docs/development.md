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

- `pnpm check` runs Vite Plus checks, then the filename rules in `config/oxlint.filename.config.ts`.
- `pnpm check:fix` runs Vite Plus with automatic fixes, then checks filenames. Fix any remaining issues reported by the command; automatic fixes do not guarantee that every lint or type error can be resolved.
- `pnpm check:filenames` runs the filename rules separately.
- `pnpm test` runs the Vite Plus test runner.
- `pnpm test:watch` runs the Vite Plus test runner in watch mode.
- `pnpm build` runs the non-formatting/non-linting Vite Plus checks and builds the frontend.

The frontend checks do not include a custom dependency-graph/architecture checker. Feature and shared-module boundaries described below are project conventions and should be reviewed when moving files or adding imports.

### Frontend development override scenarios

The frontend has one named-scenario configuration for both TanStack Router and TanStack Query. It is initialized before React mounts, and the default `normal` scenario leaves all route and query behavior connected to the real application/backend.

The tracked reference catalogue is `client/src/app/composition/scenarios-example.ts`. To create a private local selection, copy it from the repository root:

```sh
cp client/src/app/composition/scenarios-example.ts client/src/app/composition/scenarios.local.ts
```

Edit `activeScenario` in the local copy. `client/.gitignore` excludes this file. The local file is a complete replacement for the reference configuration, not an overlay: retain the fixture imports and scenario entries you want to use. When the local file is absent, the application uses the tracked reference catalogue.

Scenario initialization, local configuration loading, and devtools are dynamically imported only when `import.meta.env.DEV` is true. The route and query adapters also put their scenario implementation behind that compile-time flag: production route loaders call the normal resource loaders, and production query functions execute their real query functions directly. Scenario registry/runtime modules and feature fixtures are therefore not reachable from the production application entry point. Production does not register extra testing URLs; the route scenario registry only names ordinary application route IDs.

The Vite production build includes an assertion plugin that inspects emitted chunk modules and fails the build if scenario composition/runtime modules, feature development fixtures, development route/query adapters, the dev-invoke API, or TanStack devtools appear in the bundle. The Rust Tauri setup likewise registers the dev-invoke plugin only with `cfg(debug_assertions)`. This is the regression guard for the production isolation requirement; do not remove it when refactoring the development scenario system.

#### Route scenarios

The route registry is derived from TanStack Router's generated route tree and is exhaustive at compile time. The reference catalogue includes full-route presets, so the selected state applies to whichever registered route is navigated to:

- `routes:all-pending` keeps foreground navigation pending until Router aborts it.
- `routes:all-errors` throws an unexpected route error.
- `routes:all-not-found` uses TanStack Router's not-found control flow.
- `routes:all-not-loaded` simulates the recognized resource-loading/transport error.
- `settings:pending` is a focused example for the settings route.

Route overrides are applied only during foreground navigation. Speculative Router preloads intentionally skip them. A route's ordinary loader still performs its real resource work when no override is configured.

#### Query scenarios

The query registry contains 13 logical query families. Every registered family has a response DTO type, a Zod response schema, and an entry in the global pending, error, and success presets:

- `queries:all-pending`
- `queries:all-errors`
- `queries:all-success`

Feature collection presets are `projects:populated`, `projects:empty`, `prototypes:populated`, `prototypes:empty`, `variants:populated`, and `variants:empty`. Simulation presets are `simulations:agent-discovery`, `simulations:agent-discovery-empty`, `simulations:variant-history`, `simulations:variant-history-empty`, `simulations:completed-detail`, and `simulations:queued-before-dispatch`.

The queue presets are:

- `queue:idle`, `queue:waiting`, `queue:active`, and `queue:active-with-waiting`.
- `queue:initial-loading`, `queue:status-error`, `queue:waiting-error`, and `queue:both-errors`.
- `queue:active-detail-pending`, `queue:active-detail-error`, `queue:active-summary-pending`, and `queue:active-summary-error`.
- `queue:status-error-with-cache`, `queue:waiting-error-with-cache`, `queue:active-detail-error-with-cache`, and `queue:active-summary-error-with-cache`.

A scenario may override only the route and query families relevant to that page; unspecified entries use the real implementation. Query overrides are selected by logical query family, not by entity ID. Consequently, each detail query family has one canonical fixture, and the primary fixture IDs should be used for direct detail-route testing. Additional rows in populated collection fixtures are summary-only presentation data.

Query states are `pending`, `error`, and `success`. Pending overrides wait until TanStack Query cancels the request. Error overrides throw the configured message. Success overrides return typed fixture data. Optional response delays apply to error/success states and are abort-aware. The `*-error-with-cache` queue scenarios seed a previously successful QueryClient entry before the error override runs; they verify that the owning section shows its generic error state and does not display cached data after the failed query.

`SectionOfSimulationQueue` has rendered-component tests using the real QueryClient and active scenario runtime. They cover loading skeletons, empty states, active/queued combinations, independent failures, retry behavior, and error precedence when a failed query has cached data. The scenario and fixture relationship checks live in `client/src/app/composition/scenarios-example.test.ts`.

During development startup, all scenarios in the selected configuration are validated before the application mounts. Validation checks the active scenario, registered route/query identifiers, allowed states, non-negative integer response delays, non-empty error messages, and successful query fixtures against the Zod schema for their query family. Invalid configurations fail fast with path-specific errors; they do not silently fall back to normal behavior.

Feature-owned fixtures live under each feature's `development/` directory. Their cross-feature composition belongs in `client/src/app/composition/scenarios-example.ts`; shared runtime code must not import feature modules. The common reference fixture IDs are `development-project`, `development-prototype`, `development-variant`, and `development-simulation`. Use these IDs in URLs when testing detail routes against the reference fixtures.

The variants feature also has a separate `VITE_VARIANTS_DATA_SOURCE=mock` development data source. It is not part of the route/query scenario runtime and remains responsible for the variant mock workflow; do not use it as a second mechanism for query loading/error states.

In development, the shared route and query execution adapters read the same initialized scenario runtime. Pending route and query operations respect their respective cancellation signals. In production, compile-time guards select the ordinary route/query execution paths and exclude the scenario implementation from the bundle. There are no separate route/query local override configurations.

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

TanStack Router generates `client/src/routeTree.gen.ts` from `client/src/routes/`. Do not edit the generated route tree by hand. Use a directory for each URL segment, `route.tsx` for directory route definitions, and `index.tsx` for index child routes. Parenthesized folders such as `(simulation-queue)` are pathless organizational groups; `-`-prefixed files and folders are excluded from route generation and are used for colocated implementation and tests. Add or change route files, then allow the router plugin to regenerate the tree during development/build.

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

Treat committed/applied migrations as immutable. Schema changes should be added as a new forward migration (for example, `005_description_of_change.sql`), with corresponding persistence, constraint, and migration tests. Do not edit an earlier migration to make a later change fit the current schema.

The database uses SQLite foreign keys and WAL mode. The connection pool configures a busy timeout and disables `trusted_schema` for every connection. Keep write transactions short, especially for queue/lease changes, trial claims, and deletion. Never hold a SQLite transaction while a Kotlin worker executes a trial.

Project deletion has an additional lifecycle requirement. The Rust command asks the simulation coordinator to cancel all simulations nested under the project and waits for worker-control release before persistence deletes anything. Persistence then obtains an immediate write transaction and rechecks that no descendant simulation is non-terminal. Terminal simulation rows are deleted first because their variant foreign key is `ON DELETE RESTRICT`; each row's trial history cascades. The project is deleted only after that check, allowing existing foreign keys to cascade through prototypes and variant catalogues. The command retries this sequence a bounded number of times if a new simulation races with deletion. Do not replace this coordination with a direct project-row delete or a blanket cascade that bypasses worker shutdown.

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
- Use the shared entity-form infrastructure (`useFormForEntity`, `form.FormForEntity`, `FormForEntityLayout`, shared fields and actions) for standard create/edit behavior. The route definition owns the `Page`, title, breadcrumbs, page composition, mutations, and navigation. Keep small page-local components private in the route module; extract a substantial form such as `FormOf...` into a colocated `-components/` directory when it has an independent responsibility. Forms own fields, validation, and form state. Keep domain-specific discovery and pre-form states in the feature and route boundary. The shared form layout owns the single outer `FieldGroup`; feature forms should compose semantic `FieldSet`/`FieldLegend` groups without adding redundant nested groups.
- `useFormForEntity` accepts the submitted entity/result type independently of its shape. Supply `getNameOfRecord` to produce the display label used in success and navigation feedback; this supports nullable/optional names such as unnamed variants. `getServerFieldError` is optional when an API does not expose field-specific errors.
- Variant activation draft state belongs beside the Prototype Variants workspace in `routes/projects/$idOfProject/prototypes/$idOfPrototype/-variants/`. Keep `ProviderOfVariantWorkspaceState` above the Prototype tab outlet: moving draft state into the management panel or tab content would discard changes when that content unmounts. The route-local hook owns derived counts/update requests and individual, filtered-bulk, discard, and saved-catalogue transitions; the workspace owns the mutation lifecycle and feedback.
- Keep the variants table implementation private inside the route-local `-variants/workspace-of-variants.tsx`. Stable origin/status filter choices stay beside that table; use the filtered-activation callback for Include/Hide filtered, the static footer slot for post-table management feedback/actions, and the results renderer only when a view has a genuinely different summary.
- `loadEntityOfRoute` returns the successfully loaded entity data. Use that return value for route relationship validation rather than immediately querying the same key again. Project and Prototype parent routes may explicitly return `null` when they intentionally do not expose loader data.
- Use the shared DataTable engine rather than building feature-specific sorting, filtering, pagination, or responsive table mechanics. See [Collection, detail and feedback presentation](#collection-detail-and-feedback-presentation) for the generic record/entity layers and their intended uses.
- Use description lists for name/value metadata and data tables for repeated records with comparable fields; see [Collection, detail and feedback presentation](#collection-detail-and-feedback-presentation).
- Use route-first UI ownership: the route is the first place to look when editing a screen. Keep the page component and its one-use components in the route file as private declarations. When the page is substantial, colocate supporting modules or folders whose names begin with `-` in the same route directory; TanStack Router excludes these from route generation. For consumers under the same route subtree, use the nearest common route's `-shared/` directory. Do not put route-specific pages, tables, columns, mobile rows, or form UI in feature folders. Feature folders retain domain/data-access/model/schema/state responsibilities; shared contains genuinely generic infrastructure and primitives.
- Prefer small local components over exported one-use components. Merge artificial one-consumer wrappers, columns, mobile rows, and field components into their owning page/section/workspace when that makes the implementation easier to find. Keep a separate module when it has a substantial independent responsibility, its own meaningful lifecycle, or several real consumers. Do not create files just to split a few lines. `max-lines` and `max-lines-per-function` are intentionally disabled, and `react/no-multi-comp` is disabled to allow several private components in one route module; readability and cohesive responsibility matter more than arbitrary file/function or component-count limits. Keep imports direct to their defining modules instead of adding barrel `index.ts` files for convenience.
- `Page` is the main layout for every route screen. Use `Section` only for a genuine semantic/content section within a page. A simple page should render its content directly inside `Page`; do not add an arbitrary `Section` when the page heading already provides the necessary meaning. Keep `<Page>`/`<Section>` composition in the route-owned page implementation.
- Use `stateOfQuery` from `shared/query/state-of-query.ts` to interpret query lifecycle consistently. `loading` means the request is initially pending; `error` takes precedence over cached data; `data` means the latest query completed successfully; `idle` means the query is not currently fetching and has no data. Keep skeleton, retry, and empty-result decisions in the owning page or section. Do not display cached data after a background refresh fails.
- Keep React components named for their role: `FormOf...` for form composition, `TableOf...` for repeated record tables, `SectionOf...` for genuine page sections, `...State` for content states, and `SkeletonOf...` for layout-specific placeholders. The route component itself does not need an extra exported `PageFor...` wrapper. Keep hook names `use...`, prop interfaces `PropsOf...`, and source filenames kebab-case. Avoid vague `Wrapper`, `Base`, or `Container` names unless the component actually provides that structural contract.
- Keep only meaningful wrappers. Feature-configured tables, route adapters, and reusable layout compositions are valid boundaries; components that only forward props or duplicate a one-use inner render component should be inlined.
- Keep `client/src/shared/components/ui/` close to its upstream shadcn implementations. Do not customize or refactor those primitive files for application-specific needs; compose them from feature/shared application components instead.
- Keep route-level required data loading in TanStack Router loaders. Use TanStack Query for cache ownership and secondary data dependencies; do not render a duplicate form just to represent a loading state.
- Decide where collection queries belong based on the loading experience. If the page header/actions should remain visible while a collection loads, query from the page/section and render the collection's DataTable skeleton locally. Do not load the same query in both the route loader and the page. Keep route loaders for required route entities, ancestor/child relationship validation, and discovery data required before the form can be mounted.
- Keep prototype domain definitions, API access and response schemas inside `features/prototypes/`. Keep prototype-specific preferences, `.lud` file handling, tab content, and detail-page composition beside the Prototype routes. The prototype tab URL search parameter is authoritative; local storage only seeds the initial tab when the URL omits it.
- Keep simulation domain orchestration and API behavior inside `features/simulations/`. `useSimulationDetails` belongs beside the simulation detail sections because it coordinates that page's summary/trial polling, lifecycle mutations, and final refresh after terminal transition. The queue view-model belongs beside the home route, and `useAgentConfigurationsForAssignments` belongs beside the simulation creation form because both coordinate route-specific UI/query state. The simulation-create route loader returns required compatible-agent discovery data, and its route component renders the no-compatible-agent page before mounting the form.
- Keep the global queue and queue-status queries polling every second while idle. This is deliberate cross-window/process freshness: a different application window or process can enqueue or advance simulations without invalidating this window's local React Query cache.
- Keep asynchronous file-read identity/cancellation protection with the feature-local file input component or a feature-local hook. Test successful reads, unsupported file types, read failures, clear behavior and stale completion after unmount.
- Rust entities use `build(attributes)` for new values and `reconstitute(id, attributes)` for persisted identity. Keep constructor attributes in named structs rather than long positional argument lists.

### Collection, detail and feedback presentation

#### Data tables and collection search

Use `DataTableOfRecords<TData>` for a general record collection and `DataTableOfEntities<TData>` when the collection has entity-specific behavior such as resource naming, resource links, search-result feedback, and mobile resource rows.

`DataTableOfRecords` is the generic composition over the TanStack Table engine. It accepts typed columns, data, a stable `getRowId`, loading/skeleton configuration, search and filter controls, sorting, pagination, responsive mode, and optional toolbar/results/empty-state renderers. It does not require records to have entity fields such as `name` or `notes`.

`DataTableOfEntities` is the entity-oriented convenience layer. It adds entity-aware search labeling and empty-search feedback, and uses a mobile resource-row presentation. It delegates table mechanics and layout to `DataTableOfRecords`. Page-specific columns, filters, and mobile rows belong beside the route-owned table that renders them. Shared table mechanics remain in `shared/components/collections/data-table/`.

The Project and Prototype tables intentionally do not display notes, but their search accessors include notes so users can still find a resource by note text. Do not reintroduce a visible Notes column or notes in mobile collection cards unless product behavior changes deliberately.

Trial history uses `DataTableOfRecords` because a trial is a record, not a named resource entity. Its current pagination is client-side over the fetched trial collection. The table has text search, a status filter, descending trial-number initial sort, page size 20, horizontal scrolling, filtered-result counts, and a table skeleton during initial loading.

#### Description lists and detail tables

Use semantic `<dl>`, `<dt>`, and `<dd>` markup for descriptive name/value information such as resource metadata, configuration properties, progress counts, and aggregate metrics. `ListOfDescriptions` standardizes the semantic markup and term/value typography, but it does not choose the number of grid columns. Each consuming view sets its own responsive column layout through `className`.

Use a real table for repeated records that share comparable fields. Simulation player assignments have one row per Ludii player position; player results have one row per player; trial history has one row per trial. Do not represent such collections as a description list. Use tabular numerals and align numeric table values consistently.

#### Loading, empty and error feedback

Feedback components describe content state; they do not own page layout. `PendingState`, `NotFoundRouteState`, `NotFoundEntityState`, `UnexpectedErrorState`, and `DataLoadingErrorState` can be rendered inside a page or section. Route adapters in `app/router/components/` compose route-level pending, not-found, and unexpected-error states with `PageWithCenteredContent`.

Use `EmptyState` for a successful empty result and `DataLoadingErrorState` for query failures. Use `ErrorAlert` only for inline action, mutation, or task failures that are not query-loading states. Loading should use a skeleton that matches the content layout. A failed background refresh shows the same generic query error state as an initial failure; do not keep stale content visible.

Use `stateOfQuery` from `shared/query/state-of-query.ts` to distinguish loading, error, successful data, and idle/disabled queries. Errors take precedence over cached data. Keep skeleton, retry, and empty-result decisions in the owning page or section; do not hide TanStack Query cache semantics inside a universal renderer.

#### Notifications and deletion dialogs

Trigger toast notifications from the event/mutation flow that knows the operation result, using the helpers in `shared/components/feedback/notifications/`. Do not infer notifications in effects.

`DialogForResourceDeletion` closes before showing an error toast on failure, so the user can see the notification. On success it closes, shows success feedback, and then runs the caller's navigation callback. A navigation failure after a successful delete is reported separately; it does not imply that deletion failed.

#### Simulation detail presentation

Keep Simulation detail presentation semantically consistent:
- The Status section presents the lifecycle badge, state description, and only the actions available for the current lifecycle state. Stop and Force stop require confirmation; force cancellation can terminate a worker and may leave the active trial without a partial trace. Keep the state descriptions and allowed actions aligned with the Rust lifecycle model.
- Trial progress status counts and Configuration properties use `ListOfDescriptions`.
- Player assignments use a table with one row per player, not a vertical stack of player property groups.
- Results use a description list for aggregate metrics and a table for player results.
- Trial history uses the generic record DataTable described above. A failed query shows retryable loading-error feedback instead of rendering records retained in the Query cache.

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
