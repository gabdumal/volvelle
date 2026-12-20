# Kotlin worker conventions

The Kotlin code is a thin adapter around Ludii, not a second application backend. Keep the production Gradle project to one application module. Keep cohesive behavior in a small number of files and place test fixtures in `src/test/resources`.

## Ownership

- Rust owns persistence, Simulation scheduling, concurrency admission, cancellation policy, and worker-process supervision.
- Kotlin owns Ludii-specific inspection, compilation, agent discovery/configuration, and execution of one Trial request.
- Every Trial request owns a fresh configured Ludii `Game`, `Trial`, root `Context`, and AI instance for each assigned agent slot. Never pool or cache mutable game or agent instances across Trials.
- Assigning the same registered strategy to multiple slots creates separate AI instances. Custom agents and procedural personas must keep mutable session state on their own instances, not in process-wide mutable state.
- Ludii owns dynamic player-to-agent mapping, including swaps; use the current `Context.state().playerToAgent(player)` mapping rather than implementing role swapping in Volvelle.
- The worker never opens a Volvelle database and does not decide how many Trials may be admitted.
- Keep the JSON-RPC contract typed and small. Group request/response DTOs by feature rather than creating one file per trivial type. Keep wire adapters together in `JsonProtocolAdapters.kt`.
- LSP4J's `Launcher.createIoLauncher` exposes a `Consumer<GsonBuilder>` customization point. Replacing Gson with kotlinx.serialization directly would require replacing the LSP4J message transport and taking ownership of Content-Length framing, request correlation, and concurrent response handling. Keep one Gson configuration at this boundary; do not add a second serializer until a transport replacement is justified by a concrete requirement.
- The desktop and worker are developed and shipped together; the worker exposes only the Ludii operations the desktop uses, without a separate Volvelle contract-version handshake. See `ludii-service/docs/worker-protocol.md` for the JSON-RPC methods and DTO boundary.

## Asynchrony and cancellation

The worker exposes `CompletableFuture` at the JSON-RPC boundary. Use ordinary JDK executors and futures for request execution; do not add a coroutine runtime to this adapter. Trial execution runs on worker threads, and cancellation interrupts its task. Check interruption at safe boundaries during game loading, agent setup, and playback. Keep cleanup in `finally` blocks so agents and temporary files are released when a Trial succeeds, fails, or is cancelled.

The Rust process supervisor remains responsible for process shutdown. The Kotlin entry point should stop accepting work, allow a brief graceful completion window, interrupt remaining tasks, and close its request executor. One supervised JVM serves multiple independent Trial requests; a JVM per Trial is not an acceptable isolation strategy. Random-stream isolation between Trials is not required, but mutable gameplay and agent state isolation is mandatory. See [Architecture](architecture.md#randomness).

## Kotlin patterns

Prefer Kotlin nullable types, read-only collection interfaces, properties, collection operations, and local immutable builders over Java-style wrappers and mutable DTOs. Use Java APIs directly where they form an external interop contract, such as overriding Ludii's Java methods or implementing the JDK concurrency interfaces.

Avoid one-file-per-trivial-type designs, forwarding wrappers, duplicate DTO layers, static utility classes without a clear owner, broad catch-and-ignore blocks, and custom frameworks that duplicate the JDK or selected application libraries.

## Verification

Run the checks from `docs/testing-and-performance.md` using JDK 25 and the pinned local Ludii 1.3.14 JAR. Do not weaken Detekt or ktlint rules to make a change pass.
