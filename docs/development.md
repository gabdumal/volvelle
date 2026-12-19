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

The application stores preferences in `preferences.json` in Tauri's application-data directory; the file is created when the first preference is saved. The database and machine settings are stored in `volvelle-v2/volvelle.sqlite3` and `volvelle-v2/machine-settings.json`. Theme, sidebar expansion, and the last selected Prototype Details tab are accessed through the Tauri Store plugin; browser `localStorage` is not used for persistent application preferences. Existing browser-stored theme and sidebar values are not imported into the new store. The application uses one SQLite database and one SQLx migration history. The machine-settings file declares `schemaVersion: 1` and is decoded as one strict schema; an invalid or unsupported file falls back to the default preference rather than being interpreted as an older format. Previous application-data layouts are not imported or migrated.

The Settings page can create a backup in a selected parent directory or restore a selected backup folder. Backups contain one database snapshot, v1 machine settings, and a strict v1 manifest. Unknown manifest fields and other format versions are rejected. Keep backups outside the application's `volvelle-v2/` directory. Restore requires the same database migration version and restarts the application before installing the staged data. Earlier backup formats are not supported.

## TanStack APIs

The frontend uses the versions resolved by `client/pnpm-lock.yaml` (React Query 5.108.7 and React Router 1.171.0 in this checkout). Use the matching major-version documentation. For Query v5, route loaders execute cached queries with `queryClient.query`; do not introduce the deprecated `fetchQuery`, `fetchInfiniteQuery`, `prefetchQuery`, `prefetchInfiniteQuery`, `ensureQueryData`, or `ensureInfiniteQueryData` methods. Observer-only settings such as polling belong on `useQuery`/`useSuspenseQuery`, not on the `QueryClient.query` options passed by a route loader. Router route options must follow the documented inference-sensitive order, with `loaderDeps` before `loader`.

## Tauri API bindings

Rust command declarations are authoritative. Incoming command DTOs reject unknown fields, and Tauri Specta generates the TypeScript transport bindings. Zod validates user-entered form data; it is not a second copy of the Rust IPC schema. After changing commands or DTOs, regenerate from `client/`:

```sh
cargo run --manifest-path src-tauri/Cargo.toml --bin export_bindings
```

Do not hand-edit generated files.

## Kotlin worker

The Kotlin project has one production module, `:ludii-worker`. It uses JSON-RPC over stdio and the JDK `CompletableFuture` API. Ludii Trial execution is synchronous on the Kotlin executor; Rust owns Trial concurrency through one Tokio semaphore.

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

## Versioned contracts

The active-development contract is v1 across the SQLite schema, machine-settings file, backup manifest, Tauri command/DTO surface, and Ludii worker JSON-RPC DTOs. Rust strictly decodes Tauri requests and worker responses; Kotlin strictly decodes worker requests. Each receiving side validates once, while the sending side serializes its typed representation. Do not duplicate IPC schema validation in TypeScript. Do not add compatibility readers, aliases, permissive unknown-field handling, or older-version negotiation. Optional fields and product defaults remain valid when they are explicitly part of the v1 contract. When a contract changes during active development, update all participating layers together and regenerate Specta bindings; existing local data and backups may be discarded.
