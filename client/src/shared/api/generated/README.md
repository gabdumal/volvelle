# Generated Tauri contracts

This directory is populated by `pnpm tauri:bindings`. The Rust `tauri-specta` builder is the single source of truth for command bindings, contract types, and exported constants. One Specta `Layout::Files` export generates `index.ts` plus module-grouped type files under `client_lib/`.

The generated files are included as a bootstrap snapshot and can be reproduced from Rust. Do not edit them manually.
