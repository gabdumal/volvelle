# Agent Brief: Implement Simulation Feature

## 1. Objective

Implement a Simulation feature in Volvelle that allows users to evaluate a game Variant by running multiple games between AI agents using the integrated Ludii engine.

A Simulation represents an experiment consisting of multiple individual games (Trials). Users can configure an AI agent for each player, specify thinking-time limits, configure experiment options, and execute the Simulation.

The feature must provide:
- Simulation management from the Variant detail page.
- A form for configuring and creating Simulations.
- Asynchronous execution through the Kotlin/Ludii service.
- Progress monitoring and execution controls.
- Persistent results for every completed Trial.
- Aggregated statistics for the entire Simulation.
- Reproducibility through a configurable random seed.

Follow existing Volvelle architectural conventions, UI patterns, naming conventions, and code organization.

> **Implementation status:** Phase 0 discovery is complete. The exact Ludii 1.3.14 API findings, tested game fixtures, RNG limitations, agent catalogue behavior, resource-limit forwarding, cooperative interruption, player swapping, and move serialization are consolidated in [the Phase 0 capability report](../ludii-service/docs/phase-0-capability-probe.md). The diagnostic Kotlin endpoints are not the production Simulation runner. The next implementation milestone is Phase 1 (Rust domain/persistence), followed by the production Kotlin runner.

## 2. Domain Concepts

Use the following terminology consistently:

- **Variant:** The game configuration being evaluated.
- **Simulation:** An experiment associated with a Variant.
- **Trial:** One individual game played within a Simulation.
- **Player:** A player position in the game.
- **Agent:** The AI controlling a player position.

A Simulation contains multiple Trials. Each Trial represents one complete game.

## 3. Variant Detail Page

Add a Simulations section to the Variant detail page, following the existing patterns used by other resource collections.

Display a table containing:

- Simulation name.
- AI agents / matchup.
- Number of completed games versus requested games.
- Status.
- Result summary, when available.
- Creation date.

Provide a button to create a new Simulation.

Users must be able to open an existing Simulation to inspect its execution status, configuration and results.

## 4. Create Simulation Form

The creation form must adapt dynamically to the number of players defined by the Variant.

### 4.1 General settings

Include:

- Name.
- Optional description or notes.
- Number of Trials (games).
- Random seed.

Offer convenient presets for the number of games, such as 10, 30 and 50, while allowing a custom value.

### 4.2 Random seed

The random seed is an important part of the Simulation configuration.

Implement the following behavior:

1. Automatically generate a random seed when the Create Simulation form is initialized.
2. Immediately populate the seed input with this generated value.
3. The user can inspect and edit the generated seed before creating the Simulation.
4. If the user does not modify the seed, the automatically generated value must still be used.
5. If the user enters a different seed, use the user-provided value.
6. Allow the user to explicitly clear the seed if an unseeded execution is supported.
7. Validate the seed according to the supported Ludii/JVM seed representation.

The seed must be generated only once when the form is initialized, not every time the form re-renders or another field changes.

Display the seed as a normal editable input, not as a hidden or automatically changing value.

Optionally provide a button to generate a new seed.

**Seed propagation requirements:**

The selected seed must be passed through the entire execution pipeline:

Frontend → Rust → Kotlin → Ludii.

It must control all applicable random operations involved in the Simulation, including:

- Ludii game randomness and stochastic events.
- Random AI decisions.
- Randomized starting-player assignments.
- Randomized player-order rotations.
- Other experiment-level randomization.

All random operations must use a consistent, seeded random-number generation strategy wherever technically possible. A seed must initialize every applicable RNG independently; it is not sufficient to set only `Context.rng()`.

Verified Ludii 1.3.14 surfaces are `Context.rng()` (SplitMix64) and the final `java.util.Random` argument to `Game.playout`. Built-in `RandomAI` and several built-in search/playout strategies use `ThreadLocalRandom`, which those seed surfaces do not control. The current game-filtered agent endpoint reports `NOT_GUARANTEED` for known affected implementations and `UNVERIFIED` for agents whose complete configured path has not been certified. No built-in agent is currently certified as deterministic from a Simulation seed.

A strict reproducibility mode must reject agents whose complete path is known not to be seedable and must not silently classify unverified agents as deterministic. When such agents are permitted outside strict mode, the Simulation configuration and result must explicitly state that replay is not guaranteed.

Do not create independent unseeded random generators for individual Trials or execution steps. For sequential Trials, derive deterministic per-Trial seeds from the Simulation seed and Trial index, then derive separate agent streams from the Trial seed and stable player/agent identifiers. If parallel execution is introduced later, use the same derivation so Trial results do not depend on scheduling order.

The seed must be persisted as part of the immutable Simulation configuration and returned when the Simulation is retrieved.

A Simulation created with the same configuration and seed should produce reproducible results, subject to Ludii's RNG behavior, agent implementations, engine version and execution characteristics.

Important: Validate the actual Ludii 1.3.14 API to determine how its random-number generator is initialized and whether individual agents maintain separate random generators. Do not assume that setting a seed in one Context automatically controls every source of randomness.

For reliable initial reproducibility, execute Trials sequentially. If parallel execution is introduced later, define a deterministic per-Trial seed derivation strategy.

### 4.3 AI configuration per player

For every player position, provide:

- AI algorithm selector.
- Maximum thinking time per move.
- Advanced AI settings when supported.

The available AI agents must be discovered dynamically through the Kotlin/Ludii service.

Do not hardcode the AI catalogue in the frontend or backend.

The agent discovery mechanism must expose compatibility information for the selected Variant.

The actual available list must come from the bundled Ludii version through `utils.AIRegistry.generateValidAgentNames(game)`. Persist the Ludii registry name, not only the concrete class name: different menu entries can instantiate the same implementation class with different strategy settings. The list is game-dependent and must never be hardcoded.

Expose the agent's seedability classification and resource-limit capabilities alongside its name. Treat `NOT_GUARANTEED` and `UNVERIFIED` as different from a verified deterministic agent; no built-in agent currently has a verified deterministic classification.

### 4.4 AI resource limits

Standard setting:
- Maximum thinking time per move.

Advanced settings, where supported:
- Maximum iterations.
- Maximum search depth.
- Leniency.
- Agent-specific parameters.

Not every AI supports every parameter. Only expose applicable controls.

### 4.5 Experiment options

Include:

- Optional maximum turn limit per player.
- Optional starting-player rotation.

Starting-player rotation must be implemented as an experiment-level option, with the actual assignment recorded for every Trial.

Do not confuse the maximum turn limit with the AI thinking-time limit.

### 4.6 Creation behavior

When the user submits the form:

1. Validate the configuration.
2. Persist the Simulation and its immutable configuration.
3. Generate its initial lifecycle status.
4. Submit the execution task.
5. Navigate to the Simulation detail page.

The user should not have to wait for all Trials to finish before navigating.

## 5. Simulation Detail Page

Implement a dedicated detail page for each Simulation.

The page must present two different aspects of the Simulation:

- Execution progress while it is running.
- Results and analysis after it completes.

### 5.1 Execution information

Display:

- Simulation name.
- Associated Variant.
- Current lifecycle status.
- Completed Trials / requested Trials.
- Progress percentage.
- Elapsed time.
- Estimated remaining time, when enough information is available.
- Current Trial number.
- Current move count, when available.
- Current player and agent, when available.

Progress must update without requiring a page refresh.

The Simulation must continue executing when the user navigates away from its detail page.

### 5.2 Execution controls

Provide:

- Pause.
- Resume.
- Stop.

Stop must request graceful termination at a safe execution point.

Pause must initially take effect at a safe boundary between Trials. Ludii 1.3.14 exposes `unpauseAgents()` but no symmetric public `pauseAgents()` operation; do not promise in-search pause without a Volvelle-controlled cooperative wrapper.

Stop must use a cooperative execution request. Ludii `Model.interruptAIs()` sets `AI.wantsInterrupt` and waits for active agents to exit; it does not forcibly terminate a non-cooperative AI. Do not promise immediate interruption while an agent is calculating its next move, and surface a non-interruptible agent limitation clearly.

Preserve all completed Trial results when a Simulation is stopped.

### 5.3 Lifecycle statuses

Implement explicit states:

- Queued.
- Running.
- Paused.
- Stopping.
- Completed.
- Canceled.
- Failed.

Validate all state transitions and prevent invalid operations.

## 6. Trial Results

Each completed Trial must preserve its individual result.

Ludii's Trial object records the complete sequence of game states and moves.

Its result includes:
- Status: winner identification, or zero for a draw.
- Ranking: an array containing the outcome ranking for every player.

**Important:** Ludii uses player rankings as its general outcome representation. Do not assume every game has a conventional numeric score.

For N-player games:
- Rank 1 is the best outcome.
- Rank N is the worst outcome.
- Players can share ranks.
- Draws can produce fractional rankings.

Persist the actual ranking array rather than deriving the entire result from the winner status.

Also collect, where available:

- Trial number.
- Initial player-to-agent mapping.
- Final player-to-agent mapping (and mapping changes if required for per-agent analysis).
- Move count, distinguishing setup moves from playout moves where relevant.
- Start and finish timestamps.
- Wall-clock duration.
- Per-agent thinking-time measurements.
- Final game state.
- Move history in a versioned Ludii Trial serialization format.

Ludii's `Trial.ranking()` is player-indexed (index zero is unused), rank 1 is best, larger ranks are worse, and tied ranks can be fractional. Do not interpret these values as numeric scores. Apply the final/recorded player-to-agent mapping when aggregating results by Agent.

Player-to-agent mapping is especially important for games involving player swapping.

Do not assume that an agent's original seat always corresponds to the same player position throughout the game.

Only completed Trials should contribute to normal outcome statistics.

## 7. Simulation Statistics

Calculate aggregate statistics from the persisted Trial results.

### 7.1 General statistics

- Requested Trials.
- Completed Trials.
- Interrupted Trials.
- Completion rate.
- Total execution time.
- Average game duration.
- Median game duration.
- Average move count.
- Median move count.

### 7.2 Player / agent statistics

- First-place rate.
- Average rank.
- Rank distribution.
- Win rate where applicable.
- Draw rate.
- Average thinking time.
- Maximum thinking time.

For multiplayer games, emphasize ranking distributions and average rank rather than restricting the interface to wins and losses.

Do not invent numeric scores from rankings.

Collect game-specific scores only when Ludii exposes a meaningful score.

### 7.3 Future analysis

Keep the architecture extensible for additional Ludii game-analysis metrics:

- Average branching factor.
- Game length estimation.
- Game-tree complexity.
- Game-tree complexity without state repetition.
- Playouts per second.
- AI analysis reports.
- AI visualization data.

These are future capabilities, not requirements for the initial release.

## 8. Frontend Results Interface

Once execution completes, present the following sections:

### Summary

Show aggregate statistics and comparisons between agents.

### Trials

Display a table of individual games, including:

- Trial number.
- Winner or draw.
- Player rankings.
- Move count.
- Duration.
- Completion status.

Allow users to open individual Trial details.

### Configuration

Display the immutable configuration used for the Simulation, including:

- Variant and effective game options.
- AI assignments.
- Thinking-time limits.
- Advanced AI settings.
- Number of Trials.
- Random seed.
- Starting-player rotation using deterministic player-to-agent mapping changes, with assignment recorded per Trial.
- Maximum turn limit.
- Ludii engine version.

The seed must always be visible in the Simulation configuration, including when it was automatically generated.

Preserve the configuration after completion, cancellation or failure.

## 9. Backend Architecture

Respect Volvelle's existing architecture:

### React / TypeScript

Responsible for:
- Simulation collection.
- Creation form.
- Agent selectors.
- Progress display.
- Process controls.
- Result visualization.

### Rust / Tauri

Responsible for:
- Simulation domain.
- Validation.
- Persistence.
- Lifecycle management.
- Execution orchestration.
- Cancellation and pause/resume requests.
- Aggregation of Trial results.

Rust must remain the authoritative owner of the Simulation domain.

### Kotlin / Ludii

Responsible for:
- AI discovery.
- Agent compatibility checks.
- Trial creation.
- Ludii game execution.
- Seed initialization and propagation for every supported random source.
- AI execution instrumentation and resource-limit forwarding.
- Result extraction, including ranking and player-to-agent mapping.
- Versioned move-history serialization.
- Progress reporting and cooperative execution controls.

### SQLite

Responsible for persistent storage of:
- Simulation configurations.
- Lifecycle information.
- Player-agent configurations.
- Individual Trial results.
- Optional move histories.

## 10. Database Model

Introduce the following entities, adapting naming and relationships to existing project conventions.

### simulations

- id
- id_of_variant
- name
- notes
- status
- configuration
- requested_trial_count
- completed_trial_count
- created_at
- started_at
- finished_at
- error

The configuration must include the seed and an immutable snapshot of the effective Variant configuration.

### agents_of_simulation

- id
- id_of_simulation
- player_number
- agent_id
- agent_configuration

### trials_of_simulation

- id
- id_of_simulation
- trial_number
- status
- ranking
- initial_player_to_agent_mapping
- final_player_to_agent_mapping
- move_count
- duration
- started_at
- finished_at

### moves_of_trial

Optional entity for storing a normalized or compressed representation of the move history.

Avoid unnecessary duplication. Follow existing database conventions and migration patterns.

## 11. Asynchronous Execution

Do not implement Simulation execution as one long-running synchronous JSON-RPC request.

Use an asynchronous execution model:

1. Rust creates and persists the Simulation.
2. Rust submits an execution task to Kotlin.
3. Kotlin acknowledges the task.
4. Kotlin executes Trials independently of frontend navigation.
5. Progress updates are communicated to Rust.
6. Rust persists Trial results and lifecycle updates.
7. Frontend observes the latest state.
8. Final results become available when execution completes.

Extend the existing communication mechanism.

Suggested notifications:

- simulation.progress
- simulation.trial.completed
- simulation.paused
- simulation.completed
- simulation.failed

Reuse existing transport mechanisms where possible rather than introducing an unnecessary new communication layer.

## 12. Execution Strategy

Start with sequential Trial execution.

Although Ludii supports separate Trial objects and parallel processing, parallel execution introduces additional complexity around memory consumption, agent state, random seeds and reproducibility.

Sequential execution is the preferred initial implementation.

Design the runner so parallel execution can be introduced later.

Use cooperative cancellation. Pause between completed Trials in the initial release; in-search pause is not a verified Ludii 1.3.14 capability.

Ensure the execution loop correctly handles:
- Alternating-move games.
- Simultaneous-move games.
- Stochastic games.
- Games with multiple players.
- Games with player swapping.

Do not assume all games follow conventional two-player alternating turns.

## 13. Implementation Phases

### Phase 0 — Ludii execution proof of concept <badge>Complete</badge>

The discovery work has been implemented and exercised against Ludii 1.3.14. See [Phase 0 capability findings](../ludii-service/docs/phase-0-capability-probe.md) for exact APIs, endpoints, fixture results, RNG audit, execution-limit semantics, cancellation limitations, mapping behavior, and serialization verification.

Completed:

- Runtime class/API inventory and game-filtered agent discovery through Ludii's own registry.
- Compatibility and conservative per-agent seedability reporting.
- Seeded Context setup, `Game.playout` fallback, controlled agent streams, and repeatability experiments.
- Deterministic, stochastic, randomized-setup, simultaneous, and player-swap fixtures.
- Trial status, winner, end type, ranking, move counts, move trace, and round-trip move serialization.
- Initial/final player-to-agent mapping, including an observed swap from `1→1, 2→2` to `1→2, 2→1`.
- Per-agent thinking-time instrumentation and total playout duration measurement.
- `Model.startNewStep` resource-limit forwarding versus `Game.playout`'s time-only (`-1/-1` iteration/depth) behavior.
- Cooperative interruption behavior and the limitation for non-cooperative AIs.

The result is diagnostic instrumentation, not a production batch runner. Its findings constrain Phase 1 and Phase 2; in particular, no built-in agent is yet certified deterministic from the Simulation seed.

### Phase 1 — Rust domain and persistence

- Add Simulation domain models.
- Add commands and validation.
- Implement database migrations.
- Persist configuration snapshots, including the seed.
- Persist Trial results.
- Implement lifecycle management.
- Implement result aggregation.

Deliverable: A testable Simulation domain.

### Phase 2 — Kotlin runner and communication

- Replace temporary probes with a production execution API.
- Reuse Ludii's game-filtered agent registry and seedability metadata.
- Implement compatibility validation and explicit deterministic/nondeterministic execution policy.
- Implement seeded sequential Trial execution with deterministic per-Trial/per-agent seed derivation.
- Choose an execution path that actually forwards the required per-agent time limits and iteration/depth settings; `Game.playout` does not forward iteration/depth limits.
- Record player-to-agent mappings and account for swap moves.
- Add versioned move-history serialization, progress notifications, and per-agent timing metrics.
- Add cooperative Stop and Pause/Resume at Trial boundaries.
- Connect execution results to Rust persistence.

Deliverable: Fully executable Simulations without frontend dependencies.

### Phase 3 — Frontend

- Add Simulations section to Variant detail.
- Implement creation form.
- Implement dynamic player-agent configuration.
- Generate and populate the random seed automatically.
- Allow seed editing.
- Implement Simulation detail page.
- Add progress and process controls.
- Add Trial results table.
- Add aggregate statistics.

Deliverable: Complete user-facing workflow.

### Phase 4 — Advanced features

- Starting-player rotation using deterministic player-to-agent mapping changes, with assignment recorded per Trial.
- Advanced reproducibility options.
- Move-history playback.
- Advanced AI diagnostics.
- Ludii game-analysis metrics.
- Parallel execution.
- Custom third-party AI JARs.

## 14. Important Technical Requirements

- Follow existing Volvelle architectural patterns.
- Do not hardcode Ludii AI names in the frontend.
- Discover capabilities from the actual integrated Ludii version.
- Keep Simulation configuration immutable once execution starts.
- Always persist the automatically generated seed.
- Seed Context RNG, playout fallback RNG, each Trial's streams, and each agent stream independently.
- Never claim built-in-agent reproducibility without verifying its complete configured strategy path; current built-in classifications are `NOT_GUARANTEED` or `UNVERIFIED`.
- Preserve initial/final player-to-agent mappings because player swaps change which Agent controls each player position.
- Do not promise in-search Pause or forceful cancellation for non-cooperative agents.
- Persist each completed Trial independently.
- Preserve completed results after cancellation or failure.
- Never count incomplete Trials as completed results.
- Keep execution independent of frontend component lifetimes.
- Do not block the main application while Simulations execute.
- Keep the initial implementation sequential.
- Do not introduce unnecessary dependencies or unrelated architectural changes.

## 15. Acceptance Criteria

The feature is complete when the following workflow works end to end:

1. A user opens a Variant detail page.
2. The user creates a Simulation.
3. The form dynamically displays one AI configuration for each player.
4. A random seed is automatically generated and populated in the seed input.
5. The user can keep the generated seed or replace it with a custom seed.
6. The user configures the number of games and AI thinking times.
7. The user starts the Simulation.
8. The application navigates to its detail page.
9. Trials execute asynchronously through Ludii.
10. Progress is persisted and displayed.
11. The user can leave and return without interrupting execution.
12. The user can stop a Simulation without losing completed results.
13. All completed Trials have persisted rankings and relevant metadata.
14. The completed Simulation displays aggregate statistics and individual game results.
15. The configuration, including the random seed, remains available for inspection.
16. Running the same supported configuration with the same seed produces reproducible results under the verified execution conditions.

## 16. Current next task

Phase 0 is complete. Do not rebuild its diagnostic endpoints as production execution APIs. Read the [Phase 0 capability report](../ludii-service/docs/phase-0-capability-probe.md), then proceed with Phase 1: define the Rust Simulation domain, immutable configuration snapshot, seed/agent determinism policy, Trial result model, lifecycle, persistence, and aggregation. Design Phase 2's Kotlin runner contract from the verified 1.3.14 findings rather than assuming one `Game.playout` call satisfies all resource-limit or reproducibility requirements.
