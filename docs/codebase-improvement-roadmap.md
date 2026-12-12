# Codebase Improvement Roadmap

**Status:** Approved; Milestones 0–4 complete, Milestone 5 runtime persistence hardening implemented and awaiting Rust verification

**Scope:** Rust/Tauri backend, SQLite/SQLx persistence, Kotlin Ludii service, the Rust–Kotlin transport boundary, and the previously approved frontend source-organization improvements.  
**Testing policy:** Rust backend and Kotlin tests are in scope. Frontend tests are explicitly out of scope.

## Purpose

This roadmap turns the remaining codebase-review opportunities into sequenced, reviewable milestones. The aim is to reduce oversized modules, make responsibilities easier to locate, strengthen the Kotlin execution boundary and runtime persistence guarantees, and complete the previously identified frontend source-organization work without expanding frontend testing.

The work is primarily structural. Each refactor should preserve public command contracts, persisted invariants, scheduling semantics, JSON-RPC wire shapes, and runtime behavior unless a milestone explicitly identifies a contract change.

## Scope decisions

### Included

- Rust/Tauri backend module decomposition and persistence organization.
- Rust tests for backend behavior, database invariants, and command/DTO contracts.
- Kotlin service decomposition and Kotlin unit/integration tests.
- Rust–Kotlin JSON-RPC contract verification.
- Runtime SQLx persistence hardening and migration-backed integration tests.
- Documentation updates that describe the resulting backend and Kotlin architecture.

### Excluded

- Frontend unit, component, integration, and end-to-end tests.
- UI styling and presentation changes.
- Frontend feature or behavior changes unrelated to the approved source-organization work.
- Frontend test-coverage expansion for Projects or other screens.

When a backend DTO or Tauri command changes, regenerate Specta bindings using the existing exporter and update consumers as required for the application to compile. This is contract maintenance, not a frontend-testing workstream.

## Current observations

The roadmap is based on the repository snapshot reviewed for this plan:

| Area | Current observation | Implication |
|---|---|---|
| Simulation operations | `client/src-tauri/src/features/simulations/operations/mod.rs` is 1,392 lines. The production operations occupy roughly the first 430 lines; a large portion of the remainder is inline tests. | Separate tests from production code first, then split production operations only along genuine responsibility boundaries. |
| Variant persistence | The original 1,063-line `client/src-tauri/src/features/variants/persistence.rs` combined materialization, Variant writes/reads, inspection loading/validation, activation/annotation updates, and row/value mapping. Milestone 2 now separates those responsibilities behind the same façade. | Keep SQL and transaction ownership in the responsibility module that enforces each invariant; keep row conversion private to the persistence feature. |
| Kotlin trial execution | `ExecutorOfLudiiTrial.kt` originally combined runtime validation, source loading, setup/playback, agent lifecycle, metrics, and result mapping in 516 lines. Milestone 3 now delegates validation, agent ownership, playback, and result mapping to four focused service collaborators. | Keep the executor as the orchestration entry point and keep Ludii-specific types inside the service boundary. |
| Kotlin execution tests | `IntegrationTestOfLudiiTrialExecutor.kt` is 479 lines and exercises real Ludii integration. Other service, transport, diagnostics, and worker tests already exist. | Preserve meaningful Ludii integration coverage and add focused unit tests for pure validation/mapping behavior rather than replacing integration tests with mocks. |
| JSON-RPC boundary | Kotlin transport contract tests and Rust binding/contract tests already exist. Enum serialization is explicitly configured for LSP4J/Gson. | Extend these tests when wire contracts change; do not duplicate DTO definitions or weaken required-field semantics. |
| SQLx | Persistence uses the runtime `query`, `query_as`, and `query_scalar` APIs against SQLite. The canonical schema is `client/src-tauri/migrations/001_initial_schema.sql`; Project persistence had less direct integration coverage than the Variant and Simulation areas. | Keep runtime SQL and strengthen migration-backed integration coverage for result mapping, uniqueness/error classification, foreign keys, invalid stored data, and transaction atomicity. |

The simulation operations file size should not be treated as 1,392 lines of production logic: its inline test module accounts for much of that size. The first step is to relocate those tests without changing their assertions, then assess the remaining production module before splitting it.

---

# Milestones

Milestones are sequential where they depend on a stable preceding structure. Kotlin work can proceed in parallel with the two Rust refactors after the baseline is recorded.

## Milestone 0 — Establish backend and Kotlin baselines

**Status:** Complete; the maintainer confirmed all Milestone 0 checks passed after restoring the toolchains and Ludii dependency. The original isolated-environment capture is retained in the baseline record.

The original environment capture, current JSON-RPC serialized shapes, and SQLite invariants are recorded in [Milestone 0 — Backend and Kotlin baselines](milestone-0-baseline.md). The maintainer subsequently confirmed that all required Milestone 0 checks passed after restoring the documented toolchains and local Ludii dependency.

### Work

1. Record the current Rust and Kotlin test/build status before structural changes.
2. Identify the required local Ludii dependency and ensure it is available for Kotlin integration tests.
3. Record the existing JSON-RPC serialized shapes and database invariants that must remain stable through the refactors.
4. Keep test execution and test-coverage milestones focused on Rust/Tauri and Kotlin. Frontend source-organization work may use formatting, lint, type-check, and build validation, but must not introduce frontend test-writing or frontend test-execution requirements.

### Verification

From `client/`:

```sh
cargo fmt --manifest-path src-tauri/Cargo.toml --check
cargo test --manifest-path src-tauri/Cargo.toml --all-features
cargo clippy --manifest-path src-tauri/Cargo.toml --all-targets --all-features -- -D warnings
```

From `ludii-service/`:

```sh
./gradlew test ktlintCheck detekt
```

The Kotlin build requires JDK 25 or newer and the project-owned `Ludii-1.3.14.jar` at `modules/service/libs/`. Restore that dependency before treating a failed build as a code failure.

### Exit criteria

- Baseline Rust tests and Clippy results are recorded.
- Kotlin tests, ktlint, and Detekt results are recorded.
- Any pre-existing failures are distinguished from regressions introduced by later milestones.
- No frontend test execution is required.

## Milestone 1 — Decompose Rust simulation operations

**Status:** Complete; the maintainer confirmed all Rust checks passed after the import-path fixes.

**Depends on:** Milestone 0

### Work

1. Move the inline test modules out of `features/simulations/operations/mod.rs` into the dedicated `operations/tests.rs` module, preserving all test names, fixture helpers, and assertions.
2. Reassess the production-only module after that move; do not split code merely to reduce line count.
3. Separate the remaining operations by cohesive responsibilities, with a small `operations/mod.rs` façade:
   - `creation.rs`: simulation creation, annotation updates, and deletion;
   - `reads.rs`: simulation detail/list reads, trial history, and summary aggregation;
   - `queue.rs`: queue listing, FIFO activation, and queue status;
   - `lifecycle.rs`: lifecycle transitions and trial start/claim/finish/skip operations.
4. Keep transaction boundaries and SQL statements close to the operation that owns the invariant. This refactor delegates to the existing persistence operations and does not relocate or rewrite SQL.
5. Re-export the existing public operation names from the façade. Do not change Tauri command names or serialized response shapes as part of this refactor.

### Invariants to preserve

- At most one simulation owns the global execution lease.
- The lease remains held through active transitional states and is released only when work is inactive.
- Queue order remains persistent FIFO.
- Trial claiming remains atomic and each trial can be claimed at most once.
- Pause/cancel/failure transitions retain their current behavior for in-flight and pending trials.
- Summary counts and aggregate results retain their current definitions.

### Verification

- Run the focused simulation operation/coordinator/persistence tests.
- Run the complete Rust test suite.
- Run Rust formatting and Clippy with warnings denied.
- Review the diff for unintended SQL, transaction, command, or DTO changes.

### Exit criteria

- Production operations are organized by responsibility.
- Tests are no longer embedded in the production operations module.
- All existing simulation invariants are covered by passing Rust tests.
- No public Tauri contract changes occur unintentionally.

## Milestone 2 — Decompose Rust Variant persistence

**Status:** Complete; the maintainer confirmed all Rust checks passed.
**Depends on:** Milestone 0

### Work

Refactor `features/variants/persistence.rs` into a module façade and cohesive internal modules. Candidate responsibilities:

- materialization and insertion of immutable Option/Item and Origin-definition data;
- Variant insertion, reuse, listing, and deletion;
- inspection reconstruction and relationship validation;
- annotation and activation updates;
- persistence row mapping, enum conversion, and identifier parsing.

Keep helpers private to the persistence feature where possible. Avoid creating a generic repository/DAO layer that obscures SQL and domain invariants. Preserve the current public persistence entry points unless there is a concrete reason to change them.

### Invariants to preserve

- SQLite remains the authority for foreign-key, uniqueness, immutability, and trigger-enforced constraints.
- Normalized Option–Item and Origin-definition relationships remain the canonical stored representation.
- Variant selections and Variant–Origin attributions remain immutable after creation.
- Inspection reconstruction validates complete relationships and fails explicitly on malformed persisted data.
- Existing create-or-reuse, deletion, activation, and annotation semantics remain unchanged.

### Verification

- Run Variant persistence and materialization tests, including database-backed integration tests.
- Run schema/invariant tests against the canonical migration.
- Run the complete Rust test suite, formatting, and Clippy.
- Compare SQL statements and transaction boundaries before and after the refactor. The implementation comparison confirms all 31 SQL query strings and the transaction begin/commit call counts are unchanged.

### Exit criteria

- Persistence responsibilities are separated into cohesive modules.
- SQL and mapping code are easier to locate without weakening encapsulation.
- All Variant persistence and schema-invariant tests pass.
- No schema or public command contract changes are introduced by the structural refactor.

## Milestone 3 — Refine Kotlin trial execution boundaries

**Status:** Complete; the maintainer confirmed all Kotlin checks passed.
**Depends on:** Milestone 0

### Work

`ExecutorOfLudiiTrial` remains the one-trial orchestration entry point. Its responsibilities are now delegated to four cohesive collaborators:

- `ValidatorOfLudiiTrialRequest`: runtime-version, source, assignment coverage, turn-limit, and agent-limit validation;
- `FactoryOfLudiiTrialAgents`: adapter construction, delegate configuration, per-agent metrics, and reverse-order cleanup with suppressed cleanup failures;
- `ExecutorOfLudiiTrialPlayback`: Ludii model-step execution, simultaneous/alternating active-player selection, per-player turn counts, and max-turn truncation;
- `MapperOfLudiiTrialResult`: completion/truncation outcome construction, ranking normalization, serialized moves, player-agent mappings, timing metrics, and turn-count mapping.

`ExecutorOfLudiiTrial` retains source materialization/loading, initial game/trial setup, collaborator orchestration, and conversion of the established runtime/request exceptions into failed worker responses. Ludii-specific types remain inside the service/Ludii adapter boundary. The extraction preserves the positional Ludii `startNewStep(...)` invocation and existing numeric checks.

### Behavior and resource guarantees to preserve

- A trial loads and executes exactly one game trial; it owns no queue, simulation lifecycle, or persistence.
- Runtime Ludii and Java version checks remain explicit.
- Structured Option–Item selections are resolved through the existing Ludii loading adapter; native setting strings do not cross JSON-RPC.
- Agents that were initialized are closed on both successful and failed execution paths.
- Failure responses preserve the current expected failure classification and diagnostics.
- Turn limits, timing, rankings, player mappings, and truncation/completion outcomes remain unchanged.
- Numeric conversion checks remain explicit; do not narrow values silently.

### Tests

- Add focused Kotlin unit tests for extracted pure validators and result mappers.
- Extend the existing Ludii integration test for lifecycle cleanup and execution behavior where a real Ludii runtime is required.
- Keep integration tests against the real project-owned Ludii JAR; do not replace them wholesale with mocks.

### Verification

From `ludii-service/`:

```sh
./gradlew :service:test ktlintCheck detekt
./gradlew test
```

Focused unit coverage now verifies runtime-version/request validation and result ranking/timing/turn mapping. The existing real-Ludii integration suite continues to cover success/failure cleanup, cleanup exceptions, initialization failures, simultaneous decisions, turn-limit truncation, player swaps, and execution outcomes; its full-result assertion also checks the extracted timing and turn mapping.

### Exit criteria

- The executor remains a clear orchestration façade.
- Extracted collaborators each have a specific responsibility and focused tests.
- Agent/resource cleanup and all existing execution outcomes are covered.
- Kotlin formatting, static analysis, focused tests, and the multi-module test task pass.

## Milestone 4 — Strengthen Rust–Kotlin transport contract verification

**Status:** Implementation complete; focused Rust/Kotlin verification remains to be run in a toolchain-enabled environment.
**Depends on:** Milestones 1 and 3

### Work completed

- Kotlin transport DTOs identify non-null JSON fields with `@RequiredJsonFields`. The production LSP4J Gson builder installs `RequiredJsonFieldsTypeAdapterFactory`, which rejects absent or explicit-null required fields before Gson can populate Kotlin non-null properties reflectively. The custom trial-outcome adapter reuses the production JSON-RPC Gson configuration, so nested result payloads receive both required-field checks and strict string-enum decoding.
- The production LSP4J enum adapter is tested in both directions for every protocol enum value: `defaultGame`/`ruleset`, `fixed`/`variation`, and all seven trial termination reasons. Numeric ordinals and unknown strings are rejected.
- Rust Serde tests pin the same enum strings in both directions. Rust and Kotlin tests cover structured Option–Item pairs, agent assignments, trial results, and all three outcome discriminator variants.
- Required and nullable fields are checked on both sides. Rust now requires `diagnostics` in `ResponseOfLudiiGameCompilation`, matching Kotlin's non-null response field; real optional fields continue to accept missing/null values.
- Numeric tests cover the full Rust `u32` range through Kotlin `Long`, signed Ludii `Int` validation, and preservation of legacy full-range values during Rust reconstitution. No narrowing conversion was introduced.
- No Tauri command/DTO or generated Specta binding changed in this milestone.

### Existing contract-test locations to retain and extend

- `ludii-service/modules/transport/src/test/.../TestOfServerOfRpc.kt`
- `ludii-service/modules/transport/src/test/.../TestOfGameServiceContract.kt`
- `ludii-service/modules/transport/src/test/.../TestOfSimulationTrialContract.kt`
- Rust RPC and Specta binding tests under `client/src-tauri/src/`.

### Verification

From `client/`:

```sh
cargo test --manifest-path src-tauri/Cargo.toml --lib features::variants::materialization::dto::tests
cargo test --manifest-path src-tauri/Cargo.toml --lib integrations::ludii_simulation::tests
cargo test --manifest-path src-tauri/Cargo.toml --all-features
cargo clippy --manifest-path src-tauri/Cargo.toml --all-targets --all-features -- -D warnings
```

From `ludii-service/`:

```sh
./gradlew :transport:test
./gradlew test ktlintCheck detekt
```

Run focused Kotlin transport contract tests and focused Rust RPC/inspection contract tests before the full suites. Inspect generated Specta diffs when source contracts change; this milestone does not change Tauri command or DTO sources.

### Exit criteria

- The serialized contract is explicit and tested on both sides.
- The production enum adapter is exercised by tests.
- Required/nullable semantics and numeric bounds are covered.
- Generated TypeScript contracts match the Rust source of truth.

## Milestone 5 — Strengthen runtime SQLite persistence verification

**Status:** Implementation added; Rust verification pending in a toolchain-enabled environment
**Depends on:** Milestones 1 and 2

This milestone deliberately retains ordinary SQLx runtime query APIs. It does not introduce `query!`/`query_as!`, checked-in `.sqlx` metadata, SQLx CLI setup, custom preparation scripts, or CI workflows. The quality gate remains the repository's normal Rust formatting, Clippy, and test commands.

### Work

1. Keep SQL values parameter-bound with SQLx `.bind()` calls and keep database statements close to the persistence operation that owns their invariants.
2. Classify SQLite uniqueness errors by the specific canonical-name unique index, rather than treating every unique violation (including a primary-key collision) as a duplicate-name error.
3. Add migration-backed Project persistence integration tests for CRUD, canonical Unicode/case-folded uniqueness, update conflicts, missing records, and corrupted stored name keys.
4. Add regression coverage for Project deletion refusing a queued descendant Simulation without partially deleting the Project, Simulation, or queue row.
5. Add Prototype persistence tests for canonical-name constraint mapping, primary-key and foreign-key error classification, invalid persisted name keys, and rollback when automatic Variant materialization fails after the Prototype row has been inserted in the same transaction.
6. Distinguish Variant name, fingerprint, and primary-key uniqueness failures using their actual SQLite constraints.
7. Continue using the canonical migration through `connect_database` in tests; do not create a parallel hand-maintained test schema.

### Verification

From `client/src-tauri/`:

```sh
cargo fmt --check
cargo clippy --all-targets --all-features -- -D warnings
cargo test --all-features
```

The persistence tests must create temporary databases through `infrastructure::database::connect_database`, so every tested SQL statement executes against the real canonical migrations, indexes, foreign keys, and triggers.

### Exit criteria

- Project, Prototype, and Variant persistence operations have focused migration-backed integration coverage.
- Canonical-name conflicts map to duplicate-name errors, Variant fingerprint collisions map to their dedicated domain error, and primary-key conflicts remain storage errors.
- Foreign-key failures map to missing-parent errors where the public operation promises that behavior.
- Invalid persisted domain data is rejected during row reconstitution.
- Prototype creation remains atomic when materialization validation fails.
- Project deletion remains atomic when a non-terminal descendant Simulation exists.
- Rust formatting, Clippy, and all Rust tests pass.
- No SQLx CLI, offline metadata, custom shell script, or CI workflow is introduced.

---

## Milestone 6 — Complete approved frontend source organization (without frontend tests)

**Status:** Not started  
**Depends on:** Backend contract milestones where applicable

This milestone retains the non-testing frontend maintainability opportunities from the codebase review. It does not add or require frontend tests.

### Work

1. Reduce the responsibility concentration in `form-of-simulation.tsx` by extracting cohesive form sections while preserving the existing form context, validation flow, and submission contract.
2. Reduce the responsibility concentration in the Simulations Queue route by extracting the worker-utilization, active-simulation, and waiting-queue sections. Keep query ownership and route-level composition clear; reuse established shared components and query-state conventions.
3. Split the development scenario catalogue into cohesive page/domain files while retaining a central registry and descriptive scenario names. Preserve existing scenario behavior and route registration.
4. Keep generated API bindings authoritative. When backend contract changes affect frontend consumers, regenerate bindings from Rust source rather than editing generated files.

### Validation (no frontend tests)

- Run the repository's frontend formatting, lint, type-check, filename, and production-build checks when the frontend toolchain is available.
- Review development-only scenario isolation and ensure it remains excluded from production output.
- Do not add frontend test files, test cases, or frontend test-suite requirements as part of this milestone.

### Exit criteria

- Large frontend modules have clearer responsibility boundaries.
- Existing form behavior, queue behavior, route navigation, and development scenario behavior are preserved.
- Frontend static checks and build pass.
- No frontend tests are added or required.

---

## Definition of done

The roadmap is complete when:

- [ ] Simulation operations are decomposed and their tests remain green.
- [ ] Variant persistence is decomposed without weakening database invariants.
- [ ] Kotlin trial execution has cohesive boundaries and focused Kotlin tests.
- [ ] Rust–Kotlin JSON-RPC contracts are verified on both sides.
- [ ] Project and Prototype persistence behavior is covered by migration-backed runtime integration tests.
- [ ] Rust formatting, Clippy, and all Rust tests pass.
- [ ] Kotlin tests, ktlint, and Detekt pass.
- [ ] Architecture/development documentation reflects the final module boundaries and commands.

## Working rules

- Prefer behavior-preserving refactors; separate functional/contract changes into explicit, independently reviewable work.
- Keep Rust domain, persistence, Tauri DTO, Kotlin transport, and Kotlin Ludii adapter layers distinct.
- Do not add frontend tests or include frontend test coverage as a completion criterion. Frontend source refactors are validated with static checks and builds only.
- Do not hand-edit Specta generated artifacts. Keep the SQLx runtime query API; do not add offline SQLx metadata, SQLx CLI setup, custom preparation scripts, or CI workflows without a separate decision.
- Do not weaken lint rules, compiler checks, schema constraints, or contract tests to make a milestone pass.
- Keep each milestone reviewable and avoid combining unrelated cleanup with database or wire-contract changes.
