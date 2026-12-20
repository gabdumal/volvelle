# Development

## Requirements

- Node.js and pnpm versions supported by `client/package.json`.
- Rust 1.90 or newer, as required by `tauri-plugin-store` 2.5.1.
- JDK 25 or newer (the full JDK, including the `jar` tool).
- The pinned Ludii 1.3.14 binary JAR at `ludii-service/ludii-worker/libs/Ludii-1.3.14.jar`. The separate source JAR is not a build dependency.

## Install frontend dependencies

```sh
cd client
corepack enable
pnpm install
```

## Run Volvelle

```sh
cd client
pnpm tauri dev
```

The Tauri preparation command builds the Kotlin worker, exports Rust-owned Specta bindings, and starts the frontend. `pnpm dev` starts only Vite; it does not provide Rust commands or the Ludii worker.

For external-browser development, use:

```sh
cd client
pnpm tauri:headless dev
```

The Tauri window remains the native command/event relay. Open the Vite URL in the browser. The development bridge waits until its metadata endpoint and target webview are ready. Native Tauri WebView mode bypasses this bridge and uses local IPC directly.

## Application data

The application stores all non-database persistent settings in `preferences.json` in Tauri's application-data directory; the file is created when the first preference is saved. Theme, sidebar expansion, and the last selected Prototype Details tab are accessed through the Tauri Store plugin. The frontend provider exposes a read-only React snapshot for rendering and subscribes to shared Store changes. Preference writes update the Store and explicitly call `save()`; the frontend provider maintains no additional persistence cache or write queue. Rust stores the user-selected Trial-slot ceiling in the same Store under `machine.settings` as its direct typed value, without a schema-version wrapper. The Store is the single source of truth, with automatic saving disabled so each write explicitly calls `save()`; Rust reads the preference from it for startup and commands rather than keeping a second in-memory copy. If the Store key is absent or invalid, the preference defaults to all available CPU parallelism. The frontend does not access this execution setting directly; it is exposed through Rust commands and TanStack Query. Browser `localStorage` is not used for persistent application preferences. Existing browser-stored theme and sidebar values are not imported into the store. The application uses one SQLite database at `database/volvelle.sqlite3` and one SQLx migration history. Previous application-data layouts are not imported or migrated. Launching Volvelle again while it is already open creates another native window in the existing application process; the windows share the same Rust state, database connection pool, and Simulation scheduler.

## TanStack APIs

The frontend uses the versions resolved by `client/pnpm-lock.yaml` (React Query 5.108.7 and React Router 1.171.0 in this checkout). Use the matching major-version documentation. For Query v5, route loaders execute cached queries with `queryClient.query`; do not introduce the deprecated `fetchQuery`, `fetchInfiniteQuery`, `prefetchQuery`, `prefetchInfiniteQuery`, `ensureQueryData`, or `ensureInfiniteQueryData` methods. Observer-only settings such as polling belong on `useQuery`/`useSuspenseQuery`, not on the `QueryClient.query` options passed by a route loader. Router route options must follow the documented inference-sensitive order, with `loaderDeps` before `loader`.

## Tauri API bindings

Rust command declarations are authoritative. Incoming command DTOs reject unknown fields, and Tauri Specta generates the TypeScript transport bindings. Zod validates user-entered form data; it is not a second copy of the Rust IPC schema. After changing commands or DTOs, regenerate from `client/`:

```sh
cargo run --manifest-path src-tauri/Cargo.toml --bin export_bindings
```

Do not hand-edit generated files.

## Kotlin worker

The Kotlin project has one production module, `:ludii-worker`. It uses JSON-RPC over stdio and the JDK `CompletableFuture` API. Ludii Trial execution is synchronous on the Kotlin executor; Rust owns Trial concurrency through one Tokio semaphore. One supervised JVM serves concurrent Trial requests; do not start one JVM per Trial. Each request must load a fresh configured `Game`, construct a fresh Ludii `Trial` and root `Context`, and create fresh AI instances for its assigned agent slots. Immutable source/option metadata may be cached, but mutable game and agent state may not be shared across Trials. See [Architecture](architecture.md#trial-execution-independence).

Set `VOLVELLE_JVM_MAX_HEAP_MIB` to configure the JVM maximum heap in MiB (default `1536`; accepted range `512`–`65536`). This limits the Java heap, not total process memory.

## Build

```sh
cd client
pnpm build
```

```sh
cd client/src-tauri
cargo check
```

```sh
cd ludii-service
./gradlew :ludii-worker:installDist
```

These commands compile the application; they are not an invitation to expand test matrices, benchmarks, or calibration projects. Architectural decisions come from the application's requirements and ownership rules.

## Internal contracts

The desktop and worker are developed and shipped together and use one current internal contract, without Volvelle API version fields or runtime version negotiation. Rust strictly decodes Tauri requests and worker responses; Kotlin strictly decodes worker requests. Each receiving side validates once, while the sending side serializes its typed representation. Do not duplicate IPC schema validation in TypeScript or add compatibility readers, aliases, permissive unknown-field handling, or alternate-format negotiation. When an internal DTO changes during active development, update the participating layers together and regenerate Specta bindings; existing local data may be discarded. SQLx migrations remain sequential because they evolve the SQLite schema, independently of the unversioned application and worker contracts.


## Ludii dependency licensing

The pinned Ludii 1.3.14 distribution and its supplied source archive identify Ludii as **CC BY-NC-ND 4.0**. The official [Ludii downloads page](https://ludii.games/download.php) states this licensing condition, and the source archive includes the license notice. The [CC BY-NC-ND 4.0 legal code](https://creativecommons.org/licenses/by-nc-nd/4.0/legalcode) permits non-commercial reproduction and permits producing/reproducing Adapted Material for non-commercial purposes, but does not grant permission to share that adapted material. The license notice identifies Cameron Browne (`cambolbro@gmail.com`) as the contact for permission to distribute modified forms. The project's academic and non-commercial intent is relevant to the NonCommercial condition, but the actual use and distribution context still matters; the academic label alone is not a legal determination.

Volvelle is licensed under [AGPL-3.0](https://www.gnu.org/licenses/agpl-3.0.html) (see `client/LICENSE`). Volvelle's license does not replace or relax the separate license applicable to Ludii. Do not publish or distribute a modified Ludii source archive, patch, or binary as part of Volvelle without explicit permission or another license grant from the relevant rights holder. Do not assume that placing components in separate JARs or processes, or using JSON-RPC, by itself resolves whether a combined distribution is an aggregate or a derivative work. Distribution and integration compatibility should receive a legal review; this document records engineering constraints, not legal advice.

The default engineering approach is to use the unmodified, pinned Ludii binary under its existing terms. If a change to Ludii becomes necessary, first investigate an upstream contribution or request written permission covering the specific modification and its intended distribution. A private non-commercial adaptation may be possible under CC BY-NC-ND 4.0, but it must not be shared under that license without additional permission. Third-party notices embedded in the Ludii JAR remain separately applicable to their respective components.
