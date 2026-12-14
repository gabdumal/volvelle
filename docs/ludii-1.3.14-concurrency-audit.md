# Ludii 1.3.14 Same-JVM Concurrency Audit

This audit records the source-level findings used to scope the Phase 2 experimental two-slot prototype. It is not a blanket certification of Ludii for concurrent Trials. The dependency remains the unmodified `Ludii-1.3.14.jar`; source references below are from the matching `Ludii-1.3.14-src.jar`.

## Decision

Phase 2 enables two simultaneous Trial executions only for:

- Game: `Tic-Tac-Toe`
- Configuration: default game, no Option–Item selections
- Players: exactly two
- Assignments: exactly two registered agents named `Random`

Every other game/configuration/agent combination is rejected by the experimental executor before Trial initialization. The ordinary one-slot path is unchanged.

The allowlist is intentionally conservative. Runtime admission requires the reviewed fixture source with canonical LF line endings (SHA-256 `1f830055ae5e7b15205c10a8224202046c2b7c9c7a69023cf7bfc18e2cac30ab`), not merely a matching game name, then verifies the compiled game metadata. Phase 2 demonstrates same-JVM overlap and Trial-state separation; it does not certify all game rules, agents, nested search behavior, or deterministic agent randomness.

## Findings in the unmodified Ludii sources

### Context RNG ownership

`other/context/Context.java` declares a private static `SplitMix64 sharedRNG`. Its public copy constructor delegates to a private copy constructor that uses this process-wide RNG. The source comment says this shared RNG is intended for Context copies made by search algorithms where reproducibility is not needed.

The separate `Context(Game, Trial)` constructor creates a new `SplitMix64` for a new root Context. Volvelle constructs a fresh `Context` and `Trial` for every request, then restores that root Context RNG from `RequestToExecuteLudiiTrial.seedOfGame` before `Game.start()`.

The copy-constructor RNG is not Trial-owned. Any agent or game path that creates Context copies and consumes their random source can couple concurrent Trials through the static RNG. The `Model` calls `copyContext()` on the Volvelle agent adapter before invoking `selectAction()`, so this behavior also affects ordinary registered agents even when their implementation is not itself a search algorithm. The experimental adapter therefore calls `setWantsCheatRNG(true)` on its own wrapper AI. Ludii then uses `Context.copyWithSeed()`, which creates a private RNG and copies the current root Context RNG state into it. This is enabled only for the source/agent allowlisted experimental execution path; the ordinary one-slot path retains Ludii's default copy behavior.

### Search agents and nested parallelism

`search/mcts/MCTS.java` owns mutable per-agent search state and an `ExecutorService` thread pool. Its `numThreads` defaults to one, but the class supports a configurable thread count and creates a pool for search execution. MCTS search paths use copied Contexts; other search agents also create Context copies.

Accordingly, UCT variants and all other search/registered agents are excluded from Phase 2 experimental slots. No assumption is made that a coroutine dispatcher limit also limits agent-owned threads.

### RandomAI

`utils/RandomAI.java` stores its player and last returned move on the AI instance, and chooses moves using `ThreadLocalRandom.current().nextInt(...)`. Volvelle's factory creates a fresh AI delegate for each player assignment in each Trial.

This avoids sharing a mutable RandomAI instance between Trials. In the experimental same-JVM path, the Volvelle wrapper also requests Ludii's seeded Context-copy mode, preventing AI-facing Context copies from using Ludii's process-wide shared RNG. `RandomAI` still chooses moves using `ThreadLocalRandom`, however, and that randomness is not seeded from Volvelle's Trial identity. Therefore RandomAI's choices are not reproducible from Volvelle's per-Trial game seed. The RPC contract does not expose per-agent seed fields. The prototype verifies independent root and AI-facing Context RNG objects; it does not claim end-to-end deterministic AI behavior.

### AI registry

`utils/AIRegistry.java` holds a static registry map, populates built-in registrations during class initialization, and exposes public registration methods. Volvelle uses registry lookup to construct fresh agent objects and does not register agents while Trials execute. Concurrent registration/mutation of the registry during execution is outside the supported Phase 2 contract.

### Game ownership and startup

`game/Game.java` stores a start-context snapshot on the Game instance during `start()`. Volvelle therefore continues to compile/load a distinct Game for every Trial and never shares a mutable Game object between active Trials.

`LoaderOfLudiiGame` serializes entry to the static `GameLoader.loadGameFromFile` loading/configuration path within the JVM. This keeps concurrent compilation out of the prototype while allowing already-created Trial objects to execute concurrently.

### Synchronous calls and cancellation

Ludii execution and AI selection are synchronous calls. Coroutine cancellation is cooperative and is only observed at Volvelle adapter checkpoints; it does not preempt a blocked or long-running AI call. Existing worker shutdown semantics remain in force: an unresponsive synchronous operation requires process-level retirement by the supervisor.

## Phase 2 enforcement

- `VOLVELLE_EXPERIMENTAL_TRIAL_SLOTS` defaults to `1`.
- Only values `1` and `2` are accepted during Phase 2.
- Setting it to `2` enables a two-thread execution dispatcher and two local admission permits.
- The experimental executor first verifies the exact reviewed Tic-Tac-Toe source SHA-256, no Option–Item selections, and exactly two Random assignments; it then verifies the compiled game name, player count, and deterministic-game flag.
- Only the experimental agent wrappers enable `setWantsCheatRNG(true)`, causing Ludii's `AI.copyContext()` calls to use `Context.copyWithSeed()` and a private RNG derived from that Trial's root Context. The normal one-slot path keeps Ludii's standard copy behavior.
- The public two-slot service constructor also refuses an executor unless its experimental workload allowlist is enabled, preventing a caller from accidentally composing an unrestricted two-slot worker.
- Unsupported workloads return a failed Trial outcome before Ludii compilation (for source/assignment mismatches) or before Trial initialization (for compiled-game mismatches).
- Kotlin continues to reject duplicate in-flight Trial IDs and requests beyond the configured local capacity.
- Rust scheduling, process leases, persistence, memory admission, and the one-Trial-per-process dispatch policy are unchanged. Therefore the setting alone does not increase end-to-end application concurrency before Phase 3.
- Production launches must omit the setting or set it to `1`.

## Remaining certification work

The following are deliberately not claimed by Phase 2:

- Deterministic RandomAI output is not currently supported because Ludii exposes no supported per-agent seed control for this path.
- Thread safety of UCT/MCTS or other search agents.
- Safety of arbitrary game descriptions, stochastic start rules, custom ludemes, or third-party agents.
- Memory/CPU qualification of two Trials within one JVM.
- Throughput improvement or an optimal slot count.
- Full application-level concurrent slot leasing from Rust.

These are candidates for the final Phase 6 certification system after Phases 2–5 are implemented and the architecture is frozen. Do not broaden the allowlist without adding source/API evidence and focused tests for the newly admitted workload.
