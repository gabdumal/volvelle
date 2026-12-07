# Simulation Execution, Lifecycle, Notifications, and Settings Migration Plan

**Status:** Planned; implementation has not started.

**Purpose:** Coordinate the next cross-layer evolution of simulation execution as one incremental migration. Kotlin–Ludii integration, lifecycle semantics, state notifications, and execution settings are coupled: execution behavior determines lifecycle events; lifecycle and persistence transitions determine when notifications are safe; frontend cache consistency depends on those notifications and on the supported multi-process model; execution settings change worker-pool behavior and therefore affect queue/worker state and observability.

This plan is a forward-looking implementation plan, not a statement that the proposed behavior already exists. The current behavior remains the baseline until the relevant milestone is completed and verified.

## 1. Current baseline and established constraints

The current application has one global FIFO simulation queue and one active simulation execution lease at a time. Trials belonging to that simulation can run concurrently in separate reusable JVM worker processes. Rust owns scheduling, persistence, lifecycle, and process supervision; Kotlin adapts Ludii and executes individual trials.

The current implementation and constraints that the migration must preserve are:

- The Kotlin sidecar performs source inspection, compilation, agent discovery, and selected-agent inspection. Separate Kotlin worker processes execute trials.
- Each worker executes at most one trial at a time. Mutable Ludii `Game`, `Context`, `Model`, and agent instances are not shared between trials or worker processes.
- The worker pool is application-wide, lazy, reusable, and bounded. Its current default capacity is two, with an environment-variable override from one to eight. Capacity is not a per-Simulation setting.
- Simulation execution snapshots are immutable after creation. Settings introduced by this plan must not silently mutate an existing Simulation's captured trial count, turn cap, assignments, agent settings, seed, or runtime metadata.
- The current simulation states include `stopped` and `cancelled`; Stop drains in-flight work, while Cancel/Force stop terminates workers. The distinction is implemented, but its final product/domain semantics have not yet been ratified.
- The frontend currently uses TanStack Query polling. Global queue and queue-status queries poll every second, including while idle, to observe changes made by another window or process. Active Simulation detail/summary/trial queries poll while the Simulation is active.
- Rust has internal coordinator notifications, but the frontend does not yet subscribe to Tauri events for persisted simulation changes.
- Tauri events do not provide cross-process notification by themselves. SQLite `PRAGMA data_version` has been discussed as a possible cross-process invalidation signal, not selected or implemented.
- Kotlin agent capability inspection still uses reflection during action selection for default limits, and `startNewStep(...)` is invoked directly with positional arguments.
- Some execution timings exist, but the complete trial pipeline is not instrumented consistently enough to establish a stage-by-stage performance baseline.
- Worker capacity is currently configured through `VOLVELLE_SIMULATION_WORKER_COUNT`; there is no user-facing execution-settings workflow.

Established decisions that remain in force:

1. **Prototype source is immutable forever.** A Prototype's exact Ludii description and inspection metadata never change. There is no source replacement, revision, or reinspection workflow. A changed description requires a new Prototype. Origin Definitions therefore remain stable for the lifetime of their Prototype; obsolete-attribution reconciliation for changing definitions is not a product requirement.
2. **No deterministic replay guarantee.** Keep the game-context seed and informational randomness assessments, but do not promise that identical inputs reproduce identical results. Do not add agent-specific seed adapters before a concrete custom-agent contract requires them.
3. **No separate shared Rust–Kotlin JSON fixture system for now.** The services are co-developed and packaged together; retain their existing language-local contract tests.
4. **No automated architecture-boundary verification script.** Keep boundaries documented and rely on review.
5. **Simulation execution snapshots remain immutable.** New application-level execution settings must be distinguished from per-Simulation configuration captured at creation.

## 2. Migration principles

- Deliver this as one coordinated migration with explicit dependency gates, not as four unrelated features.
- Preserve Rust as the authority for queue state, lifecycle transitions, persisted state, and worker supervision.
- Treat events as invalidation signals, not as a second source of truth. The database remains authoritative.
- Emit notifications only after the database transaction that establishes the corresponding state has committed.
- Make same-process notification and cross-process observation separate concerns.
- Retain a bounded polling fallback wherever event delivery cannot guarantee observation, especially across application processes or after missed events.
- Do not optimize based on assumptions. Measure the complete trial pipeline and representative workloads.
- Do not introduce a generalized execution framework or a generalized event bus. Add only the boundaries needed by the concrete use cases.
- Do not change the meaning of persisted terminal states until the lifecycle decision milestone has been explicitly accepted.
- Keep application-wide worker capacity separate from an individual Simulation's immutable execution snapshot.

## 3. Incremental milestones

### Milestone 0 — Confirm requirements, lifecycle semantics, and measurement baseline

**Purpose:** Resolve the decisions that affect the shape of all later work before changing cross-layer contracts.

**Planned work:**

- [ ] Confirm the supported process/window model: whether multiple Volvelle processes using the same database must observe one another's queue and Simulation changes, or whether multiple windows in one process are the only supported case.
- [ ] Confirm the intended meaning and user-facing labels for graceful Stop and Force stop. Decide whether `stopped` and `cancelled` remain distinct terminal states, or whether one terminal state plus a termination-reason field is preferable.
- [ ] Specify the observable lifecycle outcomes for queued, running, paused, stopping, cancelling, completed, stopped, cancelled, and failed Simulations, including pending and in-flight trial outcomes.
- [ ] Confirm the scope of execution settings. At minimum, decide whether worker capacity becomes a persisted application preference, remains an environment/deployment setting, or supports both. Decide whether changes apply immediately, after the current active Simulation, or after application restart.
- [ ] Define the user-facing settings surface and identify which settings are safe to expose. Do not add per-Simulation worker capacity.
- [ ] Define a representative performance workload and capture a baseline for worker counts 1, 2, 4, and 8 where the host supports them.
- [ ] Record baseline IPC volume, database reads, queue refresh frequency, worker utilization, stage timings, throughput, and peak memory for representative runs.
- [ ] Record current lifecycle and recovery behavior with tests or a concise state-transition matrix before changing it.

**Exit criteria:**

- [ ] Multi-process requirements are explicit.
- [ ] Stop/Force stop semantics and terminal-state policy are approved.
- [ ] Execution-settings scope, persistence, and application timing are approved.
- [ ] A repeatable performance and polling/IPC baseline exists.
- [ ] Later milestones have no unresolved product decision that would force a redesign of their contracts.

### Milestone 1 — Simplify the Kotlin–Ludii execution boundary and instrument the trial pipeline

**Purpose:** Make the execution adapter easier to reason about and establish trustworthy performance measurements before optimizing.

**Planned work:**

- [ ] Resolve agent capabilities and default execution limits once during agent/adapter initialization rather than reflecting during every action selection.
- [ ] Cache resolved capability values for the lifetime of the relevant adapter or agent instance.
- [ ] Preserve actionable diagnostics when a capability cannot be inspected; do not silently turn reflection failures into absent values.
- [ ] Introduce a small, explicit compatibility boundary around Ludii's `startNewStep(...)` invocation. Name and document the meaning of each argument and each Volvelle-selected default.
- [ ] Keep the compatibility boundary focused on the current Ludii API; do not create a generalized model-execution framework.
- [ ] Instrument the complete trial pipeline with consistent stage names and timing boundaries:
  1. Source materialization.
  2. Game loading and compilation.
  3. Trial/context initialization.
  4. Agent initialization.
  5. Game execution.
  6. Result extraction.
  7. Serialization and return to Rust.
- [ ] Distinguish worker startup/replacement overhead from per-trial work.
- [ ] Verify that instrumentation does not materially change execution behavior or flood logs.
- [ ] Use the Milestone 0 workloads to identify actual bottlenecks. Do not add Game-instance caching without establishing Ludii thread-safety and reuse guarantees.

**Exit criteria:**

- [ ] Reflection is not repeated during gameplay for the inspected default limits.
- [ ] Capability-inspection failures remain diagnosable.
- [ ] The `startNewStep(...)` call is behind a small documented compatibility boundary.
- [ ] Stage timings cover the full trial lifecycle and can be correlated with a Simulation/trial/worker.
- [ ] Baseline measurements can identify whether latency is dominated by startup, loading, initialization, gameplay, extraction, or transport.

### Milestone 2 — Finalize and implement Simulation lifecycle semantics

**Purpose:** Align domain states, persistence, worker behavior, recovery, and user-facing actions before publishing lifecycle notifications.

**Dependency:** Milestone 0 must approve the lifecycle policy.

**Planned work:**

- [ ] Turn the approved Stop/Force stop semantics into one authoritative transition table covering Simulation and Trial states.
- [ ] Define precisely when dispatch stops, when the execution lease is released, which in-flight results are preserved, which trials become failed/cancelled/skipped, and how worker processes are retired.
- [ ] Align Rust domain rules, coordinator behavior, SQLite constraints/triggers, recovery logic, Tauri command responses, and frontend terminology with the approved policy.
- [ ] Preserve completed trial results and make late worker responses deterministic with respect to the transaction that wins the lifecycle race.
- [ ] Define shutdown and crash recovery for each transitional lifecycle state.
- [ ] Update focused tests for state transitions, concurrent completion/cancellation races, recovery, and worker release. Avoid tests that merely assert implementation details.
- [ ] Update architecture and development documentation only after the approved semantics are implemented.

**Exit criteria:**

- [ ] One approved lifecycle transition table describes every terminal and transitional outcome.
- [ ] Rust, SQLite, Kotlin worker control, and frontend actions agree with that table.
- [ ] Stop and Force stop have unambiguous user-facing meaning.
- [ ] Recovery and race tests cover the approved semantics.
- [ ] No lifecycle state is changed solely to make event handling simpler.

### Milestone 3 — Publish post-commit Tauri notifications from Rust

**Purpose:** Provide reliable same-process signals for persisted queue and Simulation state changes.

**Dependencies:** Milestone 2 lifecycle semantics; Milestone 0 process/window requirements.

**Planned work:**

- [ ] Define a small set of typed notification categories based on observable persisted state changes, such as queue changed, Simulation lifecycle changed, trial completed, and trial interrupted.
- [ ] Include only identifiers and minimal change metadata needed to invalidate the appropriate frontend query. Do not send full replacement DTOs as an alternate state channel.
- [ ] Emit each notification only after the SQLite transaction that commits the corresponding state has succeeded.
- [ ] Ensure failed/rolled-back transactions emit no success notification.
- [ ] Cover changes from creation, queue dispatch, pause/resume, Stop/Force stop, trial completion/failure, recovery, deletion, and worker-pool changes where they affect displayed state.
- [ ] Avoid notifications for every Ludii move or other high-frequency gameplay detail.
- [ ] Keep notification production close to the Rust operation/coordinator that owns the persisted transition; do not create a generic event bus.
- [ ] Define event names and payloads as explicit frontend/backend contracts and test their serialization and emission timing.

**Exit criteria:**

- [ ] Relevant same-process state changes produce typed notifications.
- [ ] Notifications are emitted only after successful persistence commits.
- [ ] Payloads are minimal invalidation signals, not a second authoritative state representation.
- [ ] No per-move event stream or unbounded event volume is introduced.
- [ ] Notification coverage includes all approved lifecycle paths.

### Milestone 4 — Replace same-process polling with event-driven query invalidation and preserve cross-process consistency

**Purpose:** Reduce unnecessary frontend polling without losing visibility of changes made elsewhere.

**Dependency:** Milestone 3 notifications and the process model confirmed in Milestone 0.

**Planned work:**

- [ ] Add frontend event subscriptions with explicit mount/unmount cleanup.
- [ ] Map each event category to the narrowest affected TanStack Query keys: queue/status, active Simulation details, summary, trials, and other affected resources.
- [ ] Refetch authoritative query data after invalidation; do not treat event payloads as cache replacements.
- [ ] Remove one-second polling for resources whose same-process updates are fully covered by events.
- [ ] Retain polling for any resource/path that is not reliably covered, including missed-event recovery and unsupported cross-process observation.
- [ ] If multi-process observation is required, evaluate a dedicated, consistently pinned SQLite connection using `PRAGMA data_version` as a lightweight cross-process invalidation signal.
- [ ] Do not use `PRAGMA data_version` through arbitrary pooled connections; document and test the connection-lifetime requirement if selected.
- [ ] If a different cross-process mechanism is selected, document its delivery guarantees, resource cost, and failure behavior.
- [ ] Keep a bounded reconciliation/fallback refresh so a missed event cannot leave the UI stale indefinitely.
- [ ] Measure IPC calls, database reads, refresh latency, and idle CPU/database activity against the Milestone 0 baseline.

**Exit criteria:**

- [ ] Same-process UI updates are driven by post-commit events for covered state changes.
- [ ] Cross-process changes remain observable to the extent required by the approved product model.
- [ ] Missed events cannot permanently strand stale UI state.
- [ ] Query invalidation is scoped; unrelated screens/resources are not needlessly refreshed.
- [ ] Measured IPC/database activity improves without unacceptable freshness regressions.

### Milestone 5 — Introduce application-level execution settings

**Purpose:** Replace the environment-variable-only worker-capacity experience with the user-facing configuration approved in Milestone 0.

**Dependencies:** Milestone 0 settings decision; Milestones 1 and 3 provide worker observability and notification contracts where needed.

**Planned work:**

- [ ] Implement only the settings approved in Milestone 0. Worker-pool capacity is the initial candidate; do not add speculative knobs.
- [ ] Keep settings application-wide. Do not add worker capacity to Simulation creation or mutate existing Simulation execution snapshots.
- [ ] Define the settings persistence/default/migration policy and how environment overrides interact with user preferences, if both are retained.
- [ ] Define validation and fallback behavior for unsupported values.
- [ ] Define when a changed worker capacity takes effect. Never terminate a worker that currently owns a trial merely to apply a setting unless the approved lifecycle policy explicitly allows it.
- [ ] Coordinate pool resizing with the scheduler so reducing capacity does not over-dispatch and increasing capacity makes additional slots available safely.
- [ ] Expose current configured capacity and, if approved, current worker utilization separately.
- [ ] Use the notification/query model from Milestones 3–4 to refresh settings and worker-utilization views where appropriate.
- [ ] Document environment configuration for development/deployment even if a user-facing preference is introduced.

**Exit criteria:**

- [ ] The Settings UI exposes only the approved execution controls.
- [ ] Values are validated and persist according to the approved policy.
- [ ] Runtime changes do not interrupt in-flight trials unexpectedly.
- [ ] Worker-pool capacity remains application-level, not per-Simulation.
- [ ] Settings and utilization views remain consistent across the supported windows/processes.

### Milestone 6 — End-to-end verification, performance comparison, and documentation closure

**Purpose:** Verify that the integrated migration improves maintainability and observability without weakening execution correctness.

**Planned work:**

- [ ] Run frontend formatting, lint, type-check, tests, and production build.
- [ ] Run Rust formatting, check, Clippy, and full tests.
- [ ] Run Kotlin formatting, static analysis, and tests.
- [ ] Add or update focused integration tests for event ordering, query invalidation, cross-process observation, lifecycle recovery, and worker-setting changes.
- [ ] Run packaged Tauri scenarios with multiple windows and, if supported, multiple application processes.
- [ ] Compare the Milestone 0 baseline with the completed implementation: full trial-stage timings, throughput, peak memory, worker startup/replacement, IPC calls, database reads, and idle refresh activity.
- [ ] Verify that no worker process remains after application shutdown.
- [ ] Update `docs/architecture.md`, `docs/development.md`, and this plan to describe only verified behavior.
- [ ] Record remaining limitations explicitly; do not claim deterministic replay or universal performance improvement.

**Exit criteria:**

- [ ] All relevant automated checks pass in the supported toolchain environment.
- [ ] Lifecycle, notification, and settings behavior pass focused integration tests.
- [ ] Cross-process behavior matches the approved product requirement.
- [ ] Performance results are measured and recorded against the baseline.
- [ ] Architecture and development documentation match the shipped implementation.

## 4. Dependency and delivery order

The intended dependency chain is:

```text
Milestone 0 — Requirements and baseline
        |
        +--> Milestone 1 — Kotlin–Ludii boundary and instrumentation
        |
        +--> Milestone 2 — Lifecycle semantics
                    |
                    v
             Milestone 3 — Post-commit Rust notifications
                    |
                    v
             Milestone 4 — Frontend invalidation and cross-process consistency
                    |
                    +--> Milestone 5 — Application execution settings
                    |
                    v
             Milestone 6 — Integrated verification and documentation
```

Milestones 1 and 2 may proceed in parallel after Milestone 0, but event contracts must not be finalized before lifecycle semantics are approved. Frontend event-driven invalidation depends on the backend notification contract. Execution settings depend on an explicit configuration policy and must integrate with the worker-pool lifecycle and state-observation model.

## 5. Explicitly out of scope

Unless new requirements are approved, this migration does not include:

- Changing or versioning a Prototype's Ludii description.
- Replacing the established Variant/Origin conceptual model.
- Guaranteed deterministic replay or agent-specific seeding for arbitrary Ludii/custom agents.
- A shared cross-language JSON fixture repository.
- An automated architecture-boundary verification script.
- Per-Simulation worker-count settings or mutable Simulation execution snapshots.
- A generalized event bus, generalized execution framework, or event stream for individual game moves.
- Caching or sharing mutable Ludii `Game`, `Context`, `Model`, or agent instances without demonstrated safety.
- Changing worker-pool defaults based on intuition rather than measurements.

## 6. Progress tracking

All milestones are planned and unchecked at the time this plan was created. Mark an item complete only after its implementation and relevant verification are present in the repository. If a milestone changes an established decision or introduces a new product choice, record the decision and its rationale here and in the architecture guide.
