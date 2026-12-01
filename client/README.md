# Volvelle desktop client

This directory is the pnpm workspace and Tauri application. The React/TypeScript frontend is in `src/`; the Rust/Tauri backend is in `src-tauri/`.

For the complete system architecture, domain rules, and implementation status, start with the [repository README](../README.md), [canonical documentation](../docs/), [simulation implementation status](../docs/simulations-implementation-status.md), and the [Phase 2 → Phase 3 handoff](../docs/phase-2-to-phase-3-handoff.md).

## Run

Use a supported Node.js release, pnpm 12.23.0, Rust stable, Java 25+, and the local Ludii 1.3.14 JAR described in the [development guide](../docs/development.md).

```sh
pnpm install
pnpm tauri dev
```

`pnpm tauri dev` prepares the Kotlin sidecar distribution and regenerates Rust/Specta TypeScript bindings before starting Vite. `pnpm dev` alone starts only the frontend server.

## Checks

```sh
pnpm check
pnpm test
pnpm build
```

Run Rust checks from `src-tauri/` with `cargo fmt --check`, `cargo test`, and `cargo check`. Run Kotlin sidecar tests and packaging from `../ludii-service/` with `./gradlew test` and `./gradlew :app:installDist`.
