# Development guide

Commands are shown relative to the repository root unless a section explicitly changes directory.

## Prerequisites

| Tool | Requirement | Source of truth |
| --- | --- | --- |
| Node.js | `^22.18.0`, `^24.11.0`, or `>=26.0.0` | `client/package.json` |
| pnpm | Version in `client/package.json` | `packageManager` |
| Rust | Stable toolchain (1.94 or newer; required by the Tauri single-instance and dialog plugins) | `client/src-tauri/rust-toolchain.toml` |
| Java | JDK 25 or newer, including `java` and `jar` | `ludii-service/build.gradle.kts` |
| Gradle | Wrapper-managed version | `ludii-service/gradle/wrapper/gradle-wrapper.properties` |
| Ludii | Pinned `Ludii-1.3.14.jar` (tracked; omitted from source archives) | `ludii-service/ludii-worker/libs/` |
| Native libraries | Tauri 2 prerequisites for the host OS | Tauri platform requirements |

The compiled Ludii JAR is pinned at:

```text
ludii-service/ludii-worker/libs/Ludii-1.3.14.jar
```

The root `.gitattributes` marks this exact binary `export-ignore`: normal Git checkouts include the tracked dependency, but source archives created with `git archive` omit it. In an existing checkout where the JAR is already present but was previously ignored, add it to Git once after applying the repository ignore-rule update:

```sh
git add ludii-service/ludii-worker/libs/Ludii-1.3.14.jar
```

When building from a source ZIP rather than a Git checkout, supply the pinned JAR at that path. The matching Ludii source JAR is optional and is not consumed by the build. Do not modify the compiled Ludii JAR; implement integration behavior around its public APIs.

## Install frontend dependencies

```sh
cd client
corepack enable
pnpm install
```

Use a Node and pnpm version supported by `client/package.json`.

## Run the desktop application

From `client/`:

```sh
pnpm tauri dev
```

Tauri's `beforeDevCommand` prepares the Kotlin `:ludii-worker` distribution, regenerates Rust-owned Specta TypeScript bindings, and starts the frontend development server before launching the desktop application. Debug builds resolve the worker from the freshly staged `client/src-tauri/resources/ludii-service/runtime/lib` directory before considering bundled resources, so an older packaged worker cannot shadow the current development build.

`pnpm dev` starts only the frontend. It does not start Tauri commands, Rust persistence, or the Ludii worker, and it does not enable the dev-invoke transport gate. The Tauri CLI scripts set `VITE_DEV_INVOKE_ENABLED=1` for an external-browser session; native Tauri WebView mode bypasses the gate.

### Headless browser development

To use the frontend from an external browser, start the Tauri application with the headless dev-invoke mode and open the Vite URL (`http://localhost:1420`). The Tauri window remains running as the relay for Rust-to-browser events, although the window is hidden:

```sh
cd client
pnpm tauri:headless dev
```

The frontend waits for the dev-invoke server's `GET /metadata` endpoint (port `3030` by default) and confirms the metadata-selected webview exists before mounting the router or Simulation event subscriptions. The HTTP listener can start before the Tauri window, so an HTTP 200 alone is not sufficient. It shows a connecting/reconnecting screen while the bridge is unavailable, checks readiness periodically, and restores listeners plus a scoped data reconciliation after reconnection. Native Tauri WebView mode bypasses this headless-browser gate and continues to use native IPC directly.

For a non-default bridge URL, set `VITE_DEV_INVOKE_URL` in the frontend environment, for example `VITE_DEV_INVOKE_URL=http://localhost:3031`. It must match `DEV_INVOKE_PORT`; the same URL is used for the metadata readiness check and `setupDevInvoke`. When launching the browser transport outside the Tauri CLI scripts, also set `VITE_DEV_INVOKE_ENABLED=1`. The bridge is a development-only command transport and must remain bound to loopback.

Frontend development uses the real Rust command API. There are no runtime scenario overrides, forced query-error URL parameters, mock Variant data source, or in-app TanStack Devtools panels; query and component edge cases belong in focused automated tests.

On first launch, the desktop app acquires single-instance ownership and creates a new `volvelle-v1/` directory under Tauri's application-data directory. It stores `workspace.sqlite3`, `simulation-runs.sqlite3`, and machine settings there, and applies the two independent SQLx migrations. A second launch focuses the existing window. The previous `volvelle.sqlite3` database and old settings remain untouched as a reference; this incompatible redesign does not automatically import or migrate old data.

The Settings page can create a backup in a user-selected parent directory or restore a selected backup folder. Keep backups outside Volvelle's `volvelle-v1/` application-data directory; that directory is replaced during restoration. Backups are not encrypted. The self-contained folder records the applied SQLx migration IDs (the initial v1 migration in each database) and SHA-256 hashes for accidental-corruption detection; it does not introduce a separate schema or API versioning layer. Restore stages and validates the folder, then restarts Volvelle so the databases can be replaced before SQLite connections are opened. A backup from a different database schema is rejected; restore does not migrate data.

To build a desktop package, run from `client/`:

```sh
pnpm tauri build
```

The preparation script builds and stages the single Kotlin worker distribution and regenerates the Tauri API bindings before packaging.

## Source archives and Git metadata

Create a source archive from a committed revision at the repository root:

```sh
git archive --worktree-attributes --format=zip --output=volvelle.zip HEAD
```

`.gitignore` describes local files that should not be tracked, including environment secrets, editor/OS state, package caches, build outputs, unpinned local JARs, generated archives, and local game data. Example environment templates remain tracked. `AGENTS.md` is tracked and included in source archives so repository-specific agent instructions travel with the code. `.gitattributes` omits generated build/cache output and the pinned Ludii runtime JAR from source exports even though that JAR remains tracked in Git. The Git ignore rules do not remove files that are already tracked. For a checkout that previously committed generated archive outputs, untrack those paths once while keeping local copies:

```sh
git rm --cached --ignore-unmatch client/client.zip tree.txt
```

The root `.gitignore`, `.gitattributes`, and `.editorconfig` remain part of source archives because they describe the repository's file hygiene, archive behavior, and formatting conventions. Shared editor recommendations under `client/.vscode/` also remain included.

## Tauri API contracts and generated bindings

Rust command declarations are authoritative. Tauri Specta generates the TypeScript transport bindings. Feature API adapters should call those generated functions rather than invoking Tauri commands by string name. Runtime registration and per-feature binding exports share the same feature-group command declarations in `app/setup.rs`; keep each command listed once. Change the Rust command/DTO source first, then regenerate bindings from `client/`:

```sh
cargo run --manifest-path src-tauri/Cargo.toml --bin export_bindings
```

Review generated changes and commit them when the contract changes. Do not hand-edit generated files or silence an exporter error. Specta does not represent wide Rust integer types as JavaScript numbers without precision loss; use fixed-width supported counts or decimal strings where exact 64-bit precision is required.

## Kotlin worker

The Kotlin project contains a single production module:

```sh
cd ludii-service
./gradlew ktlintFormat ktlintCheck detekt
./gradlew test
```

The Gradle application is `:ludii-worker`; its installed distribution is under `ludii-worker/build/install/ludii-worker/`. The worker uses JSON-RPC over stdio and the JDK `CompletableFuture` API. Ludii Trial execution is synchronous on the Kotlin executor; Rust owns the single concurrency ceiling through its Tokio semaphore. Set `VOLVELLE_JVM_MAX_HEAP_MIB` to configure the JVM maximum heap in MiB (default `1536`; accepted range `512`–`65536`). This limits the Java heap, not total process memory.

## Full checks

See [Testing](testing-and-performance.md) for product test scope and commands. Run the configured formatting, lint, type-check, and tests without disabling or weakening rules. State clearly when a check could not run because a required toolchain or local Ludii dependency was unavailable.
