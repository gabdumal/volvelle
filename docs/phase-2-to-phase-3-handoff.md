# Phase 2 → Phase 3 handoff: build the simulation frontend

## Current position

Phase 0 discovery and Phase 1's Rust domain/application foundation are complete. Phase 2's one-trial Kotlin executor, dedicated JVM worker, Rust worker orchestration, and Tauri commands are implemented. Focused Rust and Kotlin tests cover the executor, worker process, and coordinator behavior; a full Tauri-to-worker-to-SQLite acceptance run remains outstanding.

The next development phase is the React/TypeScript simulation experience. Keep one explicit backend acceptance gate open: verify the complete Tauri → dedicated JVM → Ludii → Rust/SQLite path with a real trial, and exercise process failure/cancellation against the real worker. The Kotlin app test launches the packaged `SimulationWorkerMainKt` process, exchanges real Content-Length JSON-RPC messages, and executes a Ludii trial. A full Tauri command → worker → SQLite persistence/restart test is still outstanding.

## What is already available to the frontend

Ten Tauri commands are registered and included in the Specta export builder:

| Command | Purpose |
|---|---|
| `create_simulation` | Create an immutable simulation snapshot and preallocate trials. |
| `get_simulation` | Retrieve a simulation. |
| `list_simulations_of_variant` | List simulations associated with a variant. |
| `list_trials_of_simulation` | Retrieve trial records and optional result JSON. |
| `get_simulation_summary` | Retrieve counts and player-indexed outcome/performance aggregates. |
| `start_simulation` | Start asynchronous execution. |
| `pause_simulation` | Request pause at the next trial boundary. |
| `resume_simulation` | Resume a paused simulation. |
| `stop_simulation` | Finish the active trial, then stop. |
| `cancel_simulation` | Terminate the dedicated worker and cancel the active trial if needed. |

The seed is accepted/exposed as a decimal string at the Specta/TypeScript boundary and parsed to Rust `i64`. Preserve it as a string in frontend state and JSON. Never pass it through JavaScript `number`.

## Missing prerequisite: agent discovery command

The current creation command internally asks the shared Ludii sidecar for the game-filtered agent list and trusted randomness assessments. There is no separate Tauri command to retrieve those options before the form is submitted.

Add a read-only command, preferably `list_agents_for_variant`, which:

- Loads the immutable source and effective options for the selected variant.
- Uses the existing shared sidecar `agentsForGame`/`list_agents_for_game` runtime call.
- Returns game metadata needed by the form: player count, alternating/simultaneous/stochastic capabilities, runtime versions, and relevant notes.
- Returns compatible registered agent names, friendly names, defaults/limits, and availability errors.
- Returns trusted game/agent seedability assessments and explanations for display.
- Does not accept caller-supplied seedability claims. `create_simulation` must continue recomputing the trusted assessment to protect against stale UI data.

This enables one dynamic agent selector for each player, without hardcoding Ludii agent names in React or Rust.

## Frontend implementation sequence

### 1. Generate and inspect bindings

The current archive contains generated project, prototype, and variant bindings but not the generated simulation directory. The Rust binding test exports simulation files into a temporary directory and verifies the command names; it does not commit them into `client/src/shared/api/generated/`.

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

### 2. Create the simulation API feature

Follow the existing variant API pattern:

- `client/src/features/simulations/api/api-of-simulation.ts`
- Zod schemas for simulation, trial, summary, and agent catalogue DTOs.
- Query definitions for agent discovery, simulation listing/detail, trial listing, and summary.
- Mutations for create, start, pause, resume, stop, and cancel.
- A simulation-specific error wrapper and mapping for generated error constants.

`DtoOfSimulation.configurationJson` and `DtoOfTrial.resultJson` are JSON-encoded strings. Parse them and validate their shape at the API boundary. A later backend cleanup may replace them with nested Specta DTOs, but the first UI must not treat them as already-decoded objects.

### 3. Variant detail integration

Add a simulations section to `PageForVariantDetails`:

- Empty state when no simulations exist.
- List/table of existing simulations.
- Status, reproducibility classification, trial progress, seed, and creation date.
- A Create simulation action.
- Navigation to the simulation detail page.

Reuse the established resource-detail and data-table conventions rather than introducing a separate visual system.

### 4. Simulation creation form

Suggested fields:

- Name and optional notes.
- Number of trials.
- Seed.
- One registered agent assignment per player.
- Per-agent maximum thinking time, iterations, depth, and leniency, respecting the current supported adapter fields.
- Maximum decision turns per player.
- Optional starting-player rotation, enabled only for game types where the executor supports it (currently alternating-move games).

Seed behavior is a strict product requirement:

- Generate a random signed-64-bit-compatible decimal string once when the form instance initializes.
- Populate the seed input immediately.
- Let the user edit it.
- Do not regenerate it on re-renders, validation, or unrelated field changes.
- Validate the full signed `i64` range without converting through JavaScript `number`.

The current executor rejects arbitrary non-empty agent `parameters`. Do not expose unsupported JSON parameters in the first form.

Display the trusted reproducibility assessment (`bestEffort` or `guaranteed`) with its explanation. The frontend may render the trusted discovery response but must never decide or submit the authoritative classification.

### 5. Simulation detail and live progress

Build a detail page with:

- Simulation status and immutable configuration/seed.
- Trial completion counts and summary statistics.
- Trial rows with status, duration, move count, termination reason, and ranking where present.
- Trial result/move history details.
- Pause, Resume, Stop, and Cancel controls, shown/enabled according to state.

There is no business-level event stream today. Poll `get_simulation`/`get_simulation_summary` with TanStack Query while non-terminal. A successful Start command means that execution was accepted/scheduled; the simulation may remain `queued` while waiting for the single global worker slot. Treat `pausing`, `stopping`, and `cancelling` as intermediate states, not terminal results.

Explain control semantics:

- Pause takes effect between trials; the active trial is not interrupted.
- Stop waits for the active trial and preserves its result.
- Cancel kills the dedicated worker. The current trial may have no partial trace.
- One global worker slot is currently available. A paused simulation retains the slot, so it can block another simulation.

### 6. Testing plan

Frontend API tests:
- Generated command invocation and error mapping.
- JSON parsing and Zod validation of configuration/result strings.
- Seed boundary validation and no regeneration on re-render.
- Query invalidation/refetch behavior after each lifecycle mutation.

Form/component tests:
- Correct assignment count for the variant's player count.
- Game-filtered agent options, simultaneous/stochastic metadata, and no hardcoded list.
- Supported agent limits only.
- Editable seed initialized exactly once.
- Trusted reproducibility explanation.
- Validation and display of guaranteed-duplicate errors.

Page/workflow tests:
- Variant simulations empty/list states.
- Create → start → poll → inspect trials.
- Queued while worker slot is occupied.
- Pause/resume, Stop, and Cancel presentation.
- Completed, truncated, failed, stopped, and cancelled results.
- Shared ranks and player-to-agent swaps (do not invent agent attribution from player-indexed aggregates).
- Turn-cap behavior for a compound-move fixture before presenting the cap as uniform across all games.

## Phase 2 acceptance gate (run alongside the first UI slice)

1. Run Rust formatting/check/tests and Kotlin ktlint/detekt/tests on the project's supported toolchains.
2. Start Volvelle with the local Ludii JAR staged using `client/prepare-ludii-service.sh`.
3. Create a one-trial simulation from a real variant and verify the actual JSON-RPC process exchange.
4. Verify the trial and aggregate are persisted and retrievable after application restart.
5. Exercise worker startup failure, unexpected exit, RPC timeout, and forceful Cancel.
6. Exercise Pause/Resume between trials and Stop during an active trial.

## Out of scope for the initial frontend

- Per-move streaming progress.
- Pause in the middle of a Ludii trial.
- Parallel simulation workers.
- Arbitrary agent parameter editing.
- Guaranteed replay for agents that have independent unseeded RNGs.
- Agent-attributed post-swap statistics before a mapping-change timeline exists.
- Companion resource uploads/replay until the asset-transfer and identity model is implemented.
