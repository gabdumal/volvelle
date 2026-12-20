# Architectural review and validation

Architecture is decided from product requirements, lifecycle guarantees, component ownership, and the capabilities of the libraries already in use. Existing tests, fixtures, benchmarks, and historical implementation choices are not architectural specifications.

Do not add test suites, synthetic fixtures, benchmarks, profiling campaigns, or experiments as a way to choose an architecture. Do not preserve an abstraction merely because an existing test depends on it. When an old implementation is removed, remove tests whose only purpose was to protect that implementation.

Use code inspection and explicit reasoning to establish:

- What state must be durable, and what can be derived.
- Which component owns each state transition and resource lifecycle.
- What must happen during startup, normal operation, shutdown, and recovery.
- Which existing library already provides the required behavior.
- Which complexity is required by a product guarantee and which complexity exists only because of a previous implementation.

Do not optimize hypothetical performance problems. A performance mechanism belongs in the application only when there is a concrete user-facing cost and a direct explanation of how that mechanism addresses it. Do not introduce workload catalogues, calibration data, benchmark approval metadata, in-memory aggregates, or adaptive controllers as speculative safeguards.

## Current architecture

- One SQLite database owns Projects, Prototypes, Variants, Simulations, Trials, and Trial results. Foreign keys and short transactions express their relationships; SQLite is not the runtime scheduler.
- Simulation execution stores an immutable configuration snapshot. Workspace edits do not alter an existing Simulation.
- Rust owns durable state and Simulation scheduling. One Tokio semaphore admits Trial work; one supervised Ludii JVM executes it. Pause drains admitted Trials before acknowledging the paused state; shutdown drains the active Simulation before closing the worker and database. One JVM per Trial is rejected because of its memory cost.
- Execution independence is mandatory: every Trial has a fresh configured Game, Trial, root Context, and per-slot AI instances. Mutable gameplay or agent state is not shared across Trials. Ludii's process-wide search RNG may be shared by standard search-context copies; independent random streams are desirable but not required. This RNG sharing is not permission to share game or agent state.
- Kotlin bridges asynchronous RPC to synchronous Ludii execution with the Java executor/future model.
- TanStack Router loaders fetch data required by a route. Components, breadcrumbs, links, and tables read the same TanStack Query cache entries through the corresponding query options.
- Mutations update or invalidate affected query keys. Backend lifecycle events invalidate durable Simulation data; compact progress events update only the active progress query, without frontend progress polling. Full result aggregates and Trial history are fetched only after a Simulation becomes inactive. Queue-status polling runs only while a Simulation is active, for live leased-slot usage; lifecycle and activation events invalidate the active Simulation ID, and idle leased-slot usage is zero.
- SQLite is authoritative. Frontend caches are derived and are reconciled through mutations and backend events.
- Keep saved server state in TanStack Query. React local state should represent an actual unsaved draft or transient UI interaction; do not mirror Query data through synchronization effects.

## Static review

For a change, inspect the complete ownership path and review the resulting diff for inconsistent contracts, unreachable branches, stale documentation, duplicated work, and accidental responsibility transfer. Formatting, linting, and type-checking may be used as mechanical feedback when the required toolchains are available. They do not determine product requirements or justify architectural complexity.
