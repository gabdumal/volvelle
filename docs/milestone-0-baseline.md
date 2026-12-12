# Milestone 0 — Backend and Kotlin baselines

**Captured:** 2026-12-12
**Source:** supplied Volvelle archive snapshot (no Git commit metadata was included)
**Status:** Closed after the maintainer confirmed that all Milestone 0 checks passed in the restored development environment. The earlier isolated-environment observations and command attempts remain below as the historical capture; command logs and exact restored toolchain versions were not included in this archive.

This document records the pre-refactor state required by [the Codebase Improvement Roadmap](codebase-improvement-roadmap.md). The environment and command results below are the historical first capture, where missing toolchains prevented the suites from starting; the maintainer later confirmed that all Milestone 0 checks passed after restoring the environment.

## 1. Build and test baseline

### Environment observed

| Dependency | Required by the repository | Available in the supplied execution environment |
| --- | --- | --- |
| Rust | Stable toolchain selected by `client/src-tauri/rust-toolchain.toml` | `cargo` and `rustc` are not installed or not on `PATH` |
| Java | JDK 25 or newer | OpenJDK 21.0.12.1 |
| Gradle | Wrapper-managed Gradle 9.6.1 | Wrapper script exists but is not executable in this extraction; invoking it through `bash` attempts to download Gradle |
| Ludii | `Ludii-1.3.14.jar` at `ludii-service/modules/service/libs/Ludii-1.3.14.jar` | Missing; the `libs/` directory is empty |
| Node.js / pnpm | Supported Node.js release and pnpm 12.25.1 | Node.js 22.16.0; `pnpm` is not installed |

The local Ludii JAR is intentionally excluded from source archives. Restore the exact project-owned dependency to the path above before running Kotlin/Ludii integration tests or building the production distributions. Do not commit or modify the JAR. The Java runtime must also be upgraded to JDK 25 or newer.

### Commands attempted

| Area | Command | Result |
| --- | --- | --- |
| Rust formatting | `cargo fmt --manifest-path src-tauri/Cargo.toml --check` from `client/` | **Not run:** `cargo` was not found (exit 127). |
| Rust tests | `cargo test --manifest-path src-tauri/Cargo.toml --all-features` from `client/` | **Not run:** `cargo` was not found (exit 127). |
| Rust Clippy | `cargo clippy --manifest-path src-tauri/Cargo.toml --all-targets --all-features -- -D warnings` from `client/` | **Not run:** `cargo` was not found (exit 127). |
| Kotlin tests, ktlint, Detekt | `./gradlew test ktlintCheck detekt` from `ludii-service/` | **Not run:** the wrapper file is not executable in this extraction (exit 126). |
| Kotlin tests, ktlint, Detekt (wrapper invoked explicitly) | `bash ./gradlew test ktlintCheck detekt` from `ludii-service/` | **Not run:** Gradle 9.6.1 could not be downloaded because `services.gradle.org` was unreachable (`UnknownHostException`; exit 1). The installed JDK is also below the project minimum, and the local Ludii JAR is absent. |
| Canonical SQLite DDL smoke check | Execute `001_initial_schema.sql` with Python's SQLite 3.46.1 in an in-memory database, then run `PRAGMA foreign_key_check` | **Passed as a schema-load smoke check:** 15 application tables, 17 explicitly declared indexes, 57 triggers; no foreign-key violations in the empty database. This does not replace Rust persistence tests. |

**Initial baseline conclusion:** In the isolated environment captured above, Rust and Kotlin suite status was **unknown / not established**. The maintainer subsequently confirmed that all Milestone 0 checks passed after restoring the required environment and Ludii dependency. The exact command output and restored toolchain versions are not retained in this archive. No frontend tests were run or are required by this roadmap.

## 2. Existing automated coverage to preserve

The follow-up maintainer confirmation closes Milestone 0. The environment table and command results above describe the earlier isolated capture; they are not the restored-environment results.

The following source locations identify the current baseline coverage. This is an inventory of checked-in tests, not a claim that they were executed in this environment.

### Rust / Tauri

- Simulation operation behavior and lifecycle outcomes: `client/src-tauri/src/features/simulations/operations/mod.rs` (the test module is currently inline; moving it is Milestone 1 work).
- Canonical schema shape and trigger-enforced Option/Item/Origin/Variant and simulation queue/worker safeguards: `client/src-tauri/tests/database_schema.rs`.
- Simulation persistence, queue/lease constraints, and trial/worker ownership: `client/src-tauri/src/features/simulations/persistence/tests.rs`.
- Simulation scheduling, concurrent dispatch, pause/drain, failure, shutdown, and recovery: `client/src-tauri/src/features/simulations/coordinator/tests.rs`.
- Variant persistence and normalized selection/origin relationships: `client/src-tauri/src/features/variants/persistence/tests.rs`.
- Rust-to-Kotlin one-trial JSON contract, camelCase field names, strict unknown-field handling, and outcome discriminator: `client/src-tauri/src/integrations/ludii_simulation.rs`.
- Rust sidecar response decoding and Ludii metadata naming: `client/src-tauri/src/integrations/ludii.rs`.

### Kotlin / JVM

- Sidecar method names, game-inspection and compilation DTOs, structured Option–Item selections, and enum adapters: `ludii-service/modules/transport/src/test/kotlin/com/gabdumal/volvelle/transport/TestOfGameServiceContract.kt`.
- One-trial request/result/outcome wire shapes and numeric boundary examples: `ludii-service/modules/transport/src/test/kotlin/com/gabdumal/volvelle/transport/TestOfSimulationTrialContract.kt`.
- Production LSP4J Gson setup and stdout redirection: `ludii-service/modules/transport/src/test/kotlin/com/gabdumal/volvelle/transport/TestOfServerOfRpc.kt`.
- Ludii-backed integration coverage includes game inspection/compilation, agent registry, trial execution, and the separate worker process. See the tests under `ludii-service/modules/service/src/test/` and `ludii-service/modules/simulation-worker/src/test/`.

The approved baseline does not add frontend tests. Frontend source-organization validation, when relevant to later work, uses formatting, lint, type-check, filename checks, and build only.

## 3. JSON-RPC wire contract baseline

The Rust RPC adapters and Kotlin transport interfaces are co-developed production contracts. JSON-RPC uses LSP4J with `Content-Length` framing. LSP4J's default Gson builder uses integer ordinals for enums; the shared Kotlin launcher overrides it with explicit string adapters for protocol enums. Do not rely on ordinal serialization or verify this boundary with a standalone `Gson()`.

### Sidecar methods

| JSON-RPC method | Request shape | Response shape |
| --- | --- | --- |
| `game.inspect` | `{ contentOfSource }` | `{ options, originDefinitions }`. Each Option is `{ indexOfDeclaration, name, items }`; each Item is `{ name, description }`. Each Origin is `{ kind, displayName, indexOfDeclaration, options }`; each Origin/Option definition is `{ nameOfOption, selectionMode, nameOfBaseItem, namesOfAllowedItems }`. |
| `game.compile` | `{ contentOfSource, selections }` | `{ successOfCompilation, diagnostics }`; each diagnostic is `{ code, message, details }`. |
| `ludii.listAgentsForGame` | `{ contentOfSource, selections }` | `{ version, javaVersion, nameOfGame, countOfPlayers, isAlternating, isSimultaneous, isStochastic, gameRandomnessSeedability, gameRandomnessSeedabilityDetails, registeredAgentNames, notes }`. |
| `ludii.inspectAgents` | `{ registeredNames }` | An array of agent records: `{ registeredName, className, friendlyName, defaultMaxSecondsPerMove, defaultMaxIterationsPerMove, defaultMaxSearchDepthPerMove, defaultLeniency, seedability, seedabilityDetails, error }`. Nullable metadata fields remain nullable. |

A structured Option–Item selection is always `{ nameOfOption, nameOfItem }`. Native Ludii setting strings do not cross the boundary; Kotlin resolves the structured names inside its Ludii adapter. Compilation returns success and diagnostics, not another copy of the selected configuration.

Nullable Kotlin properties are not automatically serialized as explicit JSON `null` by the default Gson configuration; a null `maxTurnsPerPlayer`, for example, is omitted in the existing request-contract fixture. Preserve the distinction between required fields, nullable domain values, and omitted nullable values when changing adapters or DTOs.

The protocol enum spellings are:

- Origin kind: `defaultGame`, `ruleset`.
- Origin selection mode: `fixed`, `variation`.
- Trial termination reason: `gameEnded`, `maxTurnLimitReached`, `forceCancelled`, `executionFailure`, `simulationStopped`, `simulationCancelled`, `simulationFailed`.

### One-trial worker method

`simulation.executeTrial` is a one-trial request/response boundary. Its request fields are:

`idOfSimulation`, `idOfTrial`, `numberOfTrial`, `expectedLudiiVersion`, `expectedJavaVersion`, `contentOfSource`, `selections`, `seedOfGame`, `seedOfPlayout`, `maxTurnsPerPlayer`, `mappingsOfPlayersToAgentsAtInitialization`, and `assignments`.

Each player/agent mapping is `{ numberOfPlayer, slotOfAgent }`. Each assignment is `{ numberOfPlayer, slotOfAgent, registeredAgentName, configuration, seed }`; the configuration is `{ maxSecondsPerMove, maxIterationsPerMove, maxSearchDepthPerMove, leniency, parameters }`.

The response is `{ outcome }`. The `outcome` is internally tagged by `status`:

- `{ status: "completed", result }`
- `{ status: "truncated", result }`
- `{ status: "failed", messageOfFailure }`

A result contains `terminationReason`, `numberOfWinningPlayer`, `ranking`, `endType`, `countOfSetupMoves`, `countOfPlayoutMoves`, `mappingsOfPlayersToAgentsAtInitialization`, `mappingsOfPlayersToAgentsAtCompletion`, `timingsOfAgents`, `turnsOfPlayers`, `durationInMilliseconds`, `versionOfMoveSerialization`, and `serializedMoves`. Ranking entries use `{ numberOfPlayer, rank }`; timing entries use `{ slotOfAgent, countOfDecisions, totalThinkingTimeInMilliseconds }`; turn entries use `{ numberOfPlayer, countOfTurns }`.

Preserve the Rust noun-first camelCase spellings (for example, `numberOfPlayer`, `slotOfAgent`, `numberOfWinningPlayer`, and `totalThinkingTimeInMilliseconds`). Kotlin `Long` must continue to represent the full Rust `u32` range where required. Rust validates new values against Ludii `Int` API limits, and Kotlin validates before narrowing to Ludii `Int`; do not silently narrow during request handling or persisted-record reconstitution.

These shapes are already asserted in both language layers. The Kotlin transport tests exercise the production `MessageJsonHandler` Gson builder and adapter configuration; Rust tests assert Serde serialization/deserialization and reject the previously renamed field forms.

## 4. SQLite schema and invariants baseline

`client/src-tauri/migrations/001_initial_schema.sql` is the canonical schema for a fresh database. Its 15 application tables are:

- `projects`, `prototypes`
- `options_of_prototype`, `items_of_option`
- `origin_definitions_of_prototype`, `options_of_origin_definition`, `items_allowed_by_origin_option`
- `variants_of_prototype`, `option_selections_of_variant`, `origins_of_variant`, `activation_of_variant`
- `simulations`, `simulation_queue`, `simulation_execution_lease`, `trials_of_simulation`

The migration contains 17 explicitly declared indexes and 57 triggers. The following are the invariants to preserve during the roadmap refactors.

### Prototype inspection and Variant configuration

- Prototype source content, inspected Options and Items, Origin definitions, Origin/Option rules, and allowed-Item relationships are immutable after their creation boundary. They are removed through parent deletion, not direct child mutation/deletion.
- A prototype has exactly one `defaultGame` Origin. Every Origin defines every Option. The Default game Origin uses fixed selections.
- The base Item of each Origin/Option rule is automatically included in that rule's allowed Items. A fixed rule can allow only its base Item.
- Variant compiled identity fields (`id`, prototype association, fingerprint, and fingerprint version), Option selections, and Variant–Origin attribution rows are immutable after creation; name/notes and activation state are separate mutable annotations. A Variant must select exactly one Item for every Option before activation.
- A Variant may be attributed to an Origin only when that Origin allows every selected Item. The normalized Option–Item relationships are canonical; inspection reconstruction must validate complete relationships.
- Name uniqueness is enforced by Rust normalization (Unicode NFD, full case-fold, then NFD) and database uniqueness keys/indexes.

### Simulation queue, lease, and trial lifecycle

- A newly inserted Simulation must enter as `queued`; the database trigger enqueues it. Queue order is persistent FIFO, and resuming a paused Simulation appends it to the queue tail.
- Only the FIFO head may transition from queued to running. At most one Simulation owns the singleton execution lease; it retains the lease while `running` or `pausing`, and inactive states release it.
- Queued simulations cannot be dequeued directly. Lease transfer is prohibited, an active Simulation cannot release its lease, and another Simulation cannot activate while the lease is occupied.
- New trials enter as `pending` with no worker. Trial identity is immutable. A worker may be assigned only while the trial is `running`, and an assigned worker cannot be reassigned.
- Multiple trials of the active Simulation may run concurrently, but one worker cannot own more than one running trial.
- Simulation execution configuration is immutable. A Simulation cannot pause or become terminal while a trial is still running; completion requires all trials to be `completed` or `truncated`.
- Simulation deletion is restricted to inactive terminal states; trial history is deleted only with its parent Simulation. Project deletion must coordinate descendant Simulation lifecycle before deleting the hierarchy.

These guarantees are enforced through SQLite foreign keys, uniqueness constraints/indexes, checks, and triggers, with Rust operations coordinating transactional boundaries. Keep write transactions short and atomic for lease changes, trial claims/finalization, and deletion; never hold a SQLite transaction open while a Kotlin worker executes a trial.

## 5. Baseline exit state

- [x] Rust/Kotlin test locations and contract surfaces inventoried.
- [x] JSON-RPC method names, field spellings, enum spellings, framing, and numeric boundaries recorded.
- [x] Canonical SQLite tables and key invariants recorded.
- [x] Canonical migration applied in an in-memory SQLite smoke check.
- [x] Rust formatting, tests, and Clippy confirmed passing by the maintainer after restoring the Rust toolchain (individual logs are not included in this archive).
- [x] Kotlin tests, ktlint, and Detekt confirmed passing by the maintainer after restoring JDK 25+, Gradle 9.6.1, and the local Ludii JAR (individual logs are not included in this archive).

Milestone 0 is closed based on the maintainer's follow-up confirmation that all required Rust and Kotlin checks passed in the restored environment. The first-capture command table above is retained for provenance and should not be read as the final verification state.
