# Kotlin worker conventions

The Kotlin code is a thin adapter around Ludii, not a second application backend. Keep the production Gradle project to one application module. Keep cohesive behavior in a small number of files and place test fixtures in `src/test/resources`. Follow [Naming conventions](naming-conventions.md) for participant, strategy, AI-instance, and Player terminology.

## Boundaries

Rust owns persistence, Simulation scheduling, concurrency admission, cancellation policy, and worker-process supervision. Kotlin adapts JSON-RPC requests to Ludii inspection and non-blocking model-step execution for one Trial. The worker does not open the Volvelle database or choose how many Trials may run.

Trial object ownership, AI-instance isolation, and randomness policy are defined in [Architecture](architecture.md#simulation-execution). Keep mutable game and AI-instance state inside each Trial; do not introduce process-wide mutable gameplay state.

Keep the JSON-RPC contract typed and small. Group DTOs by feature rather than creating one file per trivial type. Keep wire adapters together in `JsonProtocolAdapters.kt`. The desktop and worker are developed and shipped together without a separate contract-version handshake; see `ludii-service/docs/worker-protocol.md` for the methods and DTO boundary.

## Asynchrony and cancellation

The worker exposes `CompletableFuture` at the JSON-RPC boundary. Use ordinary JDK executors and futures for request execution; do not add a coroutine runtime to this adapter. Trial orchestration runs on worker threads while Ludii owns the threads used inside each model step. Start each step with `block = false`, `forceThreaded = true`, and `forceNotThreaded = false`, leaving model-specific decision execution to Ludii while matching the GUI's threaded policy. Poll the root model's readiness with interruption checkpoints, and check for failures captured by the AI-instance wrappers. If the Trial worker is interrupted or an Agent decision fails before readiness, call the root model's `interruptAIs()` so Ludii can signal and join its active AI threads before the Trial worker exits. For Match games, the root `MatchModel` delegates readiness and interruption to the active subgame model; keep model calls on the root context. Keep cleanup in `finally` blocks so AI instances and temporary files are released after success, failure, or interruption.

The Rust process supervisor remains responsible for process shutdown. The Kotlin entry point should stop accepting work, allow a brief graceful completion window, interrupt remaining tasks, and close its request executor. One supervised JVM serves concurrent Trial requests; see [Architecture](architecture.md#trial-execution-independence).

## Kotlin patterns

Prefer Kotlin nullable types, read-only collection interfaces, properties, collection operations, and local immutable builders over Java-style wrappers and mutable DTOs. Use Java APIs directly where they form an external interop contract, such as overriding Ludii's Java methods or implementing the JDK concurrency interfaces.

Avoid one-file-per-trivial-type designs, forwarding wrappers, duplicate DTO layers, static utility classes without a clear owner, broad catch-and-ignore blocks, and custom frameworks that duplicate the JDK or selected application libraries.

## Verification

Run the checks from `docs/testing-and-performance.md` using JDK 25 and the pinned local Ludii 1.3.14 JAR. Do not weaken Detekt or ktlint rules to make a change pass.
