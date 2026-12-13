# Development guide

Commands are shown relative to the repository root unless a section explicitly changes directory.

## Prerequisites

| Tool | Requirement | Source of truth |
| --- | --- | --- |
| Node.js | `^22.18.0`, `^24.11.0`, or `>=26.0.0` | `client/package.json` |
| pnpm | `12.29.0` | `client/package.json` (`packageManager`) |
| Rust | Stable toolchain | `client/src-tauri/rust-toolchain.toml` |
| Java | JDK 25 or newer, including `java` and `jar` | `ludii-service/build.gradle.kts`, `client/prepare-ludii-service.sh` |
| Gradle | Wrapper-managed Gradle 9.6.1 | `ludii-service/gradle/wrapper/gradle-wrapper.properties` |
| Ludii | `Ludii-1.3.14.jar` | `ludii-service/modules/service/libs/` |
| Native libraries | Tauri 2 prerequisites for the host OS | Tauri platform requirements |

The compiled Ludii 1.3.14 JAR is a local build dependency and is not included in source archives. Restore it at:

```text
ludii-service/modules/service/libs/Ludii-1.3.14.jar
```

The `:service` Gradle module and the packaging script fail when this file is missing. Java is resolved from `JAVA_HOME` first and then `PATH`; a full JDK is required because the packaging script also uses the `jar` executable. The matching Ludii source JAR is optional reference material and is not consumed by the build. Do not modify the compiled Ludii JAR; implement integration behavior around its public APIs.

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

## Tauri API contracts and generated bindings

Treat Tauri request/response types as operation contracts, not copies of domain entities. Prefer `RequestTo<Action><Subject>` for requests, `ResponseOf<Subject><Purpose>` for operation responses, and contextual nouns such as `PrototypeInProjectList` for distinct list projections. Do not introduce entity-mirror DTOs or collection wrappers. Reuse a contract only when operations have the same meaning and wire shape. Keep prototype details, variant listing, variant creation requirements, and read-only prototype configuration as independent reads. Automatic base-variant generation is part of prototype creation, not a separate query or workspace summary. Rust command declarations are authoritative; Tauri command metadata is collected by Tauri Specta to generate TypeScript transport bindings. With the current Tauri Specta release, do not add the removed `#[specta::specta]` function attribute or enable the obsolete Specta `function` feature; keep command registration in the feature command inventories and regenerate bindings after contract changes. Specta does not export BigInt-style Rust integers (`usize`, `isize`, `i64`, `u64`, `i128`, or `u128`) as TypeScript numbers. Keep platform-sized values in internal runtime types and project command contracts to fixed-width `u32` counts or decimal strings for 64-bit quantities that must retain exact precision. Do not silence the exporter error or cast a wide value into a JavaScript number without an explicit precision decision.
`ResponseOfSimulationDetails` is the route-capable simulation read contract: it includes the simulation ID, owning Project and Prototype IDs, and Variant ID. The Tauri details command and FIFO queue records obtain those ancestry fields through a joined persistence projection. Keep these navigation fields out of creation, update, lifecycle, and Variant-list responses; those operations have different responsibilities and do not own the complete nested detail route context.

The Tauri Specta exporter is authoritative for generated TypeScript bindings. Feature API adapters must call the generated `commands` functions rather than invoking Tauri commands by string name: this preserves the exported request, response, and typed-error contracts through the validated command executor and into TanStack Query's inferred result type. For a Rust command that returns a direct response instead of `Result<T, E>`, wrap the generated command result in the standard `{ status: "ok", data }` result shape before passing it to the executor. Change Rust command/DTO source first, then run the exporter from `client/`:

```sh
cargo run --manifest-path src-tauri/Cargo.toml --bin export_bindings
```

The exporter writes feature modules under `client/src/shared/api/generated/`. Review the generated diff and commit the regenerated output when it changes. Never hand-edit generated files or rename Specta's `_Serialize`/`_Deserialize` symbols. Update frontend Zod schemas, API adapters, fixtures, mocks, development query registrations, and tests against the generated serialized result shape. Keep an application model only when it is a genuinely transformed concept; do not redeclare generated response fields in a feature model.

#### API contract verification workflow

Run the focused Specta contract test from `client/` after regenerating bindings:

```sh
cargo test --manifest-path src-tauri/Cargo.toml --lib binding_tests::exports_feature_commands_rules_names_and_error_constants_into_separate_files
```

This test builds the feature bindings in a temporary directory and asserts that the registered commands, operation response/request types, serialized fields, rules, names, and error constants are exported. It complements rather than replaces the checked-in generated diff review. Run the full Rust test suite after the focused test:

```sh
cargo test --manifest-path src-tauri/Cargo.toml --all-features
```

Then run the frontend contract consumers and integration checks from `client/`:

```sh
pnpm check
pnpm test
pnpm build
```

`pnpm check` verifies formatting, lint, types, and filenames; `pnpm test` covers the focused frontend contract and behavior tests that remain in the repository; `pnpm build` verifies the production frontend build and its development-only module isolation assertion. When a change adds or renames a route, also verify the regenerated `src/routeTree.gen.ts` diff. Do not weaken checks or add suppressions to make a contract migration pass.

## Database schema and persistence contracts

SQLite schema changes live under `client/src-tauri/migrations/`. In this source snapshot the directory contains one migration, `001_initial_schema.sql`, which is the canonical baseline for newly initialized databases. It already defines the current normalized Option–Item model and the simulation lifecycle schema. Do not infer a shipped migration history from the single-file directory: before changing the schema, determine whether target databases contain this baseline or an earlier schema. If an existing database must be moved to the current baseline, use the reset procedure below only after backing up data and confirming that discarding the database is acceptable. Once a migration has been applied to retained or shared databases, do not rewrite its SQL; add the next numbered migration instead. Renaming a table, index, or trigger in a forward migration must preserve existing rows, foreign-key relationships, and enforced invariants. Update Rust SQL statements and database schema integration tests in the same change. Schema integration tests must verify the exact intended table/column shape, foreign-key ownership, uniqueness, immutability, and lifecycle constraints.

Use `snake_case` SQL identifiers and name relationship tables from the owning entity outward (for example, `option_selections_of_variant`). Rust persistence row types should describe the mapped record (for example, `RowOfOptionSelectionOfVariant`) rather than repeat an inverted table name. Rust persistence now targets the normalized Option–Item schema. It writes the base Item through the `options_of_origin_definition` insert trigger and writes only additional allowed Items explicitly; it also validates the complete immutable inspection before persistence.

Persistence modules deliberately use SQLx runtime query APIs (`query`, `query_as`, and `query_scalar`). Bind every user- or domain-provided value with `.bind()`; never interpolate values into SQL strings. Keep SQL statements close to the operation that owns the invariant, and keep row projections private to the persistence feature. Database behavior is verified by Rust integration tests that initialize temporary databases through `infrastructure::database::connect_database`, applying the same canonical migrations, indexes, foreign keys, and triggers used by the application. Those tests should cover result mapping, missing records, canonical-name uniqueness and error classification, Variant fingerprint collisions, invalid stored data, transaction rollback, and lifecycle-sensitive deletes. This repository does not require SQLx offline metadata, SQLx CLI installation, a custom database-preparation script, or a CI workflow for query verification; use the normal `cargo fmt`, `cargo clippy`, and `cargo test` quality gates.

## Cross-language boundary contracts

Treat the Kotlin JSON-RPC DTOs, Rust RPC transport types, Rust application/domain types, and Specta-generated TypeScript contracts as distinct layers. Convert transport values into application-owned types at the Rust boundary; do not persist or expose Kotlin transport DTOs as domain models. For finite protocol values such as origin definition kind, selection mode, and trial termination reason, use typed enums on both sides with explicit serialized spellings. LSP4J's default Gson adapter serializes enums as integer ordinals, so register explicit string adapters in the shared `ServerOfRpc` launcher for every enum crossing the JSON-RPC boundary. Contract tests must use `MessageJsonHandler.defaultGsonBuilder()` plus the production adapter configuration; testing with standalone `Gson()` does not exercise LSP4J's production enum behavior. Required JSON fields should be required in both Kotlin and Rust; nullable fields should represent a real domain option rather than tolerate missing required data.
Game inspection JSON uses `options`, each with `name` and `items`; an Item exposes only its `name` and nullable `description`. Origin definitions expose one Option definition per Option, with `nameOfOption`, `selectionMode`, `nameOfBaseItem`, and `namesOfAllowedItems`. Compilation, game-filtered agent discovery, and trial-execution requests carry structured `SelectionOfOption` pairs (`nameOfOption`, `nameOfItem`). Kotlin resolves those names to Ludii-native setting strings only inside its Ludii adapter. Native setting strings must not cross JSON-RPC, and compilation responses contain only success and diagnostics; they do not return a second representation of the selected configuration.
The current implementation uses the structured Option–Item JSON-RPC contract between Kotlin and Rust; SQLite persists normalized Options, Items, Origin definitions, and selections; the frontend consumes Specta-generated contracts and renders complete Variant–Origin associations. For future API changes, regenerate the TypeScript contracts with the exporter above before updating frontend consumers; do not hand-edit generated files.

For numeric fields, document the shared range explicitly. Kotlin `Long` is used where it must represent the full range of Rust `u32` values; newly created simulations must enforce narrower Ludii `Int` API limits in Rust, and Kotlin must validate those limits before conversion. Reconstitution must keep older immutable simulation records readable even if they contain a previously accepted out-of-range value; the Kotlin executor rejects such a value explicitly rather than narrowing it. Preserve JSON field spellings when renaming source-language types, unless a separate wire-contract change is explicitly intended.

Kotlin JSON-RPC DTOs annotate their required, non-null JSON members with `@RequiredJsonFields`. `ServerOfRpc.configureJsonRpcGson` installs `RequiredJsonFieldsTypeAdapterFactory` into the same `MessageJsonHandler.defaultGsonBuilder` used by LSP4J, so missing or explicit-null required members fail decoding instead of becoming null/zero values through Gson reflection. Nullable members are intentionally not listed; Rust `Option` fields accept both explicit `null` and an omitted field. Custom DTO adapters that decode nested payloads must reuse the same production Gson configuration so required-field checks and explicit enum adapters remain active for nested values. Keep this metadata aligned with the Kotlin DTO's real nullability and Rust Serde field type; do not make a required collection silently default to empty on only one side.

The finite protocol enums crossing this boundary are `KindOfOriginDefinitionInLudiiInspection`, `SelectionModeOfOriginDefinitionInLudiiInspection`, and `TerminationReasonOfTrial`. Their wire spellings are explicit stable strings and must be tested for both serialization and deserialization through production `MessageJsonHandler.defaultGsonBuilder` plus `ServerOfRpc.configureJsonRpcGson`. Serde's `rename_all = "camelCase"` must be covered by matching Rust tests. Trial outcome statuses (`completed`, `truncated`, `failed`) form a separate tagged union and must retain the same `status` discriminator and status-specific required fields.

Tauri command inventories must be defined once per feature and reused by runtime registration and Specta export. Rename public Tauri commands and generated DTOs at their Rust source, regenerate bindings with the exporter above, and update frontend consumers to import the new generated names directly. Do not maintain compatibility aliases for a completed breaking contract rename.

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
- Frontend linting treats both `no-empty-function` and `no-undefined` as errors. Do not use empty callbacks, empty mock implementations, or `mockReturnValue(undefined)` as convenient no-ops. For an intentionally inert `void` callback in a test, create a mock with its explicit callback signature (for example, `vi.fn<(value: string) => void>()`); an untyped `vi.fn()` may infer a value-returning mock and fail TypeScript's `strict-void-return` check when passed to a `void` callback.
- `pnpm test` runs the Vite Plus test runner.
- `pnpm test:watch` runs the Vite Plus test runner in watch mode.
- `pnpm build` runs the non-formatting/non-linting Vite Plus checks and builds the frontend.

#### Frontend error reporting

Use `reportError` from `shared/diagnostics/report-error.ts` for unexpected technical failures. It emits one structured `console.error` entry containing the boundary and safe feature/operation metadata while retaining the original Error object and its cause chain. Do not add direct `console.error` calls at feature, query, route, or component call sites; integrate reporting at the boundary with enough context. The shared `useReportError` hook is already used by common error feedback components and suppresses repeated reports for the same error or an already-reported underlying cause chain.

Expected domain rejections (for example, invalid field values, duplicate names, confirmed not-found outcomes, and incompatible configuration) should remain console-silent. The known expected backend error-code set is centralized in `ErrorFromCommandApi`; new backend codes are reportable by default until deliberately classified. Abort errors are silent. Operational backend errors, IPC/transport failures, malformed command errors, invalid API responses, and unexpected exceptions should be reported. Keep reporter context free of request/form values and complete response payloads.

`ErrorDetails` uses `getDiagnosticDetails` to show copyable technical information without stack traces or rejected payload values. Preserve diagnostic causes and schema issues in error classes; do not flatten them to strings or expose complete raw payloads in the UI. Add or update tests when introducing a backend error code so its expected-domain versus operational classification is explicit.

#### Fixing common lint and type-check errors

Fix the code that causes a diagnostic. **Do not add lint/type suppression directives or weaken lint rules, check scripts, or ignore patterns unless the user directly approves that specific change.** This includes `oxlint-disable`, `eslint-disable`, TypeScript directives such as `@ts-ignore` or `@ts-nocheck`, rule changes to `off`/`warn`, and exclusions from lint/type-check scripts. Existing suppressions in the repository are historical exceptions, not examples to copy. If a rule appears incompatible with the intended implementation, explain the conflict and request approval rather than bypassing the check.

Common diagnostics in this codebase:

| Diagnostic | Preferred resolution |
| --- | --- |
| `no-empty-function` | Do not add `() => {}`, empty `catch` callbacks, or empty `mockImplementation` functions. For an intentionally inert typed callback in a test, use a signature-specific mock such as `vi.fn<(value: string) => void>()`. When a test must silence and inspect `console.error`, use `mockConsoleError()` from `@/test/mock-console-error`; it captures the arguments, so the mock has a meaningful purpose and the test can assert what was logged. In production, omit an optional callback, implement the required behavior, or propagate/handle the failure explicitly instead of swallowing it with an empty function. |
| `no-undefined` | Do not use the `undefined` value explicitly, including `mockReturnValue(undefined)`. For optional object fields, omit the key or conditionally spread it only when a value exists. Use `null` only when the domain contract explicitly models a meaningful empty value; otherwise prefer a discriminated union or a separate branch. Use explicit checks such as `typeof value === "string"`, a null check, or a property-presence check when the distinction matters. |
| `no-magic-numbers` | Give a meaningful, domain-specific name to a repeated or significant numeric value (for example, a grapheme-limit increment or expected item count). Reuse an existing shared constant only when its meaning is an exact match. Avoid opaque names such as `VALUE` or creating a generic constant that hides the reason for the number. |
| `strict-boolean-expressions` | Do not use nullable strings, numbers, or optional values directly as conditions. Express the intended state explicitly, such as `value !== null`, `typeof value === "string"`, or `trimmedValue.length > LENGTH_OF_EMPTY_STRING`. |
| `prefer-nullish-coalescing` | Use `??` when only `null`/`undefined` should trigger a fallback. Use an explicit length/emptiness check when blank strings should also map to a fallback; do not use ` | | ` merely to collapse a nullable string. |
| Type mismatch between generated `*_Serialize` and `*_Deserialize` contracts | Specta-generated contract aliases are unions. Tauri command results use the `*_Serialize` shape, where nullable fields are present and set to `null`; input/deserialization shapes may allow those fields to be omitted. Type command mocks and backend-shaped fixtures with the concrete `*_Serialize` type. Keep request fixtures aligned with the accepted input shape. |
| Widened string literal in a fixture (for example, `"ruleset"` inferred as `string`) | Give the fixture a contextual type or use `satisfies` against the relevant domain type. This checks the shape without an unsafe assertion and preserves the literal union. |
| Frontend filename check failure | Use the client's kebab-case source filename convention and run `pnpm check:filenames` from `client/`. |

For tests that assert diagnostic output, import and use the shared console spy:

```ts
import { mockConsoleError } from "@/test/mock-console-error";

const { errorLogger, loggedCalls } = mockConsoleError();

expect(loggedCalls).toHaveLength(COUNT_OF_EXPECTED_ERROR_LOGS);
expect(errorLogger).toHaveBeenCalledWith(
  "[Volvelle] Unexpected application failure",
  expect.objectContaining({ boundary: "tauri-command" }),
  expect.any(Error),
);
```

`mockConsoleError` is defined in `client/src/test/mock-console-error.ts`. It replaces the console sink with an implementation that records the arguments; it neither prints test noise nor relies on an empty function or an explicit `undefined` return value. Restore spies after each test with `vi.restoreAllMocks()`.

For a `void` callback that is intentionally inert in a test, prefer a typed mock with no implementation:

```ts
const onChange = vi.fn<(value: string) => void>();
```

For optional object properties, omit the property when there is no value instead of setting it to `undefined`:

```ts
const request = {
  name,
  ...(typeof description === "string" ? { description } : {}),
};
```

Use `null` only when `null` is an intentional value in the domain/API contract. In production code, do not replace an empty callback with another silent no-op; either omit an optional callback, implement the required behavior, or propagate/handle the failure explicitly.

Recommended loop: run `pnpm check` to see the complete diagnostics, fix the underlying causes, then run `pnpm check` again. Use `pnpm check:fix` only for supported automatic formatting/lint fixes; it is not a substitute for reviewing remaining diagnostics. Do not change lint configuration just to get a green result.

The frontend checks do not include a custom dependency-graph/architecture checker. Feature and shared-module boundaries described below are project conventions and should be reviewed when moving files or adding imports.

### Frontend development override scenarios

The frontend has one named-scenario configuration for TanStack Router, TanStack Query, selected TanStack Query mutations, and the machine-resource usage event stream. It is initialized before React mounts. The default `normal` scenario leaves all route, query, mutation, and event behavior connected to the real application/backend.

The tracked reference scenario catalogue is `client/src/app/composition/scenarios.example.ts`. Its purpose is to make UI layouts easy to inspect by selecting a page-oriented scenario, opening the corresponding route, and viewing that screen in a chosen state. Scenario names describe the intended screen or section; query IDs inside each scenario identify the underlying requests being overridden. A query may be shared by multiple pages, so a scenario can affect every mounted consumer of that query even when its name highlights one intended screen.

To create a private local selection, copy the reference catalogue from the repository root:

```sh
cp client/src/app/composition/scenarios.example.ts client/src/app/composition/scenarios.local.ts
```

Edit `activeScenario` in the local copy. For example, set it to `"variant-details:option-labels-error"`, then open a Variant Details route using the reference fixture IDs to inspect the unavailable-Options fallback. Set it to `"forms:submission-errors"` to inspect form submission feedback: open a create/edit form, enter valid values, and submit it; the mutation is rejected locally without sending a request to the backend. Restart the development app after changing the active scenario because the configuration is initialized before React mounts. `client/.gitignore` excludes this file. The local file is a complete replacement for the reference configuration, not an overlay: it retains the grouped imports and spreads from the tracked catalogue unless you deliberately change them. Add or edit private scenario entries in the local registry; shared fixture definitions remain in the tracked `scenarios/` modules. When the local file is absent, the application uses the tracked reference catalogue.

Scenario initialization, local configuration loading, and devtools are dynamically imported only when `import.meta.env.DEV` is true. The route, query, and mutation adapters, as well as the machine-resource event adapter, put their scenario implementation behind that compile-time flag: production route loaders call the normal resource loaders, production query/mutation functions execute their real functions directly, and the Usage section listens to the real Tauri event. Scenario registry/runtime modules and feature fixtures are therefore not reachable from the production application entry point. Production does not register extra testing URLs; the route scenario registry only names ordinary application route IDs.

The Vite production build includes an assertion plugin that inspects emitted chunk modules and fails the build if scenario composition/runtime modules, feature development fixtures, development route/query/mutation/event adapters, the dev-invoke API, or TanStack devtools appear in the bundle. The Rust Tauri setup likewise registers the dev-invoke plugin only with `cfg(debug_assertions)`. This is the regression guard for the production isolation requirement; do not remove it when refactoring the development scenario system.

#### Page-oriented scenarios

The reference catalogue is grouped by the UI surface to inspect:

- Projects list: `projects-list:empty`, `projects-list:populated`, `projects-list:loading`, `projects-list:error`, and `projects-list:refresh-error`.
- Project Details: `project-details:project-loading` and `project-details:project-error` cover the parent project loader; `project-details:prototypes-empty`, `project-details:prototypes-populated`, `project-details:prototypes-loading`, `project-details:prototypes-error`, and `project-details:prototypes-refresh-error` cover the prototype collection.
- Prototype Details: `prototype-details:prototype-loading` and `prototype-details:prototype-error` cover the parent prototype loader. Variant-list `empty`, `populated`, `loading`, `error`, and `refresh-error` scenarios; configuration `loading`, `error`, `idle`, and `refresh-error` scenarios.
- Variant Details: Option-label states `available`, `loading`, `error`, `idle`, and `refresh-error`; simulation history states `empty`, `populated`, `loading`, `error`, and `refresh-error`.
- Variant creation: `variant-creation:ready`, `variant-creation:requirements-loading`, and `variant-creation:requirements-error`.
- Simulation creation: `simulation-creation:requirements-loading` and `simulation-creation:requirements-error` cover the route-loader request for player/agent requirements. `simulation-creation:agents-available` and `simulation-creation:agents-unavailable` cover the resolved form states; compatible-agent configuration details also have loading, error, and refresh-error scenarios. These states load as soon as the Create simulation form opens; no agent selection or form submission is required.
- Simulation queue (`/simulations/`):
  - Baseline states: `simulation-queue:empty`, `simulation-queue:active-simulation-running`, `simulation-queue:active-simulation-running-with-waiting-queue`, `simulation-queue:active-simulation-pausing`, and `simulation-queue:waiting-queue-without-active-simulation`.
  - Queue data: `simulation-queue:all-data-loading`, `simulation-queue:queue-status-loading`, `simulation-queue:queue-status-error`, `simulation-queue:queue-status-refresh-error`, and `simulation-queue:queue-status-and-waiting-queue-error`.
  - Active simulation: `simulation-queue:active-simulation-details-loading`, `simulation-queue:active-simulation-details-error`, `simulation-queue:active-simulation-details-refresh-error`, `simulation-queue:active-simulation-trial-progress-loading`, `simulation-queue:active-simulation-trial-progress-error`, and `simulation-queue:active-simulation-trial-progress-refresh-error`.
  - Waiting queue: `simulation-queue:waiting-queue-loading`, `simulation-queue:waiting-queue-error`, and `simulation-queue:waiting-queue-refresh-error`.
  - System resource usage: `simulation-queue:system-resource-usage-loading`, `simulation-queue:system-resource-usage-error`, `simulation-queue:system-resource-usage-populated`, and `simulation-queue:system-resource-usage-refresh-error`.
- Simulation Details: `simulation-details:metadata-loading` and `simulation-details:metadata-error` cover the simulation route loader; `simulation-details:completed` and `simulation-details:queued-before-dispatch` cover resolved records, with loading/error and refresh-error scenarios for the summary and trial history.
- Settings Performance: `settings:performance-information-loading`, `settings:performance-information-error`, `settings:performance-information-populated`, `settings:performance-information-refresh-error`, and `settings:worker-preference-save-error`.
- Shared navigation and forms: `navigation:all-routes-pending`, `navigation:all-routes-error`, `navigation:all-routes-not-found`, `navigation:all-routes-not-loaded`, `settings:route-pending`, and `forms:submission-errors`.

These names are visual entry points, not new routes. After selecting a scenario, navigate to its corresponding existing application page. For example, the Prototype Details and Variant Details configuration scenarios override the same logical query (`variants:prototype-configuration`), because both screens consume that query. The scenario name identifies which consumer's layout you intend to inspect; the override itself remains attached to the shared query family.

#### Route scenarios

The route registry is derived from TanStack Router's generated route tree and is exhaustive at compile time for routes with development-aware loaders. The static `/` Overview route is intentionally excluded so it remains a stable recovery destination. The redirect-only `/projects/$idOfProject/prototypes` and `/projects/$idOfProject/prototypes/$idOfPrototype/variants` index routes are also excluded because their `beforeLoad` callbacks redirect to their owning detail pages before a route-specific loader can apply a route-state override. The `/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant/simulations` parent route remains registered: its index child redirects to Variant Details, but the parent owns the development-aware loader used by nested simulation creation and detail routes.

- `navigation:all-routes-pending` keeps foreground navigation pending until Router aborts it.
- `navigation:all-routes-error` throws an unexpected route error.
- `navigation:all-routes-not-found` uses TanStack Router's not-found control flow.
- `navigation:all-routes-not-loaded` simulates the recognized resource-loading/transport error.
- `settings:route-pending` is a focused example for the Settings route.

Route overrides are applied only during foreground navigation. Speculative Router preloads intentionally skip them. A route's ordinary loader still performs its real resource work when no override is configured.

#### Query and cache scenarios

Query overrides are selected by logical query family, not by entity ID. A scenario overrides only the query families needed to establish the intended screen; unspecified queries use the real implementation. Shared page-context bundles in the reference catalogue provide the fixture data needed for parent details and related sections, then replace only the request whose visual state is under inspection.

Query states are:

- `success`: return the typed fixture data.
- `error`: reject the request with the configured message.
- `pending`: remain pending until TanStack Query cancels the request, allowing loading layouts to remain visible.
- `idle`: disable the query so the observer has no data, error, or active fetch. The reference catalogue currently uses this for `variants:prototype-configuration`; the corresponding query options participate in the development enablement switch.
- `refresh-error`: place the supplied fixture data into that query's cache during the overridden fetch, then reject the request. The observer receives data together with an error, so the component renders its retained-data refresh warning instead of a cold-load error.

Optional `delayMs` values apply to `success`, `error`, and `refresh-error` overrides and are abort-aware. The explicit `idle` scenario override is supported only for `variants:prototype-configuration`; validation rejects idle overrides for other query families. At runtime, other queries can still naturally be idle when their query is intentionally disabled, such as `simulations:agent-configurations` before any agent is selected. Render those intentional idle states explicitly; treat idle as unexpected for queries that must be enabled whenever their section is mounted. Successful and refresh-error fixture data is validated against the Zod schema registered for its query family before the application mounts.

Machine resource usage is a periodic Tauri event stream rather than a TanStack Query. Its memory byte counts are decimal strings (rather than JavaScript numbers) so the full `u64` byte precision is preserved; this matches the machine-settings command contract. Settings and Usage share one frontend GiB formatter and one application-start total-memory baseline. Scenarios can override it independently with `machineResourceUsage`: `pending` keeps the initial collection message visible, `error` shows the retryable unavailable state, `success` supplies stable CPU/memory readings, and `refresh-error` displays the last sample with a refresh warning. These fixtures are validated against the machine-resource event schema before the application mounts. Each queue resource-usage scenario also overrides the machine-settings query with the matching `MACHINE_SETTINGS` fixture, so navigating between Usage and Settings within that scenario cannot compare mocked readings with the real host machine. In normal operation, listener-registration failures and invalid event payloads now surface as retryable errors; after a valid sample has been received, an invalid later sample retains the last readings and shows a refresh warning instead of silently leaving stale values on screen.

The `machine:settings` query loads the local machine capabilities and worker preference shown in Settings → Performance. Its focused scenarios cover the initial loading state, initial error, successful fixture data, and refresh error while previously loaded data remains visible. The `simulations:creation-requirements` query discovers the player count and compatible agent names for the Variant; it does not expose Ludii/Java versions, game-randomness metadata, or other runtime details to the form. The `simulations:agent-configurations` query inspects only the distinct agents currently selected in Player assignments. It is disabled while no agent is selected and its TanStack Query key contains the Variant plus the sorted selected names, so existing cached inspections can be reused when assignments change. The inspection response supplies class/friendly names, seedability information, inspection errors, and the selected agents' default seconds/move, iterations/move, search-depth, and leniency values. The numeric custom-limit controls are defined by the frontend; this query does not load a dynamic list of custom-option definitions. Loading, error, and refresh-error states therefore appear only when selected-agent details are requested. Custom-limit inputs remain disabled while details are loading, unavailable, individually uninspectable, or stale after a refresh error; they become editable only when current details for the selected agent are available. Rust repeats compatibility validation and inspection during Simulation creation, then stores each selected agent's reported defaults beside that assignment in the immutable execution snapshot. Player-assignment details resolve an effective value from the explicit override or the snapshot's captured default and display it as ordinary cell text, with no provenance label. Historical snapshots without captured defaults are not re-inspected or guessed; unavailable values use an em dash.

#### Form submission scenarios

Form submission errors can be triggered without changing a route or deliberately breaking the backend. The `forms:submission-errors` scenario rejects every mutation used by an entity form, so submitting any supported create/edit form displays the shared `Feedback` component inside `LayoutOfFormOfEntity`. Route and query behavior remains normal unless the same scenario also defines corresponding overrides. The default message is `This form submission failed in the active development scenario.`

The form mutation IDs supported by `forms:submission-errors` are `projects:create`, `projects:update`, `prototypes:create`, `prototypes:update`, `simulations:create`, `simulations:update-annotations`, `variants:create`, and `variants:update-annotations`. The separate `settings:worker-preference-save-error` scenario targets `machine:update-worker-preference` and delays its failure briefly so the Saving state can also be inspected. To fail only one form, copy `forms:submission-errors` into another scenario and retain only the desired mutation entry. Each mutation override has `state: "error"` and a non-empty `error.message`; optional `delayMs` can keep the form in its submitting state briefly before the error appears. These overrides reject the actual mutation function before it calls the backend or runs success-side cache updates.

The frontend test suite is intentionally selective. It focuses on schema validation, API command/response boundaries, query/cache behavior, simulation status rules, resource loading, and critical form submission/deletion behavior. It does not maintain a rendered-component test for every table, feedback state, or queue presentation. The reference scenario catalogue is validated in `scenarios.example.test.ts`, which protects its registered identifiers and fixture schemas without duplicating component-level presentation tests. Keep additional tests only when they protect a meaningful domain rule, contract, state transition, or critical user workflow; avoid tests of routine presentation and implementation details.

During development startup, all scenarios in the selected configuration are validated before the application mounts. Validation checks the active scenario, registered route/query/mutation identifiers, allowed states for route/query/mutation/event overrides, non-negative integer response delays, non-empty error messages, successful or refresh-error query fixtures against the Zod schema for their query family, and machine-resource event fixtures against the event payload schema. Invalid configurations fail fast with path-specific errors; they do not silently fall back to normal behavior.

Feature-owned fixtures live under each feature's `development/` directory. The central scenario registry is `client/src/app/composition/scenarios.example.ts`; reusable query overrides and page/domain scenario groups live in its colocated `client/src/app/composition/scenarios/` directory. This cross-feature composition belongs in `app/composition/`; shared runtime code must not import feature modules. The common reference fixture IDs are `development-project`, `development-prototype`, `development-variant`, and `development-simulation`. Use these IDs in URLs when testing detail routes against the reference fixtures.

The variants feature also has a separate `VITE_VARIANTS_DATA_SOURCE=mock` development data source. It is not part of the route/query scenario runtime and remains responsible for the variant mock workflow; do not use it as a second mechanism for query loading/error states.

In development, the shared route, query, and mutation execution adapters and the machine-resource event consumer read the same initialized scenario runtime. Pending route and query operations respect their respective cancellation signals. In production, compile-time guards select the ordinary route/query/mutation/event execution paths and exclude the scenario implementation from the bundle. There are no separate route, query, mutation, or event local override configurations.

### Rust and Tauri

Run from `client/src-tauri/`:

```sh
cargo fmt --check
cargo check
cargo clippy --all-targets --all-features -- -D warnings
cargo test --all-features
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

Both JVM entry points must capture stdout for the JSON-RPC protocol and redirect `System.out` to stderr before constructing any Ludii-backed service. Keep diagnostics off stdout so they cannot corrupt Content-Length framed responses.

### Packaged simulation acceptance

Run this acceptance procedure after the frontend, Rust, and Kotlin checks pass. Use the supported local filesystem and ensure both Volvelle processes open the **same SQLite database file**; copying a database between application-data directories does not test cross-process visibility. Build and launch the packaged application twice using the same user account and application-data directory, and confirm that the launches are separate OS processes rather than a single-instance hand-off. The package build runs the Ludii preparation script, so it requires the JDK and local Ludii dependency listed under [Prerequisites](#prerequisites).

The repository currently declares one startup window in `tauri.conf.json` and does not provide an application-managed second-window action. To test multiple windows without expanding the product UI, the acceptance harness must create an additional Tauri `WebviewWindow` in the same application process. Keep this separate from the two-process test: Tauri events reach WebViews within one process, while SQLite filesystem notifications are the cross-process invalidation path.

Exercise the following cases and record the result for each:

1. **Same-process windows:** with two windows open, create, pause, resume, and complete a Simulation from one window. Verify that the other window refreshes the affected queue, detail, summary, and trial views; close one window and confirm its listener is released without affecting the remaining window.
2. **Foreign-process invalidation and wakeup:** leave process B's queue scheduler idle, then create or resume a queued Simulation from process A. Verify B observes the committed state, wakes, and re-reads SQLite without restarting. Make a lifecycle or trial-result change in A and verify B's open views reconcile.
3. **Global FIFO and lease:** queue work from both processes. Confirm only one Simulation owns the global execution lease, successors start in persistent FIFO order, and simultaneous scheduler wakeups do not activate two Simulations. Resume a paused item and confirm it joins the queue tail.
4. **Pause boundary and cancellation:** run with at least two worker slots and enough trials to keep multiple trials in flight. Request Pause and verify no additional pending trial is claimed, every in-flight trial is persisted before `paused`, the lease is released for the next queue item, and completed results remain. Verify Cancel is rejected before `paused`, succeeds after `paused`, and skips only pending trials.
5. **Shutdown and recovery:** close a process during active execution and verify orderly shutdown drains the in-flight work, leaves that Simulation paused, preserves queued work, and exits its child JVM workers. Separately terminate a process abruptly during active execution and verify startup recovery marks interrupted running trials/Simulation failed while retaining queued and paused entries.
6. **Trial-scoped memory/resource handling:** verify the Kotlin integration tests pass for normal completion, failures, partial agent initialization, cleanup failures, and sequential worker reuse. Confirm Pause does not terminate the reusable JVM pool or interrupt an active trial. Do not use a lower JVM RSS after Pause as an acceptance condition: agent cleanup releases references/resources but does not guarantee immediate heap or process-RSS reduction.
7. **Idle activity:** observe Tauri command/IPC calls and SQLite reads while queue, detail, summary, and trial screens remain open without database changes. Confirm there are no recurring queue/detail/summary/trial refetches; expected refreshes are initial loads, committed-change invalidations, and focus/reconnect reconciliation. Record the observation interval and the instrumentation used.

The automated Rust tests for SQLite pools, FIFO, lease acquisition, coordinator transitions, and watcher components complement this procedure; they do not replace the packaged cross-process test. Likewise, finding no `refetchInterval` in source is not a substitute for measuring idle IPC/database activity. Native filesystem watcher guarantees are limited to supported local filesystems.

## Simulation execution configuration

The Rust worker pool is lazy and reusable. During Tauri startup, Volvelle opens `machine-settings.json` through `tauri-plugin-store`, detects process-available parallelism with `std::thread::available_parallelism()` (falling back to one), loads the saved worker preference, resolves the effective capacity, and passes it into `CoordinatorOfSimulations`. The default is `all_available`; `limited` mode uses the saved positive worker limit, clamped to current available parallelism. There is no fixed default, arbitrary maximum, or `VOLVELLE_SIMULATION_WORKER_COUNT` environment-variable override. Each worker is an independent JVM process and executes at most one trial at a time. Multiple trials from the single active simulation can execute concurrently up to the pool capacity.

Machine preferences are versioned and persisted locally in Tauri Store, outside the SQLite database. The store currently contains a `version` and `simulationWorkers` key. The preference has either `{ "mode": "all_available" }` or `{ "mode": "limited", "limit": N }` shape. A missing or invalid store preference falls back to automatic mode; inability to open the Store does not prevent startup. The Rust persistence API validates a user-selected custom limit against current process-available parallelism. A stored custom value is clamped during startup if available parallelism has subsequently decreased. Saving a preference does not resize the running pool; it is applied after restarting Volvelle. The Settings route now contains Appearance and Performance sections. The machine feature registers `get_machine_settings` and `update_simulation_worker_preference` through Tauri Specta. The response includes the machine-capabilities snapshot captured at application startup, saved worker preference, active worker capacity, and the capacity that will apply after restart. Saving validates the requested limit against that same process-available parallelism snapshot and updates only the local Store; it does not resize the running coordinator. The frontend machine data-access layer validates command results with Zod and does not access the Store file directly. The Usage section consumes the `machine-resource-usage` event for system CPU/RAM and the periodically refreshed queue-status projection for worker occupancy.

The `infrastructure::machine_resources` module provides read-only hardware capability detection and system resource monitoring. During startup, Rust primes `sysinfo` CPU counters and then publishes the `machine-resource-usage` Tauri event every two seconds with system-wide CPU utilization and memory measurements. CPU and memory measurements are informational: Volvelle does not claim to limit CPU utilization, JVM memory allocation, JVM-internal threads, or operating-system scheduling. The global simulation queue listens for these events and displays CPU and memory progress indicators; its queue-status query refreshes every two seconds for active worker occupancy/capacity. Worker count is the application-level concurrency control because it is the execution behavior Volvelle directly owns.

The `/settings` Performance section displays the read-only capability snapshot captured at application startup: CPU model, architecture, physical cores, logical processors, process-available parallelism, total/available RAM, and operating-system version. Its only editable setting is the simulation worker preference (`all_available` or `limited` with a positive integer). The UI shows the active pool capacity separately from the next-launch capacity and states that changes require a restart. The machine command contracts are declared under `features::machine`; `get_machine_settings` reads the current preference and coordinator capacity, while `update_simulation_worker_preference` validates against the shared startup capability snapshot and saves through `StateOfMachineSettings`. Run the Specta exporter after Rust contract changes to regenerate `client/src/shared/api/generated/machine/commands.ts` and `errors.ts`.


The application has two separate JVM process roles:

- **Sidecar:** starts lazily for game inspection, compilation, agent discovery, and selected-agent configuration inspection. Launching the application alone does not start it.
- **Simulation workers:** start lazily when the scheduler has an active simulation with pending trials. Healthy workers are reused across trials and simulations; workers whose process exits or whose trial transport fails are retired and replaced on a later acquisition.

The sidecar's blocking JSON-RPC waits are moved to the Tauri blocking pool so the asynchronous runtime can continue processing the sidecar's stdout responses. Do not replace these calls with synchronous waits directly on an async executor thread.

The global scheduler allows exactly one simulation to own the SQLite execution lease at a time. Trials of that simulation can overlap on separate workers. See [Architecture](architecture.md) for FIFO, pause/resume/cancel, failure, recovery, and shutdown semantics.

## Generated routes and build resources

TanStack Router generates `client/src/routeTree.gen.ts` from `client/src/routes/`. Do not edit the generated route tree by hand. Use a directory for each URL segment, `route.tsx` for directory route definitions, and `index.tsx` for index child routes. The static root Overview page is `routes/index.tsx`; the simulation queue parent loader is `routes/simulations/route.tsx` and its page is `routes/simulations/index.tsx`. Parenthesized folders are pathless organizational groups; `-`-prefixed files and folders are excluded from route generation and are used for colocated implementation and tests. Add or change route files, then allow the router plugin to regenerate the tree during development/build. For Specta API binding generation and verification, follow [API contracts and generated bindings](#api-contracts-and-generated-bindings).

`prepare-ludii-service.sh` stages the separately built production distributions under:

```text
client/src-tauri/resources/ludii-service/sidecar/lib/
client/src-tauri/resources/ludii-service/simulation-worker/lib/
```

These are build resources, not source-of-truth files. Do not commit generated runtime distributions or the local Ludii dependency to source-only archives.

## Local SQLite data and migrations

The application database is `volvelle.sqlite3` in Tauri's platform-specific application-data directory. Rust emits the scoped global Tauri event `simulation-data-changed` after committed Simulation-related mutations. Its optional Simulation/Variant IDs and scopes are invalidation hints; query commands remain authoritative. The manually maintained TypeScript payload contract is `client/src/shared/api/events.ts` because Tauri events are not part of the generated Specta command API. The payload-free `database-changed` event remains for non-simulation data flows. A native `notify` watcher observes the containing directory for sidecar creation/replacement and directly watches the database and existing SQLite sidecar files for data changes. It re-arms file watches after create/remove/rename/rescan events, coalesces event bursts, and compares `PRAGMA data_version` on a dedicated persistent connection. Only a changed version is treated as a committed update; a commit made through another SQLite connection emits a broad `simulation-data-changed` event and wakes the local simulation scheduler and lifecycle teardown waiters to re-read persisted state. The frontend registers one app-level listener, reconciles all Simulation projections once registration completes to close the startup subscription gap, and serializes/coalesces event-driven invalidations so a new commit during an active refetch is processed afterward. A trial change invalidates the Simulation detail/status, derived progress summary, trial history, and queue status; explicit summary and Simulation scopes retain their narrower behavior for other mutations. Runtime Simulation queries also refetch when the window regains focus or connectivity. Queue, status, detail, Variant-list, summary, and trial-history queries have no `refetchInterval`; query DTOs remain authoritative and event payloads are never copied into cache. SQLx applies the migrations under `client/src-tauri/migrations/` at startup. The migration directory contains one clean baseline, `001_initial_schema.sql`, which directly creates the normalized Option–Item model: projects and prototypes; `options_of_prototype` and `items_of_option`; `origin_definitions_of_prototype`, `options_of_origin_definition`, and `items_allowed_by_origin_option`; compiled variants and `option_selections_of_variant`; `origins_of_variant`; activation records; simulations; FIFO queue ordering; the execution lease; trials; and their indexes, foreign keys, checks, and lifecycle triggers. An Origin Option definition stores its `selection_mode` and `id_of_base_item`. Every Default game definition must be fixed. An `AFTER INSERT` trigger automatically adds the base Item to `items_allowed_by_origin_option`; for a fixed definition, an additional trigger prevents any other Item from being allowed. The Kotlin inspection's allowed-Item list includes the base Item, so Rust persistence inserts only the additional variation Items and relies on this trigger for the base. Variant activation is the SQL completion boundary: the activation row can be inserted only after one selection exists for every Option. Origin attribution insertion is permitted only when the complete Variant selection is allowed by every Option definition of that Origin. A Variant–Origin attribution cannot be deleted independently; it is removed with its Variant. The single partial unique index permits at most one Default game Origin; Rust validation also requires exactly one before accepting an inspection. Prototype creation inserts the complete inspection atomically, with no separate inspection-completion state. Do not add JSON copies of inspection data or effective Ludii settings. The simulation configuration JSON carries the immutable Option–Item name pairs together with the original Ludii source, source fingerprint, and Variant fingerprint.

This baseline replaces an earlier schema/migration history and is not compatible with databases carrying the previous schema or SQLx migration checksum. **Only when an existing local database was created from that earlier schema and a data migration is not being performed, close Volvelle, back up the database, and then remove `volvelle.sqlite3`, `volvelle.sqlite3-wal`, and `volvelle.sqlite3-shm` from the Tauri application-data directory before launching the current application.** This reset permanently discards local projects, prototypes, variants, simulations, and trial history. Never ask SQLx to apply the current baseline over an incompatible database.

The Rust backend, Kotlin service, and frontend currently share the structured Option–Item contract. The checked-in Specta bindings reflect the authoritative Rust declarations. Future schema changes must be added as forward migrations after `001_initial_schema.sql`; do not rewrite the baseline once it has been applied to a retained or shared database.

The database uses SQLite foreign keys and WAL mode. The connection pool configures a busy timeout and disables `trusted_schema` for every connection. Keep write transactions short, especially for queue/lease changes, trial claims, and deletion. Never hold a SQLite transaction while a Kotlin worker executes a trial.

Project deletion has an additional lifecycle requirement. The Rust command asks the simulation coordinator to cancel all simulations nested under the project and waits for worker-control release before persistence deletes anything. Persistence then obtains an immediate write transaction and rechecks that no descendant simulation is non-terminal. Terminal simulation rows are deleted first because their variant foreign key is `ON DELETE RESTRICT`; each row's trial history cascades. The project is deleted only after that check, allowing existing foreign keys to cascade through prototypes, option definitions, origin definitions, and variants. The command retries this sequence a bounded number of times if a new simulation races with deletion. Do not replace this coordination with a direct project-row delete or a blanket cascade that bypasses worker shutdown.

Variant deletion follows the same lifecycle boundary at a narrower scope. The Rust command asks the simulation coordinator to cancel every simulation belonging to that variant and waits for their worker-control entries to be released. Persistence then obtains an immediate write transaction, rechecks that no simulation is non-terminal, deletes terminal simulation rows (which cascade to their trial history), and finally deletes the variant. The command retries a bounded number of times if a new simulation races with deletion. The variant details confirmation must explain that its simulation and trial history are also permanently deleted and that unfinished simulations are cancelled first. Do not delete the variant directly while a simulation worker can still own it.

## Working in the codebase

The [Architecture guide](architecture.md#4-application-routes-and-frontend-composition) is the source of truth for module ownership, import direction, route composition, query/loading boundaries, and collection/detail presentation. Keep route-specific UI beside its route, domain behavior inside its feature, and shared code limited to stable cross-feature infrastructure.

### Naming and code style

- Use sentence case for all prose and user-facing or diagnostic copy, including headings, buttons, labels, helper text, accessibility names, API operation/resource descriptions, validation messages, and backend errors. Capitalize only the first word and proper names; write domain terms such as project, prototype, variant, simulation, option, item, origin definition, and ruleset as ordinary lowercase nouns elsewhere. Preserve exact casing for proper names and display labels supplied by Ludii. The designated default origin display name is `Default game`.
- Use PascalCase for Rust/Kotlin types and TypeScript components/types; use `snake_case` for Rust fields/functions and `camelCase` for Kotlin/TypeScript fields/functions. Use `snake_case` for Rust source filenames, `PascalCase` for Kotlin source filenames, and kebab-case for frontend source filenames. A Kotlin file containing a single top-level class should be named after that class; files containing multiple declarations should use a descriptive PascalCase filename.
- Use `tabular-nums` for visible numeric values that users compare or scan, including counts, indices, player numbers, durations, percentages, limits, result statistics, and numeric form inputs/counters. Apply it only to numeric glyphs and mathematical separators, preferably in a dedicated span when adjacent to a label or unit. Keep words and unit suffixes outside that span; dates, opaque identifiers, and arbitrary text do not need it.
- Prefer noun-first relationship names such as `nameOfGame`, `countOfPlayers`, `slotOfAgent`, and `totalThinkingTimeInMilliseconds`. For components and types, lead with the semantic head noun and express its relationship with a preposition. Tauri API contract types follow the operation-oriented conventions in [Tauri API contracts and generated bindings](#tauri-api-contracts-and-generated-bindings): requests use `RequestTo<Action><Subject>`, responses use `ResponseOf<Subject><Purpose>`, and distinct collection projections use contextual names such as `PrototypeInProjectList` or `ProjectInListOfProjects`. Do not introduce entity-mirror names such as `DtoOfProject` or vague `DtoOfProjectSummary` types. Avoid generic role nouns such as `Component` or `Content` when the actual responsibility can be named, and avoid reversed or unnecessarily nested constructions. Use `count` for quantities and `number` for an individual player's index.
- Name user-facing pages by the user's intention: `PageToListProjects`, `PageToCreateProject`, `PageToEditProject`, and `PageToViewProjectDetails`. Use `ViewTo<Action><Subject>` for route-level action views where the action reads naturally (`ViewToListProjects`, `ViewToCreateProject`, `ViewToEditProject`); use `ViewOf<Subject>` for read-only detail/settings views (`ViewOfProjectDetails`, `ViewOfSettings`). Name route error callbacks `ErrorStateForRouteTo<Action><Subject>` or `ErrorStateForRouteToView<Subject>Details`, according to the route's purpose. Keep `Route` as the TanStack file-route variable name.
- Keep verb-first names for operations and hooks (`createProject`, `handleSubmit`, `useSimulationDetails`, `useAgentConfigurationsForAssignments`); noun-first naming applies to components, types, and values rather than actions.
- In Kotlin transport/diagnostic DTO packages, the package and type role already establish transport context. Prefer domain-specific names such as `Option`, `LudiiRegisteredAgent`, and `LudiiSimulationProbe` instead of redundant `DtoOf...` prefixes. Keep `RequestTo...` and `ResponseOf...` names for operation contracts, where the direction/purpose is meaningful.
- Cross-layer contract renames are breaking changes and must be completed from the authoritative backend declaration through generated Specta bindings to every frontend consumer in the same change. Do not preserve the old generated name through frontend import aliases or compatibility type aliases. Change Rust source first, regenerate bindings with `export_bindings`, and update consumers to import the generated name directly. Never edit generated bindings by hand.
- TanStack Router route-option declarations may require a deliberate non-alphabetical key order for TypeScript inference. Keep the narrow `/* oxlint-disable sort-keys */` scoped to the affected `const Route = createFileRoute(...)` declaration and explain why the order must be preserved; do not reorder those options merely to satisfy `sort-keys`.
- Prefer direct imports from defining modules. Do not add barrel files solely to shorten imports. Keep `shared/components/ui/` close to its upstream shadcn implementation; compose those primitives rather than introducing application-specific behavior there.
- Rust entities use `build(attributes)` for new values and `reconstitute(id, attributes)` for persisted identity. Keep constructor inputs in named structs rather than long positional argument lists.

### Test design

Test behavior at the boundary that owns it: frontend tests for schemas, API adaptation, query/cache behavior, route loading, hooks, and rendered interactions; Rust tests for domain rules, persistence, scheduling, lifecycle, and worker coordination; Kotlin tests for Ludii integration, JSON-RPC, and process isolation.

Prefer real boundary objects where practical (for example, a real QueryClient for query-state tests), deterministic fixtures, fake workers, barriers, and injectable dependencies. Avoid long sleeps, duplicated tests of shared aliases, and tests that assert only implementation details without protecting observable behavior. Keep tests beside the code they cover using `*.test.ts` or `*.test.tsx`; the `-` route convention keeps them out of route generation.

Concurrency tests and parallel-execution tests prove different things: fake-worker barriers verify overlapping work and scheduler ordering, while separate JVM processes verify the process boundary. Benchmarks—not concurrency tests—are required to establish throughput or speedup.

## Create an archive of the committed source revision

```sh
git archive \
        --worktree-attributes \
        --format=zip \
        --output=volvelle.zip \
        HEAD
```

`git archive HEAD` includes the committed revision only. It does not include uncommitted edits or untracked files. The current simulation creation, lifecycle, notification, and recovery behavior is documented in the [Architecture guide](architecture.md); packaged multi-window and two-process acceptance is described in [Packaged simulation acceptance](#packaged-simulation-acceptance).
