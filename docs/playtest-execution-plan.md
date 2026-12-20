# Playtest execution implementation plan

This document turns the playtest and execution decisions in [Architecture](architecture.md) into an implementation sequence. It distinguishes mandatory execution correctness from optional randomness isolation and records the licensing constraints around the pinned Ludii dependency.

## Goals

Volvelle simulates independent playtest sessions in order to study gameplay strategies and game dynamics. The primary analytical question is how Ludii-defined player roles behave under the selected strategies. Participant/agent identity and behavioral traces provide additional context, especially when a game changes which participant controls a role.

The plan has four goals:

1. Preserve Ludii as the authority for game rules, turn progression, agent selection, and role swaps.
2. Guarantee that each Trial owns its mutable gameplay state and agent instances, while retaining one memory-efficient JVM for the Simulation.
3. Remove Volvelle's obsolete seed-management and seedability model, returning random initialization to Ludii's conventional behavior.
4. Record enough role and participant information to interpret outcomes and future procedural-persona behavior correctly.

## Frozen decisions

### Product and experiment semantics

- Volvelle is an automated playtesting workspace, not a general AI-agent benchmark.
- Gameplay strategy/persona is distinct from the Ludii player role and from the participant identity.
- The initial player-to-agent assignment is part of the Simulation configuration and is controlled by the user.
- Volvelle does not automatically rotate, randomize, or rebalance player assignments.
- A single registered strategy assigned to two slots produces two independent AI instances.
- Ludii owns the dynamic player-to-agent mapping after initialization. Volvelle delegates swaps, pie rules, turn selection, and agent selection to Ludii.
- Player-role outcomes are the primary view for studying game dynamics and role advantage. Participant/agent outcomes and behavioral measures are supplementary views.
- ConHex is a useful role-swap reference game in the pinned Ludii distribution: `lud/board/space/connection/ConHex.lud` defines the swap rule and Blue/Red player colours. Hex is another relevant example.

### Execution and randomness

- Every Trial is an independent match with a fresh configured Ludii `Game`, `Trial`, root `Context`, and AI instance for every assigned agent slot.
- Mutable game state, Trial history, root Context state, and mutable agent state must not be shared across Trials.
- One supervised JVM serves concurrent Trial requests. One JVM per Trial is rejected because its memory cost is unacceptable.
- Rust continues to own Simulation scheduling and admission through its shared Tokio semaphore; Kotlin executes individual Trial requests only.
- Volvelle does not generate, persist, transmit, or restore game RNG seeds and makes no reproducibility guarantee.
- Ludii initializes each fresh root Context using its normal RNG initialization.
- Volvelle does not force `wantsCheatRNG`; underlying agents retain their own Ludii setting and normal defaults.
- Randomness independence between concurrent Trials is desirable, but not required. The process-wide search RNG used by Ludii's standard Context-copy path may be shared; this does not relax the mandatory isolation of game and agent state.
- Do not modify or fork Ludii for RNG isolation unless a concrete correctness problem requires a Ludii change and the licensing path is resolved.

### Licensing

- The supplied Ludii 1.3.14 distribution/source archive identifies Ludii as CC BY-NC-ND 4.0. The official [Ludii downloads page](https://ludii.games/download.php) states the license; the [legal code](https://creativecommons.org/licenses/by-nc-nd/4.0/legalcode) controls its terms.
- Volvelle is AGPL-3.0 (`client/LICENSE`); this does not relicense Ludii or grant permission to distribute adapted Ludii material.
- Use the unmodified pinned Ludii dependency by default. Do not publish a modified Ludii source, patch, or binary without explicit additional permission or a separate license grant.
- If a Ludii change becomes necessary, first consider upstreaming it or obtain written permission that expressly covers both the change and the planned distribution. Keep a legal review of the combined Volvelle/Ludii distribution separate from engineering assumptions.
- A private non-commercial adaptation may be permitted by CC BY-NC-ND 4.0, but the license does not permit sharing the adaptation. Do not put private modified Ludii material in this repository or in a public patch.

## Current implementation gaps

The current implementation already has the main isolation structure: `LoaderOfLudiiGame.loadConfigured()` returns a fresh configured `Game`; `ExecutorOfLudiiTrial` constructs a fresh `Trial` and root `Context`; and `FactoryOfLudiiTrialAgents` resolves a new AI for each assignment. The loader's source metadata cache is intended to retain immutable option metadata, not mutable configured Games.

The current implementation has not yet completed the decisions above:

- Rust generates unique Trial seeds, stores them on Trial rows, and sends them to Kotlin.
- Kotlin restores the root Context RNG from the request seed before `game.start()`.
- Agent inspection and Simulation configuration expose seedability assessments.
- `AgentForExecution` currently forces `wantsCheatRNG` on.
- Trial results retain the initial and completion player-to-agent mappings, but do not record a structured actor/role attribution for each decision or an explicit initial mover.
- `turnsOfPlayers` counts Ludii player roles. It does not become participant-based when the game swaps roles.

These are migration targets, not a description of the desired end state.

## Implementation sequence

### Phase 1 — Remove Volvelle-owned seed management

1. Remove Trial seed generation and its seed-specific model/error handling in Rust. Preserve `fingerprint_of_ludii_source`; it is source-integrity hashing, not random-seed management (move it out of `model/seeds.rs` if that module is removed).
2. Remove `seed_of_game` from the Trial domain model, reconstitution/mapping code, coordinator dispatch, and persistence queries/inserts.
3. Remove seedability enums, assessments, DTO fields, inspection logic, and UI presentation for both games and agents. Retain game stochasticity metadata because it describes the game rules rather than seed control.
4. Remove `seedOfGame` from the Kotlin request contract and its strict required-field list.
5. Remove `SplitMix64` construction and `context.rng().restoreState(...)` from Trial initialization. Let `Context(game, Trial(game))` initialize the root RNG normally.
6. Remove the unconditional `setWantsCheatRNG(true)` from `AgentForExecution`. The wrapper must not override the underlying agent's native setting.
7. Remove generated/derived TypeScript contracts through the repository's normal generator; do not edit generated bindings by hand.
8. Add a forward SQLite migration to remove `seed_of_game` and its uniqueness constraint. Do not rewrite an already-applied migration.
9. Remove fixtures and assertions that exist only to preserve the old seed/seedability contract.

Acceptance criteria:

- No production request, DTO, model, persistence query, or UI field transports or stores a Volvelle-generated game seed.
- A Trial's root Context is created through Ludii's ordinary constructor and is not subsequently reseeded by Volvelle.
- No Volvelle wrapper forces cheat-RNG behavior.
- Game stochasticity remains available as descriptive metadata.

### Phase 2 — Make participant and player-role semantics explicit

1. Preserve the initial player-to-agent mapping as the Simulation's requested assignment and the Trial's observed initial mapping.
2. Capture the initial Ludii mover immediately after `game.start(context)` and expose it in the Trial result. Do not infer the first mover from a fixed assumption about Player 1.
3. Keep Ludii's `State.playerToAgent(player)` as the sole authority for current role ownership. Do not implement a Volvelle-side swap state machine.
4. Add structured decision-history records. Immediately before each Ludii model step, record the active player role and the current agent slot controlling it. For simultaneous-move games, record every active player/agent pair for the step. Preserve the Ludii move representation alongside that attribution.
5. Keep the initial and completion mappings. Interpret a winning player number through the completion mapping when deriving the participant/agent winner.
6. Keep role-based results primary. Add participant/agent-oriented views as supplementary derived data; do not change the meaning of player-role counts to make them appear participant-based.
7. Retain the raw serialized move history where useful, but do not rely on parsing display strings to recover decision ownership.

Acceptance criteria:

- A Trial records who started.
- A ConHex/Hex swap changes which agent slot Ludii maps to each player role without changing participant identity.
- Each recorded decision identifies both the Ludii player role and the agent slot that acted at that time.
- A result can state both the winning player role and the participant/agent controlling that role at completion.
- Turn and decision summaries clearly identify whether they are role-based or participant-based.

### Phase 3 — Enforce Trial execution independence

1. Keep one supervised JVM and Rust's existing semaphore-based Trial admission.
2. Keep a fresh configured `Game`, `Trial`, and root `Context` per Trial request. Do not share a configured Game or Context through caches or worker singletons.
3. Keep fresh AI instances per assigned slot and per Trial, including when multiple slots use the same registered strategy.
4. Audit worker-owned caches and singletons. Only immutable source/option metadata may cross Trial boundaries. Any mutable game-specific or agent-specific state must remain inside its Trial/agent instance.
5. Define the same rule for future custom agents and procedural personas: mutable search trees, persona state, counters, and episode memory are instance-owned, not static or process-global.
6. Keep scheduling, persistence, and concurrency policy in Rust. The Kotlin executor may run requests concurrently but must not share their game/agent objects.

Acceptance criteria:

- Two concurrently executing Trial requests never receive the same mutable `Game`, `Trial`, root `Context`, or AI instance.
- Two slots assigned the same registered strategy receive different AI objects.
- Caches shared across requests contain immutable metadata only.
- One JVM remains responsible for all Trial execution; no process-per-Trial design is introduced.

### Phase 4 — Review native random behavior without requiring random isolation

1. Document the root Context RNG and the separate process-wide search RNG used by Ludii's standard Context-copy path.
2. Accept shared search-randomness sequencing between concurrent Trials as a current non-reproducible behavior; do not mistake it for shared gameplay state.
3. Review the shared RNG's concurrent access only to determine whether it can cause a correctness/thread-safety failure. Random stream independence itself is not a release gate.
4. If a concrete issue requires a Ludii code change, first seek an upstream fix or written permission to distribute an adaptation. Do not solve it with one JVM per Trial or a Volvelle seed system.

Acceptance criteria:

- The documented execution contract distinguishes mandatory game/agent isolation from optional random-stream isolation.
- No unlicensed modified Ludii artifact is added to the repository or distributed with Volvelle.
- No per-Trial JVM or custom seed management is introduced.

### Phase 5 — Preserve the path to procedural personas

1. Treat a persona as a registered/custom gameplay strategy and configuration, not as a player role or an agent slot.
2. Keep each persona's mutable state within its per-Trial AI instance.
3. Extend structured decision history and result metrics without embedding persona-specific objectives in the generic Simulation scheduler.
4. Support behavioral measures (for example, action preferences and game-specific interactions) alongside role outcomes; wins alone are not a sufficient playtest description.

This phase is future work. It is not part of seed removal or the initial execution-correctness migration.

## Validation to perform during implementation

The repository's `AGENTS.md` governs when checks and experiments may be run. During the later implementation task, validate the requirements with focused checks rather than a broad performance campaign:

- Verify Trial object ownership through code paths and targeted worker-level tests for fresh Game/Context/AI instances.
- Verify same-strategy assignments create distinct AI objects.
- Verify a swap game such as ConHex records the changed mapping and attributes actions to the agent slot active at the time of each decision.
- Verify the initial mover is read from the started Ludii Context.
- Verify removal of seed fields from Rust/Kotlin DTOs, database persistence, generated TypeScript bindings, and UI.
- Review concurrent Trial execution for accidental mutable state reuse. Do not require identical outcomes between sequential and parallel runs.
- Treat shared search RNG behavior as acceptable unless a concrete correctness failure is found; do not require per-Trial random streams.

## Out of scope

- Benchmarking or ranking AI agents by general playing strength as an end in itself.
- Automatic seat rotation, randomized assignment, or automatic role balancing.
- One JVM process per Trial.
- Guaranteed seed reproducibility.
- Mandatory random-stream independence between Trials.
- Reimplementing Ludii's move selection, game rules, or player-swapping behavior.
- Distributing modified Ludii source or binaries without explicit additional permission.
