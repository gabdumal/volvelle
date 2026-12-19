# Development

## Requirements

- Node.js and pnpm versions supported by `client/package.json`.
- Rust toolchain supported by `client/src-tauri`.
- JDK supported by the Kotlin Gradle project.
- The pinned Ludii 1.3.14 dependency expected by `ludii-service/ludii-worker`.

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

A fresh installation creates `volvelle-v2/volvelle.sqlite3` and the machine-settings file in Tauri's application-data directory. The application uses one SQLite database and one SQLx migration history. Previous application-data layouts are not imported or migrated.

The Settings page can create a backup in a selected parent directory or restore a selected backup folder. Backups contain one database snapshot, machine settings, and a manifest. Keep backups outside the application's `volvelle-v2/` directory. Restore requires a backup created with the same database migration version and restarts the application before installing it.

## TanStack APIs

The frontend uses the versions resolved by `client/pnpm-lock.yaml` (React Query 5.108.7 and React Router 1.171.0 in this checkout). Use the matching major-version documentation. For Query v5, route loaders execute cached queries with `queryClient.query`; do not introduce the deprecated `fetchQuery`, `fetchInfiniteQuery`, `prefetchQuery`, `prefetchInfiniteQuery`, `ensureQueryData`, or `ensureInfiniteQueryData` methods. Observer-only settings such as polling belong on `useQuery`/`useSuspenseQuery`, not on the `QueryClient.query` options passed by a route loader. Router route options must follow the documented inference-sensitive order, with `loaderDeps` before `loader`.

## Tauri API bindings

Rust command declarations are authoritative. Tauri Specta generates the TypeScript transport bindings. After changing commands or DTOs, regenerate from `client/`:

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
