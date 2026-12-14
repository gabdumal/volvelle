# Coding Agent Guide

Use this file as the short operational guide for repository work. Human-facing setup, architecture, API contract rules, and domain explanations belong in `docs/`; consult those sources instead of duplicating them here.

## Workflow

1. **Establish context.** Read the relevant route/symbol and its callers. For cross-layer behavior, trace only the necessary path through UI, feature/data access, generated contracts, backend, and persistence. Inspect nearby tests and fixtures. Treat the current checkout as authoritative.
2. **Respect decisions.** Implement only what the user authorized. Preserve explicitly deferred decisions and unrelated working-tree changes. Search for usages before changing shared APIs or conventions. Follow [the architecture guide](docs/architecture.md) for domain ownership, persistence, runtime boundaries, and the approved single-JVM design. Follow [the development guide](docs/development.md) for setup, Specta generation, API contract conventions, lint rules, checks, and Kotlin conventions. Follow [Testing and performance](docs/testing-and-performance.md) for workload certification, campaign artifacts, resource policy, and the benchmark gate. Do not create entity-mirror DTOs or collection wrappers.
3. **Edit at the source.** Update authoritative code before generated/derived output, then use the repository's generator. Prefer root-cause fixes and existing patterns over casts, duplicate abstractions, or local workarounds.
4. **Validate narrowly, then broadly.** Run the closest relevant tests/checks first; run broader checks when practical. Inspect the final diff for unintended changes. Report commands that were skipped and why.
5. **Deliver exactly one patch file and nothing else.** The only deliverable is a unified Git `.patch` file against the exact supplied archive/revision. Do not create, attach, or link a ZIP, source-file bundle, standalone edited documents, reports, summaries-as-files, or any other artifact unless the user explicitly asks for one. The final response must contain exactly one artifact link: the patch. Validate it with `git apply --check` against a clean copy of the exact base archive.
6. **Always give the exact apply command.** The final response must include the actual patch filename in this command, exactly in this form, intended to be run from the repository root after the user saves the linked patch in `~/Downloads/`:

   ```sh
   git apply ~/Downloads/<name>.patch
   ```

   Replace `<name>` with the actual patch filename (without the `.patch` suffix repeated). Never leave the placeholder in the final response, omit the command, or substitute a different command.

   Replace the placeholder with the patch's real filename. Do not omit the command, use an ellipsis/placeholder in the final answer, or substitute a different command. The patch link is the only artifact link in the final response.

## Lint and type-check integrity — mandatory

- **Never disable, weaken, bypass, or exclude a lint, format, or type-check rule to make a change pass unless the user directly approves that specific change.** This includes inline suppression comments/directives, file-level disable flags, TypeScript suppression directives, rule changes to `off`/`warn`, ignore-pattern changes, skipped checks, and scripts that omit checks.
- Existing suppressions elsewhere in the repository are not precedent or permission to add another. Do not copy, broaden, move, or add one. Do not edit lint configuration or generated-file lint treatment for convenience.
- Fix the reported code: introduce meaningful named constants, model nullable/optional values explicitly, correct types at the source, and update tests/fixtures. Do not use unsafe casts to hide a mismatch.
- If a check cannot be satisfied without a suppression, stop and explain the concrete conflict; ask for approval before changing lint enforcement. Do not silently make that trade-off.

## Repository commands

Run frontend commands from `client/`:

```sh
pnpm check             # format, lint, type-check, and filename rules
pnpm check:fix         # apply supported automatic fixes, then filename rules
pnpm check:filenames   # filename rules only
pnpm test              # frontend tests
pnpm build             # frontend build checks and build
```

Run Rust commands from `client/src-tauri/`:

```sh
cargo fmt
cargo check
cargo clippy --all-targets --all-features -- -D warnings
cargo test --all-features
```

Run Kotlin commands from `ludii-service/`:

```sh
./gradlew ktlintFormat ktlintCheck detekt
./gradlew test
```

Use only scripts/tooling configured by the repository. For prerequisites, full setup, generated bindings and their contract tests, scenarios, migrations, API contract conventions, and lint troubleshooting, see the [development guide](docs/development.md). Use [Architecture](docs/architecture.md) for system boundaries and the approved runtime target. Use [Testing and performance](docs/testing-and-performance.md) for machine settings, resource admission, cgroup sampling, campaign schema, and performance tooling.

## Patch and reporting requirements

- Use repository-relative paths and include relevant changes to `AGENTS.md` and documentation. When changing API contracts, update the relevant architecture/development documentation and generated bindings. Keep design notes in `docs/` synchronized with implemented behavior; do not add references to plan files that are not present in the repository.
- Validate against a clean extraction of the supplied base, not only the edited working tree.
- The patch file is the sole deliverable and the sole artifact link. Do not include additional downloads.
- The final response must include the exact command `git apply ~/Downloads/<actual-patch-filename>.patch` with the real filename substituted, run from the repository root.
- State the outcome, key files/behavior changed, actual validation results, and any limitation. Never claim an unrun check passed.
- Keep the response focused; do not reproduce source files or give a progress narrative in place of a result.
