# Instructions for Coding Agents

This file defines how agents should investigate, change, validate, and report work in this repository. It is an agent workflow guide, not a replacement for the human-facing documentation.

## Understand the code before changing it

- Begin with the exact route, symbol, behavior, or file named in the request. Trace its imports and callers instead of assuming that its filename describes its full responsibility.
- For behavior that crosses layers, follow the complete path: UI entry point, feature/data-access code, generated contracts, and backend implementation or persistence as applicable. Stop at the relevant boundary; do not inspect unrelated layers by default.
- Search for all usages before changing a shared prop, type, component, or convention. Compare analogous flows, but verify whether their behavior is genuinely the same before consolidating them.
- Inspect nearby tests and development fixtures when they clarify expected behavior. Treat tests, schemas, generated contracts, and runtime code as distinct evidence; do not mistake a fixture or generated output for the authoritative implementation.
- Check the relevant human-facing documentation when a decision depends on architecture, domain rules, setup, or known limitations. Consult that documentation rather than copying its contents into this file or restating it in code comments.
- Verify assumptions against the current checkout. Do not rely on remembered repository state, filenames alone, or undocumented expectations.
- Treat exploratory discussion as non-mutating. Implement only when the user authorizes changes; when approvals are scoped by topic, change only approved items and preserve deferred decisions.

## Make changes deliberately

- Prefer the architectural and cohesive changes that explore the root causes of the request, even when it causes breaking changes. But understand and fix the changes, explaining them to the user, when they require intervention.
- Prioritize abstraction, componentization, code reuse, best practices, accessibility, and patterns established by used libraries.
- Before editing generated or derived files, locate and update their authoritative source and use the repository's generation workflow where available.
- Preserve unrelated user changes. Avoid broad formatting, renaming, or cleanup that is not required by the task.
- After editing, inspect the diff for unintended changes and run the narrowest relevant checks first, followed by broader checks when practical.

## Validate with repository commands

Run commands from the working directory shown. These are the repository's existing scripts and tool commands; do not invent formatter, linter, or test commands that are not configured here.

### Frontend (`client/`)

```sh
pnpm check             # Vite Plus checks (format, lint, and type checks) plus filename rules
pnpm check:fix         # apply available Vite Plus formatting/lint fixes, then check filenames
pnpm check:filenames   # run filename rules only
pnpm test              # run frontend tests
pnpm test:watch        # run frontend tests in watch mode
pnpm build             # run build checks and build the frontend
```

There is no separate `format` script in `client/package.json`; use `pnpm check` to verify formatting and `pnpm check:fix` to apply supported automatic fixes. For the full setup and development workflow, consult `docs/development.md`.

### Rust (`client/src-tauri/`)

```sh
cargo fmt
cargo check
cargo clippy --all-targets --all-features --allow-dirty --fix -- -D warnings
cargo cargo test --all-features
```

### Kotlin (`ludii-service/`)

```sh
./gradlew ktlintFormat ktlintCheck detekt
./gradlew test
```

Choose checks based on the files and behavior changed. Do not imply that a command passed unless it was actually run; report skipped checks and the reason.

## Deliver changes as patches

- Unless the user explicitly requests another artifact, deliver code changes as a unified, Git-compatible patch file, not as a replacement ZIP or a full source-tree export.
- Generate the patch against the exact base archive/revision supplied for the task. Use repository-relative paths and include changes to this `AGENTS.md` when applicable.
- Validate the patch against a clean copy of that base: run `git apply --check` from the repository root, apply it there, and inspect the resulting changes. Do not validate only against an already modified working tree.
- In the response, link the patch file and give the exact application command. When the patch is placed in the repository root, the command is:

  ```sh
  git apply ~/Downloads/<patch-file>.patch
  ```

- State that the command must be run from the repository root. If the patch is stored elsewhere, use its actual path in the command rather than asking the user to infer it.

## Report work clearly

- Lead with the outcome, not a progress narrative.
- For code changes, identify the behavior changed and the important files or areas touched. Mention notable decisions when they affect future work.
- Report validation precisely: list the commands run and whether they passed; explicitly say when a check could not be run and why. Never imply that unrun checks passed.
- Separate confirmed facts from assumptions or recommendations. Call out remaining limitations or follow-up work without exaggerating their impact.
- Keep the response focused and actionable. Do not dump source files, repeat repository documentation, or claim completion of work that was not verified.
