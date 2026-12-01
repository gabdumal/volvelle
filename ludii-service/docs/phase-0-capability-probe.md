# Phase 0 — Ludii 1.3.14 capability findings

**Status:** implementation and runtime experiments complete for the Phase 0 scope. The diagnostic endpoints and their fixtures are intentionally temporary; they are discovery tools, not the production simulation API.

**Runtime under test:** Ludii 1.3.14, using the project's local `modules/service/libs/Ludii-1.3.14.jar` and matching source archive. The source archive was used to audit RNG call sites and method behavior; the executable probes ran against the JAR.

## 1. What Phase 0 delivered

The Kotlin sidecar now exposes four diagnostic operations:

| RPC method | Purpose |
|---|---|
| `ludii.capabilities` | Reflects important Ludii APIs, scans classes implementing `other.AI`, and reports known random sources. |
| `ludii.probeSimulation` | Executes seeded diagnostic playouts and reports trial outcomes, traces, setup/playout move counts, player-to-agent mappings, move serialization, and timing. |
| `ludii.agentsForGame` | Returns Ludii's own game-filtered agent registry and conservative seedability classifications. |
| `ludii.probeAgentControls` | Verifies per-player time and search-limit forwarding, the `Game.playout` limit behavior, and cooperative interruption. |

The endpoints are wired through the transport interface, service implementation, composite Volvelle service, and application composition root. Their request/response DTOs live in the transport module. Test games are included under `modules/service/src/test/resources/games/`.

## 2. Games exercised against the real runtime

| Fixture | Ludii behavior exercised | Observed result |
|---|---|---|
| Tic-Tac-Toe | Deterministic, alternating, two-player game | Same-seed controlled-agent and uniform-fallback traces replayed identically. |
| Gavalata | Stochastic dice, alternating, four-player game | Same-seed traces replayed identically; the tested different seed changed the trace. |
| Minesweeper | Randomized starting setup | Same Context seed reproduced the initial state hash; the tested different seed changed it. |
| Rock-Paper-Scissors | Simultaneous decisions | Both active players received AI decisions; same-seed traces replayed identically. |
| Broken Line | Swap rule and player-to-agent remapping | The probe selected the legal swap move and observed mapping `1→1, 2→2` change to `1→2, 2→1`. |

The probe compares same-seed initial states, traces, completion status, winner, end type, rankings, and serialized moves. A different seed changing an observed trace is useful experimental evidence, not a guarantee: two distinct seeds can legitimately produce the same outcome by chance.

### Trial move counts and results

`Game.start(context)` can record setup moves before playout begins. The diagnostic result therefore separates:

- `setupMoveCount`: trial moves already recorded after `Game.start`;
- `playoutMoveCount`: moves added by the diagnostic playout;
- `trialMoveCount`: total moves in the resulting trial.

The invariant is `trialMoveCount = setupMoveCount + playoutMoveCount` for the tested path.

The probe returns `Trial.over()`, `Trial.status().winner()`, `Trial.status().endType()`, `Trial.ranking()`, and both readable and serialized move traces. Ludii's ranking array is indexed by player ID; index zero is the unused slot. Rank `1.0` is best and larger values are worse. Shared ranks can be fractional, so a ranking is not a numeric game score. For swap-rule games, convert player-indexed outcomes to agent outcomes with the trial's player-to-agent mapping.

### Move-history serialization

A human-readable `Move.toString()` is not the structured trial representation. The probe records `Move.toTrialFormat(null)` and reconstructs each entry with the public `Move(String)` constructor. All entries in the five exercised fixtures passed the round-trip check. The serialized representation is the appropriate Phase 1 starting point for preserving a trial move history; validate it with the exact Ludii version on both write and read paths.

## 3. Agent discovery and compatibility

Two different inventories exist and must not be conflated:

1. `ludii.capabilities` scans the JAR for classes assignable to `other.AI`. The supplied runtime contains 29 discovered AI implementation classes. This is a runtime class inventory, not the user-facing catalogue.
2. `utils.AIRegistry.generateValidAgentNames(game)` returns the game-filtered registry used by Ludii's own agent-selection UI. Instantiate a selected entry with `utils.AIRegistry.fromRegistry(registeredName)`.

The observed registry sizes in the tested 1.3.14 fixtures were:

| Game | Registered built-in agent entries |
|---|---:|
| Tic-Tac-Toe | 26 |
| Gavalata | 20 |
| Minesweeper | 17 |
| Rock-Paper-Scissors | 3 |
| Broken Line | 26 |

The registry names, not the concrete implementation class names, are the identifiers to retain in a future simulation configuration. Multiple registry names can instantiate the same implementation class with different configuration (for example, many MCTS variants resolve to `search.mcts.MCTS`). The available list is game-dependent; never hardcode it in the frontend or Rust.

`ludii.agentsForGame` returns each registered name, implementation class, friendly name, default time/iteration/depth/leniency values when available, and a seedability status:

- `NOT_GUARANTEED`: the implementation or known strategy path uses `ThreadLocalRandom` in Ludii 1.3.14;
- `UNVERIFIED`: no complete deterministic-seeding guarantee has been established for that agent and its configured strategy path.

No built-in agent is currently certified as fully deterministic from a simulation seed. This is deliberate: absence of a direct `ThreadLocalRandom` reference in an AI class is not proof that its policies, playout strategies, or helper components use no other unseeded RNG.

## 4. Random-number generation and seed behavior

A simulation seed is not a single setter call. The tested execution path has multiple independent random sources.

| Random source | Ludii 1.3.14 surface | Finding |
|---|---|---|
| Game rules and randomized setup | `Context.rng()` | Returns `org.apache.commons.rng.core.source64.SplitMix64`. Restore the state before `Game.start(context)` with `context.rng().restoreState(SplitMix64(seed).saveState())`. |
| Uniform-random fallback inside `Game.playout` | Final `java.util.Random` argument | Supply a seeded `Random`; passing `null` uses `ThreadLocalRandom.current()`. |
| Temporary controlled AI used by the probe | agent-owned `java.util.Random` | The probe creates one independent stream per player, derived from the simulation seed and player ID. Same-seed trace replay was verified. |
| Built-in `utils.RandomAI` | `ThreadLocalRandom.current()` | No public seed setter; Context seeding does not control it. |
| Built-in search and playout strategies | Multiple `ThreadLocalRandom` call sites | Not globally controlled by the Context or `Game.playout` Random argument. Audit the complete configured strategy path. |
| Interactive model random fallbacks | `ThreadLocalRandom` in alternating, simultaneous, and simulation model classes | Not controlled by the Context seed. These are interactive `randomStep`/invalid-move fallback paths, distinct from the tested `Game.playout` random fallback. |

The source audit found random use in `utils.RandomAI`, Flat Monte Carlo, Heuristic Sampling, One-Ply No Heuristic, MCTS selection/final-move/playout components, Alpha-Beta, BRS+, UBFM-family search, Proof Number Search, and related policy/selector code. This means a Context seed plus a seeded `Game.playout` argument cannot promise deterministic results for every built-in AI.

**Phase 1 requirement:** define an explicit deterministic execution policy. A strict mode must accept only agents whose entire runtime path is verified seedable, or use Volvelle-controlled replacements/adapters. If a nondeterministic built-in agent is allowed, persist and display that reproducibility is not guaranteed. Never label a simulation deterministic solely because its configuration contains a seed.

For sequential trials, derive deterministic independent per-trial streams from the simulation seed and trial index, and then derive agent streams from that trial seed and stable player/agent identifiers. Do not reuse mutable RNG objects across trials. If parallel execution is ever introduced, retain the same derivation so each trial's result is independent of scheduling order.

## 5. Agent limits and execution paths

Ludii exposes `AI.selectAction(Game, Context, double maxSeconds, int maxIterations, int maxDepth)` and `AI.initAI(Game, playerID)`.

The experiments distinguish two ways of invoking an AI:

| Execution API | Time limits | Iteration/depth limits |
|---|---|---|
| `Model.startNewStep(context, agents, maxSecondsByAgent, maxIterations, maxSearchDepth, ...)` | Forwards each active agent's own `maxSeconds` entry. | Forwards the supplied shared `maxIterations` and `maxSearchDepth`. |
| `Game.playout(context, agents, thinkingTime, ..., random)` | Forwards the same `thinkingTime` to each selected agent. | Passes `-1` and `-1`; it does not forward the AI's configured defaults as explicit per-call limits. |

The probe used distinct per-player time limits (1.25s for player/agent slot 1 and 2.5s for slot 2) with iteration 17 and depth 9. In a simultaneous two-player game, both active agents observed their own time limit and the shared iteration/depth limits. In an alternating game, only the active mover's agent was invoked during that step.

**Phase 1 requirement:** choose `Model.startNewStep` or another verified execution loop if the runner needs independent per-agent time budgets or iteration/depth limits. Do not assume `Game.playout` honors those parameters. Keep the user-facing standard setting (maximum thinking time per move) distinct from the experiment's maximum number of turns/actions.

The probe reports total `Game.playout` wall time and the number/aggregate/average decision time measured inside its temporary random legal-move agent. Timing entries identify the initialized agent slot (`slotOfAgent`), not the current player position after a swap; use the recorded player-to-agent mapping when correlating agent identity with player outcomes. Those timings validate instrumentation and provide a baseline only; they are not representative of production search-agent performance. Production runner instrumentation must measure each real agent's `selectAction` duration separately from game-state transition and trial overhead.

## 6. Player-to-agent mapping and player swaps

Ludii's `State.playerToAgent(playerId)` maps a player/color position to the agent slot that currently controls it. It is normally an identity mapping at game start, but a swap action changes it. `Game.playout` uses this mapping to choose the AI from the supplied one-based agent list; index zero is a placeholder.

The Broken Line fixture verifies this in an actual trial:

- initial mapping: player 1 → agent 1; player 2 → agent 2;
- swap action: `[Swap:player1=2,player2=1,...]`;
- final mapping: player 1 → agent 2; player 2 → agent 1.

The observed trial ranking was player-indexed (`[0.0, 2.0, 1.0]` for this run), while the mapping identifies which agent controlled each player position at completion. The runner must retain the mapping (ideally as a mapping snapshot at least at trial start and end, and after any swap action if analysis requires exact control history). Do not assume `playerId == agentId` for an entire trial.

For simultaneous games, the model asks every active player/agent for a decision and combines the returned moves for the step. The Rock-Paper-Scissors test verifies two agents are invoked in a single simultaneous step.

## 7. Cancellation and pause behavior

The probe starts asynchronous AI thinking through `Model.startNewStep` and then calls `Model.interruptAIs()`.

Observed behavior:

- Ludii sets each active AI's `wantsInterrupt` signal.
- A cooperative test AI that polls this signal exits; the probe verified this for alternating and simultaneous models.
- After cooperative interruption, the model reported ready/not-running and the trial move count was unchanged.
- `interruptAIs()` waits for the AI threads to finish. It does not forcibly terminate a non-cooperative AI, so it can block if an agent ignores `wantsInterrupt`.
- Ludii exposes `unpauseAgents()` but no symmetric public `pauseAgents()` on the Model API.

**Phase 1 requirement:** implement Stop as a cooperative request and document that cancellation latency depends on agent behavior. Treat a non-cooperative third-party agent as potentially non-interruptible. For the first release, support Pause at a safe boundary between trials; do not promise pausing an AI in the middle of search unless Volvelle wraps the agent in a verified cooperative pause mechanism.

## 8. RPC and diagnostic request shapes

All endpoints are temporary JSON-RPC diagnostics. The actual transport uses LSP4J JSON-RPC with Content-Length framing.

### `ludii.capabilities`

No parameters. Reports the runtime version, JVM version, reflected API for the classes needed by Phase 1, discovered AI implementation classes, and known RNG source information.

### `ludii.probeSimulation`

```json
{
  "contentOfSource": "(game ...)",
  "seed": 123456789,
  "maxActions": 200
}
```

`contentOfSource` and `seed` are required. `maxActions` defaults to 1,000 and is bounded to 1–100,000. Each request performs six diagnostic playouts: two same-seed runs with a temporary seeded AI, two same-seed uniform-random fallback runs, and one distinct-seed comparison for each path. It reports the first controlled-AI run plus replay-comparison booleans.

### `ludii.agentsForGame`

```json
{
  "contentOfSource": "(game ...)"
}
```

Returns the exact `AIRegistry` entries available for the loaded default game, with class and config metadata and conservative seedability labels.

### `ludii.probeAgentControls`

```json
{
  "contentOfSource": "(game ...)",
  "seed": 123456789
}
```

Runs the limit-forwarding and cooperative interruption probes. It is a diagnostic operation; do not use it as a production trial execution endpoint.

## 9. Files and tests added or updated

Implementation:

- `InspectorOfLudiiCapabilities.kt`
- `ProbeOfLudiiSimulation.kt`
- `ListerOfLudiiAgents.kt`
- `ProbeOfLudiiAgentControls.kt`
- transport DTOs and `ServiceOfLudiiCapabilities` RPC contract
- service handler, composite service delegation, and application wiring

Fixtures:

- `Tic-Tac-Toe.lud`
- `Gavalata.lud`
- `Minesweeper.lud`
- `Rock-Paper-Scissors.lud`
- `Broken Line.lud`

Integration coverage includes seed replay, randomized setup, stochastic moves, simultaneous decisions, swap mapping, move serialization, game-filtered agent discovery, per-agent resource limits, and cooperative cancellation.

## 10. Verification status and limits

The Phase 0 Kotlin source set was compiled directly against the supplied Ludii 1.3.14 JAR. The executable probes were run against all five fixtures. The new integration test sources were syntax/type-checked with temporary Kotest DSL stubs; this is not a substitute for running the actual Gradle/Kotest suite. A separate executable assertion harness then re-ran the same runtime paths against the five checked-in fixtures and passed the game-mode, seeded-replay, RNG, move-count, serialization, agent-catalogue, swap-mapping, resource-limit, and cooperative-interruption assertions.

The complete Gradle/Kotest suite and ktlint/Detekt tasks were not run in this environment: the project requires Java 25 and Gradle 9.6.1, while the available runtime is Java 21 and the Gradle distribution/dependencies could not be fetched. The executable assertion harness validates the real Ludii APIs but does not replace the repository test task. Run the full checks locally before merging.

Run locally from `ludii-service/`:

```sh
./gradlew ktlintFormat ktlintCheck detekt test
```

`LongMethod` is intentionally disabled under Detekt's `complexity` rule set. `ComplexCondition` remains enabled and must be addressed in code rather than suppressed or disabled.

## 11. Phase 0 exit criteria and handoff

The Phase 0 questions are now answered for the standard Ludii 1.3.14 paths exercised here:

- How to seed Context-driven setup and `Game.playout` fallback randomness.
- Why Context seeding alone is not enough for built-in AI determinism.
- How to discover the actual game-filtered built-in agent catalogue.
- How alternating and simultaneous models request agents and receive resource limits.
- How cooperative AI interruption behaves and why it is not forceful cancellation.
- How trial status/rankings and move history are extracted/serialized.
- Why player-to-agent mapping must be retained when a game can swap players.

The remaining Phase 0 limitation is intentional, not an open discovery task: not every built-in AI is certifiably seedable, and a non-cooperative AI cannot be assumed cancellable. Phase 1 must encode these constraints rather than hiding them.

**Recommended next phase:** implement Rust simulation domain/configuration/persistence and define the production Kotlin runner contract from these verified findings. Use sequential trials first, derive deterministic per-trial seeds, store player-agent mapping and immutable configuration, and report reproducibility capability explicitly.
