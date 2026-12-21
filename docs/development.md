# Development

## Requirements

- Node.js and pnpm versions supported by `client/package.json`.
- Rust 1.90 or newer, as required by `tauri-plugin-store` 2.5.1.
- JDK 25 or newer (the full JDK, including the `jar` tool).
- The pinned Ludii 1.3.14 binary JAR at `ludii-service/ludii-worker/libs/Ludii-1.3.14.jar`. The separate source JAR is not a build dependency.
- macOS 11.0 or newer for development and packaged builds. The frontend uses BigInt and targets Safari 14 on WebKit-based platforms; macOS 11.0 ships Safari 14. Windows continues to target Chrome 105 through WebView2.

The frontend entry module avoids top-level `await` so its startup remains compatible with the Safari 14 baseline. Keep the production build target and the declared macOS minimum version aligned when introducing browser features with newer runtime requirements. Linux builds use the WebKitGTK runtime required by Tauri 2.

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

Volvelle stores preferences in the Tauri Store and domain data in one SQLite database. It does not import browser `localStorage` or older application-data layouts. Persistence ownership and runtime behavior are described in [Architecture](architecture.md#persistence).

## Naming and terminology

Use the domain-first names and relationship forms described in [Naming conventions](naming-conventions.md). Keep registered agent strategies, participants, per-trial AI instances, and game players distinct in every layer. Rust DTOs are authoritative for Tauri IPC; their domain names must already be correct before Specta generates TypeScript bindings. Kotlin JSON-RPC DTOs and SQLite records use the same domain terms with their language-specific casing. Do not translate between synonymous boundary and internal names.

## TanStack APIs

The frontend uses the versions resolved by `client/pnpm-lock.yaml` (React Query 5.108.7 and React Router 1.171.0 in this checkout). Use the matching major-version documentation. For Query v5, route loaders execute cached queries with `queryClient.query`; do not introduce the deprecated `fetchQuery`, `fetchInfiniteQuery`, `prefetchQuery`, `prefetchInfiniteQuery`, `ensureQueryData`, or `ensureInfiniteQueryData` methods. Observer-only settings such as polling belong on `useQuery`/`useSuspenseQuery`, not on the `QueryClient.query` options passed by a route loader. Router route options must follow the documented inference-sensitive order, with `loaderDeps` before `loader`.

## Tauri API bindings

Rust command declarations are authoritative. Incoming command DTOs reject unknown fields, and Tauri Specta generates the TypeScript transport bindings. Zod validates user-entered form data; it is not a second copy of the Rust IPC schema. After changing commands or DTOs, regenerate from `client/`:

```sh
cargo run --manifest-path src-tauri/Cargo.toml --bin export_bindings
```

Do not hand-edit generated files.

## Kotlin worker

The Kotlin project has one production module, `:ludii-worker`. It uses JSON-RPC over stdio and the JDK `CompletableFuture` API. Trial orchestration runs on worker threads and supervises Ludii's non-blocking model steps using readiness checks and interruption checkpoints; Ludii manages AI threads within each step, while Rust owns concurrency admission between trials. See [Architecture](architecture.md#simulation-execution) for the execution contract.

Configure the maximum heap of the shared Ludii JVM in Settings → Execution resources (default `1536` MiB; minimum `512` MiB; application ceiling `65536` MiB). The hardware-based capacity is detected total system memory less a reserve equal to the greater of 2 GiB or 25% of memory, leaving room for the operating system, native JVM allocations, and other applications. The settings page distinguishes that capacity, the heap ceiling active in the current session, and the effective saved value for the next launch. A preference above a newly detected capacity is clamped for the next JVM launch. If memory cannot be measured, heap editing is disabled and startup uses the default. If detected memory cannot support the minimum heap and reserve, startup uses the minimum supported heap and heap editing is disabled. The estimate is a configuration ceiling, not a guarantee of free memory while other applications are running. The saved value is applied on the next Volvelle launch. It limits Java heap, not total process memory; native JVM allocations are additional. All concurrent trials share this one heap.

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

The desktop and worker share one current contract without runtime version negotiation. Keep boundary validation in the receiving Rust or Kotlin layer. Use the same domain property names at every boundary. When Rust command DTOs change, regenerate Specta bindings; do not hand-edit generated files. The early-development database is created from one complete initial schema, not upgraded through a compatibility migration chain. When an intentional architectural change replaces that schema, delete the local SQLite database and start fresh; do not add old-data conversion or fallback readers.

## Licensing

See [Licensing](licensing.md) for the licenses that apply to Volvelle and its Ludii dependency, plus the project's distribution constraints.
