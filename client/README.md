# Volvelle

Volvelle is a local-first desktop workspace for tabletop game designers. It organizes Projects, immutable-source Prototypes, and the generated Variants that belong to each Prototype.

## Development

The pnpm project is this directory. Use the Node.js and pnpm versions supported by `package.json`, Rust/Cargo, and the Tauri platform prerequisites.

```sh
pnpm install
pnpm tauri dev
```

`pnpm dev` starts only the frontend. It does not prepare the Kotlin Ludii sidecar or regenerate Rust/Specta bindings. Tauri development and build commands run the preparation and binding-export steps configured in `src-tauri/tauri.conf.json`.

The sidecar requires Java 25+ and the local Ludii 1.3.14 JAR. See the [sidecar README](../ludii-service/README.md) before building the desktop application.

## Checks

```sh
pnpm check
pnpm test
pnpm build
```

Rust checks run from `src-tauri/`:

```sh
cargo fmt --check
cargo test
cargo check
```

Kotlin build and test commands are documented in the sidecar README. Do not edit `src/shared/api/generated/` manually; update the Rust contracts and regenerate the Specta bindings instead.

## Documentation

- [Architecture and ownership](docs/architecture.md)
- [Code naming conventions](docs/naming-conventions.md)
- [Shared DataTable system](src/shared/components/collections/data-table/README.md)
- [Variant frontend behavior](src/features/variants/README.md)
- [Rust entity construction conventions](src-tauri/src/features/conventions-of-entity-api.md)
- [Rust Variant domain and catalogue generation](src-tauri/src/features/variants/README.md)
- [Cartero requests and environment setup](requests/README.md)
