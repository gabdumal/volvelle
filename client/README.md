# Volvelle client

## Build ludii-adapter

```bash
cd ../ludii-adapter
./gradlew :app:installDist
```

## Link ludii-adapter

```bash
./linking.sh
```

## Development toolchain

This project uses [Vite+](https://viteplus.dev/) for development, formatting,
linting, and type checking. Oxfmt handles code formatting, Tailwind CSS class
sorting, and import declaration sorting. Oxlint handles native ESLint-core,
TypeScript, and React rules. No ESLint-compatible JavaScript plugin bridge is
configured.

Install dependencies with `pnpm install`, then use:

- `pnpm dev` — start the Tauri/Vite development workflow.
- `pnpm check` — run Oxfmt, Oxlint, and TypeScript checks.
- `pnpm check:fix` — apply safe formatting and lint fixes.
- `pnpm format:check` — check formatting only.
- `pnpm lint` — lint only.
- `pnpm typecheck` — type-check only.
- `pnpm build` — generate Tauri bindings, type-check, and build.

Vite+ 1.7 requires Node.js `^22.18.0 || ^24.11.0 || >=26.0.0`.
