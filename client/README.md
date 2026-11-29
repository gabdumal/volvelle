# Volvelle

Volvelle is a local-first desktop workspace for tabletop game designers. It supports Projects, immutable-source Prototypes, and generated Variants.

## Current scope

- **Projects:** create, view, edit, search, and delete game-design workspaces.
- **Prototypes:** create from a `.lud` file, view, edit metadata, and delete. The file is read as text; its original file and metadata are not stored. Source content cannot be changed after creation.
- **Variants:** generated configurations belong to a Prototype. The Variants tab supports browsing included configurations and managing their activation. Each Variant has a Detail route and an Edit route for its optional name and notes. Simulation, results, and analysis are not implemented yet.

See [Architecture](docs/architecture.md) for current ownership, data rules, and application flows. See [the Ludii sidecar README](../ludii-service/README.md) for its current implementation status.

## Quick start

The pnpm project is in `client/`. Use Node.js and pnpm versions supported by `package.json`, Rust/Cargo, and the Tauri platform prerequisites.

The Tauri development/build commands also build and stage the Kotlin sidecar. Check the [sidecar build prerequisites](../ludii-service/README.md#build) first; they include Java 25+ and the local Ludii 1.3.14 JAR.

```sh
cd client
pnpm install
pnpm tauri dev
```

`pnpm dev` starts the frontend only. It does not prepare the sidecar or regenerate the Rust/Specta bindings. `pnpm tauri dev` and `pnpm tauri build` run the preparation and binding-export steps configured in `src-tauri/tauri.conf.json`.

## Checks

Run frontend checks from `client/`:

```sh
pnpm check
pnpm test
pnpm build
```

Run Rust checks from `client/src-tauri/`:

```sh
cargo fmt --check
cargo test
cargo check
```

Kotlin build and test commands are documented in the [sidecar README](../ludii-service/README.md).

Do not edit `src/shared/api/generated/` manually. Those files are generated from Rust contracts by the Tauri/Specta export step.

For local Cartero requests, see [requests/README.md](requests/README.md).
