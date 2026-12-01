# Phase 0 — Ludii 1.3.14 findings

**Status:** Runtime discovery is complete for the tested scope. The four `ludii.*` RPC methods and their fixtures are diagnostic tools, not production APIs.

**Runtime:** Ludii 1.3.14, tested against the local JAR. The matching source archive was used to audit random-number-generator call sites.

## Tested fixtures

| Game | Behavior | Finding |
|---|---|---|
| Tic-Tac-Toe | Alternating, deterministic | Same-seed controlled-agent and uniform-fallback traces replayed. |
| Gavalata | Stochastic, four players | Same-seed traces replayed; the tested different seed changed the trace. |
| Minesweeper | Randomized setup | Context seeding reproduced the initial state hash. |
| Rock-Paper-Scissors | Simultaneous decisions | Both active players received decisions in one step. |
| Broken Line | Player swap | Mapping changed from `1→1, 2→2` to `1→2, 2→1`. |

Different seeds can legitimately produce the same outcome. A differing trace in one experiment is evidence, not a guarantee.

## Agent discovery and reproducibility

Two inventories serve different purposes:

- Classpath scanning found 29 classes assignable to `other.AI`. This is not the user-facing catalogue.
- `AIRegistry.generateValidAgentNames(game)` returns the game-filtered registry used by Ludii's own UI. Retain these registry names and instantiate with `AIRegistry.fromRegistry(name)`; the available list varies by game.

Observed registry sizes were 26 for Tic-Tac-Toe, 20 for Gavalata, 17 for Minesweeper, 3 for Rock-Paper-Scissors, and 26 for Broken Line. Multiple registry entries can resolve to one implementation class with different configurations.

No built-in agent is certified as fully seedable. `Context.rng()` controls game/setup randomness when restored before `Game.start(context)`. `Game.playout` accepts a separate seeded `Random` for its uniform-random fallback. However, built-in agents and search/playout strategies call `ThreadLocalRandom`; seeding the Context and playout argument does not control those paths.

A reproducibility guarantee must therefore cover the complete agent strategy path, not just the game seed. Classify unverified or non-seedable agents as best-effort, and never describe a simulation as deterministic solely because it has a seed.

## Execution limits and model behavior

Ludii exposes `AI.selectAction(Game, Context, maxSeconds, maxIterations, maxDepth)` and `AI.initAI(Game, playerID)`.

| Execution path | Time budget | Iteration/depth limits |
|---|---|---|
| `Model.startNewStep(...)` | Per-agent `maxSeconds` values | Forwards supplied shared iteration and depth limits. |
| `Game.playout(...)` | One shared thinking-time value | Passes `-1` and `-1`; it does not forward configured AI defaults as explicit per-call limits. |

A simultaneous two-player probe confirmed independent time budgets and shared iteration/depth limits. For a production runner that needs these controls, use `Model.startNewStep` or another verified execution loop rather than assuming `Game.playout` honors them.

## Mapping, rankings, and move history

`State.playerToAgent(playerId)` maps a player position to the agent slot currently controlling it. A swap action changes that mapping, so player identity and agent identity must not be treated as interchangeable. Production results retain mappings at trial initialization and completion as `mappingsOfPlayersToAgentsAtInitialization` and `mappingsOfPlayersToAgentsAtCompletion`.

Ludii rankings are indexed by player ID (index zero is unused); rank `1.0` is best and shared ranks can be fractional. Map player outcomes back to agents using the recorded mappings.

`Move.toString()` is human-readable, not a structured trial format. `Move.toTrialFormat(null)` round-tripped through `Move(String)` for the five tested fixtures. Validate serialized moves with the exact Ludii version used to write and read them.

## Interruption

`Model.interruptAIs()` signals active agents through `wantsInterrupt` and waits for their threads to finish. Cooperative test agents exited without changing the trial move count. It cannot forcibly stop an agent that ignores the signal, so interruption may block. Ludii exposes `unpauseAgents()` but no matching public `pauseAgents()` API.

The supported policy is therefore to pause between trials and treat cancellation latency as agent-dependent. Volvelle's forceful cancellation boundary is the dedicated JVM worker process, not Ludii's cooperative interrupt API.

## Diagnostic RPCs and verification

The shared sidecar retains four diagnostic methods:

| Method | Purpose |
|---|---|
| `ludii.capabilities` | Runtime/JVM version, reflected APIs, AI class inventory, and known RNG sources. |
| `ludii.probeSimulation` | Seed replay, setup/playout counts, rankings, mappings, timing, and move serialization. |
| `ludii.agentsForGame` | Game-filtered registered agents and conservative seedability labels. |
| `ludii.probeAgentControls` | Resource-limit forwarding and cooperative interruption. |

The Phase 0 source probes and executable harness exercised all five fixtures and checked game modes, seeded replay, random sources, move counts, serialization, agent discovery, swaps, limits, and interruption. The full Gradle/Kotest suite was not run in that environment; it requires JDK 25 and Gradle 9.6.1. Run the repository checks from `ludii-service/` before merging:

```sh
./gradlew ktlintCheck detekt test
```

**Implementation constraints carried forward:** not every built-in agent is seedable, non-cooperative agents are not guaranteed to interrupt, per-agent resource limits require the model step API, and player-to-agent mappings must be retained across swaps.
