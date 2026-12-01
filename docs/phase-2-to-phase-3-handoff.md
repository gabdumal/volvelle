# Phase 2 → Phase 3 handoff: build the Simulation Frontend

## Current position

Phase 0 discovery and Phase 1's Rust domain/application foundation are complete. Phase 2's one-Trial Kotlin executor, dedicated JVM worker, Rust worker orchestration, and Tauri commands are implemented. The user reports that the latest test run passes.

The next development phase is the React/TypeScript Simulation experience. Keep one explicit backend acceptance gate open: verify the complete Tauri → dedicated JVM → Ludii → Rust/SQLite path with a real Trial, and exercise process failure/cancellation against the real worker. The source tree currently has no dedicated automated cross-process acceptance test for that path.

## What is already available to the Frontend

Ten Tauri commands are registered and included in the Specta export builder:

| Command | Purpose |
|---|---|
| `create_simulation` | Create an immutable Simulation snapshot and preallocate Trials. |
| `get_simulation` | Retrieve a Simulation. |
| `list_simulations_of_variant` | List Simulations associated with a Variant. |
| `list_trials_of_simulation` | Retrieve Trial records and optional result JSON. |
| `get_simulation_summary` | Retrieve counts and player-indexed outcome/performance aggregates. |
| `start_simulation` | Start asynchronous execution. |
| `pause_simulation` | Request pause at the next Trial boundary. |
| `resume_simulation` | Resume a paused Simulation. |
| `stop_simulation` | Finish the active Trial, then stop. |
| `cancel_simulation` | Terminate the dedicated worker and cancel the active Trial if needed. |

The seed is accepted/exposed as a decimal string at the Specta/TypeScript boundary and parsed to Rust `i64`. Preserve it as a string in Frontend state and JSON. Never pass it through JavaScript `number`.

## Missing prerequisite: Agent discovery command

The current creation command internally asks the shared Ludii sidecar for the game-filtered Agent list and trusted randomness assessments. There is no separate Tauri command to retrieve those options before the form is submitted.

Add a read-only command, preferably `list_agents_for_variant`, which:

- Loads the immutable source and effective options for the selected Variant.
- Uses the existing shared sidecar `agentsForGame`/`list_agents_for_game` runtime call.
- Returns game metadata needed by the form: player count, alternating/simultaneous/stochastic capabilities, runtime versions, and relevant notes.
- Returns compatible registered Agent names, friendly names, defaults/limits, and availability errors.
- Returns trusted game/Agent seedability assessments and explanations for display.
- Does not accept caller-supplied seedability claims. `create_simulation` must continue recomputing the trusted assessment to protect against stale UI data.

This enables one dynamic Agent selector for each player, without hardcoding Ludii Agent names in React or Rust.

## Frontend implementation sequence

### 1. Generate and inspect bindings

The current archive contains generated Project, Prototype, and Variant bindings but not the generated Simulation directory. The Rust binding test exports Simulation files into a temporary directory and verifies the command names; it does not commit them into `client/src/shared/api/generated/`.

From `client/`, run the normal Tauri dev/build workflow or export manually:

```sh
cargo run --manifest-path src-tauri/Cargo.toml --bin export_bindings
```

Confirm that these files exist:

```text
client/src/shared/api/generated/simulations/
├── commands.ts
├── errors.ts
├── names.ts
└── rules.ts
```

Generated files must not be hand-edited.

### 2. Create the Simulation API feature

Follow the existing Variant API pattern:

- `client/src/features/simulations/api/api-of-simulation.ts`
- Zod schemas for Simulation, Trial, summary, and Agent catalogue DTOs.
- Query definitions for Agent discovery, Simulation listing/detail, Trial listing, and summary.
- Mutations for create, start, pause, resume, stop, and cancel.
- A Simulation-specific error wrapper and mapping for generated error constants.

`DtoOfSimulation.configurationJson` and `DtoOfTrial.resultJson` are JSON-encoded strings. Parse them and validate their shape at the API boundary. A later backend cleanup may replace them with nested Specta DTOs, but the first UI must not treat them as already-decoded objects.

### 3. Variant detail integration

Add a Simulations section to `PageForVariantDetails`:

- Empty state when no Simulations exist.
- List/table of existing Simulations.
- Status, reproducibility classification, Trial progress, seed, and creation date.
- A Create Simulation action.
- Navigation to the Simulation detail page.

Reuse the established resource-detail and data-table conventions rather than introducing a separate visual system.

### 4. Simulation creation form

Suggested fields:

- Name and optional notes.
- Number of Trials.
- Seed.
- One registered Agent assignment per player.
- Per-Agent maximum thinking time, iterations, depth, and leniency, respecting the current supported adapter fields.
- Maximum decision turns per player.
- Optional starting-player rotation, enabled only for game types where the executor supports it (currently alternating-move games).

Seed behavior is a strict product requirement:

- Generate a random signed-64-bit-compatible decimal string once when the form instance initializes.
- Populate the seed input immediately.
- Let the user edit it.
- Do not regenerate it on re-renders, validation, or unrelated field changes.
- Validate the full signed `i64` range without converting through JavaScript `number`.

The current executor rejects arbitrary non-empty Agent `parameters`. Do not expose unsupported JSON parameters in the first form.

Display the trusted reproducibility assessment (`bestEffort` or `guaranteed`) with its explanation. The Frontend may render the trusted discovery response but must never decide or submit the authoritative classification.

### 5. Simulation detail and live progress

Build a detail page with:

- Simulation status and immutable configuration/seed.
- Trial completion counts and summary statistics.
- Trial rows with status, duration, move count, termination reason, and ranking where present.
- Trial result/move history details.
- Pause, Resume, Stop, and Cancel controls, shown/enabled according to state.

There is no business-level event stream today. Poll `get_simulation`/`get_simulation_summary` with TanStack Query while non-terminal. A successful Start command means that execution was accepted/scheduled; the Simulation may remain `queued` while waiting for the single global worker slot. Treat `pausing`, `stopping`, and `cancelling` as intermediate states, not terminal results.

Explain control semantics:

- Pause takes effect between Trials; the active Trial is not interrupted.
- Stop waits for the active Trial and preserves its result.
- Cancel kills the dedicated worker. The current Trial may have no partial trace.
- One global worker slot is currently available. A paused Simulation retains the slot, so it can block another Simulation.

### 6. Testing plan

Frontend API tests:
- Generated command invocation and error mapping.
- JSON parsing and Zod validation of configuration/result strings.
- Seed boundary validation and no regeneration on re-render.
- Query invalidation/refetch behavior after each lifecycle mutation.

Form/component tests:
- Correct assignment count for the Variant's player count.
- Game-filtered Agent options, simultaneous/stochastic metadata, and no hardcoded list.
- Supported Agent limits only.
- Editable seed initialized exactly once.
- Trusted reproducibility explanation.
- Validation and display of guaranteed-duplicate errors.

Page/workflow tests:
- Variant Simulations empty/list states.
- Create → start → poll → inspect Trials.
- Queued while worker slot is occupied.
- Pause/resume, Stop, and Cancel presentation.
- Completed, truncated, failed, stopped, and cancelled results.
- Shared ranks and player-to-Agent swaps (do not invent Agent attribution from player-indexed aggregates).
- Turn-cap behavior for a compound-move fixture before presenting the cap as uniform across all games.

## Phase 2 acceptance gate (run alongside the first UI slice)

1. Run Rust formatting/check/tests and Kotlin ktlint/detekt/tests on the project's supported toolchains.
2. Start Volvelle with the local Ludii JAR staged using `client/prepare-ludii-service.sh`.
3. Create a one-Trial Simulation from a real Variant and verify the actual JSON-RPC process exchange.
4. Verify the Trial and aggregate are persisted and retrievable after application restart.
5. Exercise worker startup failure, unexpected exit, RPC timeout, and forceful Cancel.
6. Exercise Pause/Resume between Trials and Stop during an active Trial.

## Out of scope for the initial Frontend

- Per-move streaming progress.
- Pause in the middle of a Ludii Trial.
- Parallel Simulation workers.
- Arbitrary Agent parameter editing.
- Guaranteed replay for Agents that have independent unseeded RNGs.
- Agent-attributed post-swap statistics before a mapping-change timeline exists.
- Companion resource uploads/replay until the asset-transfer and identity model is implemented.
