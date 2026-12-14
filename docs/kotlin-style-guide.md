# Kotlin style guide

Kotlin is the implementation language of the Ludii integration, not merely a syntax for writing Java. New code and touched code must use modern, idiomatic Kotlin while preserving the behavior and API contracts of the unmodified Ludii dependency.

This guide supplements the repository naming rules in [Development](development.md#working-in-the-codebase). When Kotlin must interoperate with Java APIs, use Kotlin at the Volvelle boundary and keep Java-specific mechanics localized to that adapter.

## Core rule

**Write Kotlin that reads like Kotlin. Do not translate Java patterns line by line.**

Prefer Kotlin language features and the standard library when they express the behavior more directly. Do not force a functional style onto inherently stateful work: process supervision, protocol polling, simulation playback, and resource cleanup may legitimately require mutable state and loops. Idiomatic Kotlin means choosing the clearest Kotlin construct for the job, not minimizing every `var` or `while`.

## Preferred patterns

### Immutability by default

- Use `val` by default. Use `var` only when the value genuinely changes as part of an algorithm, state machine, lifecycle, or measurement.
- Expose read-only `List`, `Set`, and `Map` types unless callers need mutation.
- Build collections with `listOf`, `setOf`, `mapOf`, `buildList`, `buildSet`, or `buildMap`. Keep mutable builders local and do not expose them.
- Prefer immutable DTOs and `data class` values over mutable JavaBean-style transport objects.

### Kotlin control flow and expressions

- Prefer `when` for branching over chains of type tests or nested `if` statements.
- Use smart casts and sealed hierarchies to make exhaustive handling explicit.
- Prefer expression bodies for small functions where they improve readability; keep block bodies for multi-step operations and lifecycle management.
- Prefer `repeat`, `forEach`, `map`, `mapNotNull`, `filter`, `associate`, `groupBy`, `sumOf`, `firstNotNullOfOrNull`, and other standard-library operations when they make collection intent clearer. For primitive integer ranges such as `1..count`, use a Kotlin `for` loop instead of `(1..count).forEach { ... }`; Detekt's `ForEachOnRange` rule flags the lambda-based form for its avoidable overhead.
- Use sequences only for meaningful lazy pipelines over large or composed collections; do not add them to short collections without a reason.
- Use `while` for genuine state-driven loops such as protocol framing, polling, playback until a terminal state, or waiting for process/thread completion. Do not replace those loops with recursive calls or awkward collection constructs.
- Use scope functions (`let`, `run`, `with`, `apply`, `also`) sparingly. Choose them for a clear receiver/result relationship, not simply to avoid a local variable.
- Design functions and constructors with trailing-lambda ergonomics deliberately. If an API accepts a customizable function-type callback, keep that callback last when trailing-lambda syntax is intended. When an API also accepts SAM observers or multiple callbacks, use named arguments for non-trailing callbacks so adding an observer cannot silently rebind an existing trailing lambda. Add a focused test for the intended callback binding when changing parameter order.

### Serialization and reporting functions

- Keep serialized schemas explicit and stable. Put CSV headers or equivalent field definitions in one named constant rather than interleaving schema text with row-building logic.
- Keep a report writer responsible for iteration and output, a row mapper responsible for one record, and focused helpers responsible for repeated field groups (for example, Trial phase-duration columns).
- Build rows in the same order as the declared schema. Preserve empty-cell behavior for nullable values and default values for absent optional metrics.
- When splitting a high-complexity serializer, preserve the existing column order and verify both header and row widths. Do not reduce complexity by hiding decisions in generic reflection or opaque serialization frameworks.

### Nullability and errors

- Model absence with nullable types and use safe calls, Elvis expressions, `takeIf`, and `let` where clear.
- Do not introduce Java `Optional` into Kotlin APIs. Convert Java nullable results at the interop boundary.
- Avoid `!!`; provide a meaningful fallback, validation, or explicit failure.
- Use `require` for invalid caller input and `check` for violated state/invariants.
- Catch the narrow exception types that can be handled meaningfully. Avoid broad `Exception`/`Throwable` catches. Use `try/finally` for cleanup that must happen regardless of the failure type.
- A broad `Exception` catch is acceptable only at a documented foreign-library normalization boundary when that library exposes no stable typed exception hierarchy and Volvelle must translate all ordinary library failures into one adapter error. The existing `executeLudiiOperation` boundary for Ludii is such a case; it deliberately does not catch JVM `Error`. This exception is not permission to use broad catches in application orchestration or cleanup.
- Prefer sealed result types or domain-specific exceptions when callers must distinguish expected outcomes.

### Resource and concurrency management

- Use Kotlin's `use` for `Closeable`/`AutoCloseable` resources so cleanup is exception-safe. Adapt Ludii `AI.closeAI()` to `AutoCloseable` when an agent is instantiated only for metadata inspection, and cache only the resulting immutable DTO—not the temporary AI.
- Keep process, thread, dispatcher, and RPC lifecycles explicit. Kotlin syntax does not remove the need to supervise JVM resources.
- Do not replace a clear state machine with nested scope functions or implicit asynchronous behavior.
- Use structured concurrency for asynchronous service orchestration, not as a stylistic wrapper around every synchronous function.
- Keep Java interop at the boundary for Ludii, LSP4J, Gson, JVM management APIs, and other Java libraries. Wrap awkward Java APIs in small Kotlin helpers when that materially improves the calling code.

### Coroutine conventions for the execution service

The `:runtime` composition uses Kotlin coroutines for runtime admission, Trial request tracking, lifecycle, shutdown, and asynchronous coordination. Production starts with one Trial slot. A runtime-owned FIFO gate coordinates shared Trial leases with exclusive inspection, compilation, and agent-registry operations; after an exclusive waiter is queued, new Trials cannot bypass it. Ordinary domain logic and synchronous Ludii calls remain ordinary functions unless they genuinely need suspension.

- Give each long-lived runtime service one owned `CoroutineScope` with a `SupervisorJob` and a descriptive `CoroutineName`. Never use `GlobalScope`.
- Use a dedicated, fixed-size CPU dispatcher owned by the Trial service for synchronous Ludii execution. Production starts with one thread; the runtime admission gate is the authoritative bound for all Trial execution slots. The underlying executor is a JVM resource at the interop boundary; do not create a thread per Trial. Close the dispatcher only after the runtime has stopped admission and drained active Trials.
- Compare the dedicated dispatcher against `Dispatchers.Default.limitedParallelism(N)` in benchmark runs. `limitedParallelism` limits simultaneous execution through a dispatcher view; it is not a dedicated thread pool, does not pin work to a thread, and does not bound the number of waiting coroutines.
- Bound Trial admission before executing Ludii work. The Kotlin FIFO runtime gate enforces its local Trial-slot capacity and exclusive-operation fairness; Rust continues to own the global Simulation scheduler and will own the single runtime supervisor after Phase 2.
- Use `SupervisorJob` because individual Trial failures must not cancel unrelated Trial requests. Convert expected Trial outcomes into response values and preserve unexpected failures on only the corresponding future.
- Keep `CompletableFuture` at the LSP4J contract boundary. Bridge to/from coroutines there; do not spread Java futures through coroutine-owned service internals.
- Runtime RPC cancellation has two lifecycle cases: a request cancelled while queued must never start its Ludii operation; once a synchronous Ludii operation has started, keep its exclusive lease until the underlying future actually completes. Shutdown closes admission and joins those owned jobs before cancelling the service scope.
- Do not use `Dispatchers.IO` for CPU-bound game search. A synchronous Ludii call occupies a platform thread until it returns or reaches an adapter-controlled cancellation checkpoint; a coroutine does not preempt it.
- Preserve `CancellationException` as cancellation. Rethrow it before generic exception-to-response mapping. Add explicit cooperative checkpoints only at safe adapter boundaries; do not assume an AI's synchronous search can be interrupted safely.
- Keep all Trial identity, seed, Context, Game, Trial, agent, and search state in explicit request/Trial-owned values. Never use thread-local state or dispatcher thread identity as Trial identity or random seed state.
- Shut down in order: stop admission, drain or retire active requests according to the Rust lifecycle contract, cancel the service job if needed, then close the owned dispatcher. A forced JVM process termination is the final containment mechanism for an unresponsive synchronous Ludii call.

The runtime is configured for `kotlinx.coroutines` 1.11.0 with the Kotlin 2.5.0 and JDK 25 toolchain; its focused build/runtime validation remains gated on running the tests with that toolchain. Later performance and packaged-acceptance evidence remains gated by the consolidation plan. Keep coroutine usage out of `transport`, which remains coroutine-free and continues to expose `CompletableFuture`. The `service` module owns the coroutine admission and execution implementation, while `runtime` declares the core dependency directly because its application composition root uses `runBlocking` to bridge the suspend shutdown lifecycle at process exit. The ordered phases and validation gates are specified in [the single-JVM consolidation plan](single-jvm-architecture-consolidation-plan.md).

### Java patterns to avoid in Volvelle-owned Kotlin

Unless a Java API contract requires the pattern, do not introduce:

- `java.util.Optional` for nullable values;
- Java Streams (`stream()`, `filter()`, `collect()`) instead of Kotlin collection operations;
- `Collections.unmodifiableList`/`Collections.emptyList` in place of Kotlin read-only collection types and standard constructors;
- JavaBean getters/setters for Volvelle-owned types instead of Kotlin properties;
- mutable DTOs with empty constructors and later field assignment;
- `new` expressions (Kotlin constructors do not use `new`);
- static utility classes when a top-level function, extension, object, or naturally owned member is more appropriate;
- explicit index-management loops for simple array/list traversal;
- broad exception catches used only to make cleanup appear safe.

Overridden Java methods are an expected exception: keep the exact method signature required by the external API, and adapt to Kotlin naming/style at the Volvelle-owned call sites.

## Examples

### Build a map from command-line arguments

Avoid manually indexing an array and mutating an externally visible map:

```kotlin
val options = mutableMapOf<String, String>()
var index = 0
while (index < values.size) {
    val key = values[index++]
    if (key in booleanOptions) {
        options[key] = "true"
    } else {
        require(index < values.size)
        options[key] = values[index++]
    }
}
return options
```

Prefer a local immutable builder and an iterator:

```kotlin
private fun parseOptions(values: Array<String>): Map<String, String> =
    buildMap {
        val arguments = values.iterator()
        while (arguments.hasNext()) {
            val key = arguments.next()
            require(key.startsWith("--")) { "Unexpected argument '$key'." }
            if (key in booleanOptions) {
                put(key, "true")
            } else {
                require(arguments.hasNext()) { "Missing value for $key." }
                put(key, arguments.next())
            }
        }
    }
```

The `while` remains appropriate because the parser consumes a variable number of tokens in pairs; `buildMap` keeps mutation local.

### Traverse a Java enumeration at an interop boundary

Avoid manually managing the Java Enumeration cursor:

```kotlin
val entries = jar.entries()
while (entries.hasMoreElements()) {
    val name = entries.nextElement().name
    if (name.endsWith(".class")) {
        names += name
    }
}
```

Prefer converting the Java enumeration to a Kotlin sequence and using collection operators:

```kotlin
jar
    .entries()
    .asSequence()
    .map { entry -> entry.name }
    .filter { name -> name.endsWith(".class") }
    .forEach(names::add)
```

### Ensure cleanup without catching every exception

Avoid catching `Exception` only to release resources and rethrow:

```kotlin
try {
    startWorkers()
} catch (failure: Exception) {
    stopWorkers()
    throw failure
}
```

Prefer `finally`, which also runs for failures that should not be swallowed or classified by the cleanup code:

```kotlin
var completed = false
try {
    startWorkers()
    completed = true
} finally {
    if (!completed) stopWorkers()
}
```

For `Closeable` and `AutoCloseable` resources, prefer `use` instead.

## Modernization policy for existing code

When modifying a Kotlin file, modernize the touched code rather than copying nearby Java-style patterns. For broader cleanup, work by module and preserve behavior with focused tests:

1. Replace Java collection/stream/Optional idioms with Kotlin collection operations and nullable types.
2. Replace mutable JavaBean DTOs with immutable Kotlin properties and data classes where the wire contract permits.
3. Replace manual index loops with `forEach`, `forEachIndexed`, `repeat`, or collection transformations where appropriate. Keep simple primitive-range iteration as `for (index in 0 until size)` or `for (number in 1..count)`; do not use `forEach` on an integer range.
4. Replace broad exception catches with specific handling or `finally`-based cleanup.
5. Make state ownership explicit and prefer immutable values; retain `var` only for real state changes.
6. Keep interoperability code minimal and well named, especially where Ludii requires Java overrides or mutable Java objects.

Do not perform a mechanical, repository-wide rewrite just to reduce counts of `var`, loops, or Java imports. Each change must improve clarity and retain semantics. Do not modify Ludii source, bytecode, or its distributed JAR: Kotlin style improvements apply only to Volvelle-owned adapter, transport, service, runtime, and diagnostics code.

## Audit snapshot

After Phase 1 consolidation, the repository contains 53 production Kotlin files and 24 Kotlin test files. The production audit found:

- no Java `Optional` usage;
- no Java Stream pipelines;
- no Java `Collections` utility usage;
- no non-null assertion (`!!`) or `lateinit`;
- no Java `new` constructor syntax (Kotlin constructor calls use normal function-call syntax);
- no explicit JavaBean getter/setter declarations in Volvelle-owned code; the `setWantsInterrupt` occurrence overrides a Ludii Java API method;
- the one broad `Exception` catch is confined to the documented Ludii exception-normalization boundary, not worker orchestration;
- collection traversals use Kotlin collection operations where they clarify intent, while simple primitive-range iteration retains `for` loops to avoid the overhead flagged by Detekt `ForEachOnRange`;
- remaining `while` loops are used for protocol framing, execution/playback state, polling, and process/thread coordination.

The codebase is therefore already substantially Kotlin-oriented. The benchmark coordinator had the most concentrated Java-like imperative code and has been refactored into smaller Kotlin functions using `buildMap`, `buildList`, `repeat`, collection operators, and `try/finally` cleanup. Continue the modernization incrementally as modules are touched; do not trade correctness or clarity for stylistic churn.
