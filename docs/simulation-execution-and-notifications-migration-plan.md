# Simulation Creation, Lifecycle, Queue, and Notifications — Updated Migration Plan

**Status:** Milestones 1–5 implementation is present; Milestone 6 integrated verification remains incomplete. This document replaces the previous execution/settings migration plan.

**Purpose:** Simplify the create-simulation form and public lifecycle, make pause/resume/cancel match the user's workflow, preserve the existing persistent FIFO scheduler, and replace one-second frontend polling with event-driven invalidation without losing the currently supported cross-process visibility.

This plan is based on the repository at the supplied revision, the supplied form-consolidation patch, the bundled Ludii 1.3.14 source and runtime JARs, and the Tauri 2 API documentation. Rust remains the authority for execution, the SQLite database remains the authority for persisted state, and the frontend displays that state.

## 1. Decisions and scope

### 1.1 Target user-visible lifecycle

Use these Simulation statuses:

| Status | Meaning | User action |
| --- | --- | --- |
| `queued` | Waiting in the persistent FIFO queue | None |
| `running` | Owns the execution lease and is dispatching trials | Pause |
| `pausing` | Pause requested; no new trials are dispatched; already-running trials are draining | Disabled “Pausing…” button |
| `paused` | At a trial boundary, with remaining trials persisted as pending and no execution lease held | Resume or Cancel |
| `completed` | All requested trials reached a terminal result successfully | None |
| `cancelled` | User cancelled a paused Simulation, or an internal parent-deletion/shutdown cleanup permanently removed its remaining work | None |
| `failed` | Execution could not complete safely | None |

`queued` is the waiting state; do not add a second `waiting` status. Keep `pausing`: the pause command persists the request and returns before the active trial calls finish, so the frontend needs a durable state to render a disabled “Pausing…” control after navigation or reload. Remove `stopping`, `stopped`, and `cancelling` from the new public lifecycle. There is no Stop or Force Stop action. Per the requested interaction, regular user controls do not cancel a queued Simulation; queued removal remains part of parent deletion/cleanup unless a separate queued-item removal action is specified later.

The public transitions are:

```text
new ──create──> queued ──scheduler──> running ──all trials done──> completed
                                  │
                                  └──pause request──> pausing ──drained──> paused
                                                                         │
                                                                         ├──resume──> queued (append to FIFO tail)
                                                                         └──cancel──> cancelled

queued / running / pausing ──execution error──> failed
```

A pause request is not a cancellation. Preserve all completed trial results. Do not start another pending trial after the pause directive is observed. When every already-dispatched trial has returned and its result has been persisted, transition to `paused`, release the active lease, and wake the scheduler. The next FIFO entry can then start. If the active Simulation finishes naturally while a pause is draining, `completed` wins; do not turn a completed Simulation into `paused`.

**Concurrency detail:** the current reusable worker pool has a default capacity of two and can run multiple trials for the active Simulation at the same time. Therefore, the safe pause boundary is after **all in-flight trials** finish, not merely one worker's current trial. Do not reduce the pool to one solely to make the UI wording singular.

Resume changes `paused -> queued`; the existing SQL trigger appends it to the tail. It does not reserve its former queue position or bypass work already waiting. Cancel is available only after the Simulation reaches `paused`; it is then a quick, safe terminal transition because no worker owns a trial. Mark remaining pending trials as skipped with the cancellation reason, and retain completed trials.

### 1.2 Queue scope

The supplied code implements one application-wide FIFO queue and one application-wide execution lease, not an independent queue per Project. The updated plan preserves that behavior. Each Simulation runs its own trials through the shared worker pool while it owns the lease. If “when the project is free” is intended to mean one concurrent Simulation **per Project**, that is a separate scheduling and database-lease redesign; it is not inferred here.

The current database already provides most requested queue behavior:

- Creating a Simulation inserts it as `queued` and a trigger adds it to `simulation_queue` in the same SQLite transaction as the Simulation and its pending trial rows.
- The scheduler selects the FIFO head and acquires the single execution lease transactionally.
- Leaving `queued` removes the queue entry.
- Resuming from `paused` changes status to `queued`, and a trigger appends a new queue entry at the tail.
- The scheduler sleeps on Tokio `Notify` when the queue is empty; it does not poll for new work.

Preserve these invariants. Do not add a second in-memory queue or manually enqueue a Simulation in a second transaction.

### 1.3 Persistence and memory

The Simulation configuration snapshot, queue position, lifecycle status, and trial results belong on disk in SQLite. A paused Simulation retains its immutable configuration and completed trial results; trials not yet started remain pending. It does not need a serialized Ludii `Context` or a live Java object graph.

Each `simulation.executeTrial` request constructs a Ludii `Game`, `Context`, `Trial`, `Model`, and agents for one trial. The request returns at the end of that trial, and the temporary materialized `.lud` source is removed in `finally`. There is no persisted Ludii checkpoint/resume API in the current adapter. Pause at a trial boundary is therefore the correct low-overhead design.

On pause, release trial-scoped resources and references, but keep reusable JVM worker processes alive. In Java, closing an agent and dropping references makes resources eligible for reclamation; it does **not** guarantee an immediate reduction in JVM heap or process RSS. Do not call `System.gc()` or kill the worker pool on every pause. Add explicit worker recycling only if memory profiling demonstrates that it is necessary.

### 1.4 Notification and process model

Preserve the current frontend's documented expectation that changes made by another Volvelle process using the same local database can become visible. Tauri events alone are process-local; they update every WebView in the current process but cannot notify a different Volvelle process.

Use two small layers rather than periodic database reads:

1. **Within one Volvelle process:** Rust emits a global Tauri event after each relevant SQLite commit. All windows listen and invalidate TanStack Query keys.
2. **Across Volvelle processes:** watch the SQLite database directory for native filesystem notifications affecting the database, its WAL, or journal files. Coalesce these notifications, re-read the authoritative database, emit the same local Tauri invalidation event, and wake the local scheduler if the queue may have changed. Use a platform-native watcher via the Rust `notify` crate, not a timer that repeatedly queries SQLite.

The watcher is an invalidation hint, not a transaction log. Watch the containing directory because SQLite may create, rename, checkpoint, or remove `-wal` and journal files. Filter events to the database's own files, debounce/coalesce bursts, and query SQLite only after a filesystem event. Keep an initial fetch on query mount and a refresh when a window becomes active or the app reconnects, so a missed notification cannot leave an already-open screen stale indefinitely. There is no recurring polling fallback.

A watcher is suitable for the app's local database. Do not claim reliable cross-process notifications for arbitrary network filesystems. If Volvelle later decides that only one application process is supported, the simpler alternative is Tauri's single-instance plugin and Tauri events alone; that changes the current multi-process behavior and should be a separate product decision.

## 2. Create form: current data and proposed simplification

### 2.1 Baseline before Milestone 1

At the supplied baseline, the create route loaded `list_ludii_agents_for_variant` through `queriesOfSimulation.agents(idOfVariant)`. Its original `LudiiAgentsForGame` response contained more information than the form consumed:

- `countOfPlayers` — used to create the player assignment fields.
- `registeredAgentNames` — used to populate compatible-agent choices.
- Ludii and Java versions, game name, alternating/simultaneous/randomness assessments, seedability details, and notes — not used to render the form's initial fields.

The Rust create command independently re-reads the Variant snapshot and calls Ludii agent discovery/inspection when validating the submitted choices and building the immutable execution snapshot. Do not trust client-supplied runtime metadata in place of this server-side validation.

The shared form at that baseline called `useAgentConfigurationsForAssignments(idOfVariant, registeredAgentNames)` with **every** compatible agent name as soon as the form mounted. This invoked `inspect_ludii_agents_for_variant` for all compatible agents, although a user assigns only a subset to players. The inspected response contains class/friendly names, agent details, default execution limits, and seedability information. The form needs those details only for agents currently selected in its assignments (principally to populate defaults and agent-limit UI).

The form also uses `useVariantRouteContext` to load Project, Prototype, and Variant data for the page, breadcrumbs, and navigation. Those are route context, not Ludii form configuration; retain the fields needed by the surrounding page rather than adding them to the simulation request.

### 2.2 Implemented form data flow

- [x] Keep one initial agent-discovery request for the selected Variant, but expose a deliberately small form projection: `countOfPlayers` and `registeredAgentNames`. The underlying Ludii discovery operation continues to return the richer internal model for Rust validation and snapshot construction.
- [x] Change the agent-configuration hook to derive the distinct, sorted `registeredAgentName` values from the **current form assignments**, not from the full compatible-agent list.
- [x] Inspect only selected agents. Re-run when a selected agent changes; reuse TanStack Query's existing key by Variant plus sorted unique agent names and retain the existing short stale time/cache behavior.
- [x] Do not inspect every compatible agent speculatively. If no selected agent needs custom/default limits, do not call `inspect_ludii_agents_for_variant` until it does.
- [x] Keep server-side agent compatibility validation and runtime-version/randomness capture in `create_simulation`. Do not add those values to client form state or the create request.
- [x] Use the separately supplied shared create/edit-form baseline: it consolidates annotation schema and reuses `FormOfSimulation`. This consolidation was already present in the supplied repository revision; Milestone 1 layers the selected-agent query change on top of it.

The form should be driven by only the data it renders: player count, compatible agent names, and details for the selected agents. Do not introduce a generalized form-data endpoint unless the small projection cannot be represented cleanly through the existing query.

## 3. Create request and server-side work

### 3.1 Request sent from the form

The current submit mapper sends a compact Tauri command payload equivalent to:

```ts
{
  idOfVariant,
  name: trimmedName,
  notes,
  countOfTrialsRequested: number,
  maxTurnsPerPlayer: number | null,
  assignments: [
    {
      numberOfPlayer,
      registeredAgentName,
      maxSecondsPerMove: number | null,
      maxIterationsPerMove: number | null,
      maxSearchDepthPerMove: number | null,
      leniency: number | null,
      parametersJson: null,
    },
  ],
}
```

This is a local Tauri IPC call into the Rust command, not an HTTP request to a remote backend. Do not send Project/Prototype records, the list of every compatible agent, Ludii/Java versions, game randomness assessments, variant source text, or agent-inspection payloads from the frontend. Those are resolved from trusted local state by Rust.

`parametersJson` is currently always `null` because the form exposes no arbitrary agent-parameter editor. Omit it from the wire payload if the generated command contract can express the optional field cleanly; otherwise retain the null representation for contract compatibility. Do not add an editor or parameter schema as part of this lifecycle migration.

### 3.2 What Rust does after the command arrives

The existing create path already follows the correct trust boundary. Preserve this sequence:

1. Validate the name, notes, trial count, turn limit, player assignments, and optional per-agent limits.
2. Load the selected Variant snapshot from SQLite, including the Prototype's source, selected option/item pairs, and the configuration fingerprint.
3. Ask the Ludii sidecar to discover the compatible agents for this exact game/Variant and validate the submitted names against that result.
4. Inspect only the submitted agents and capture the runtime metadata needed by execution, including Ludii/Java versions and game/agent randomness assessments.
5. Build the immutable Simulation configuration snapshot, generate its master seed and fingerprint, and construct the initial `queued` Simulation.
6. In one `BEGIN IMMEDIATE` transaction, insert the Simulation row and one `pending` trial row per requested trial. The existing SQL trigger inserts the Simulation into `simulation_queue` in that same transaction.
7. Commit, signal the local scheduler with Tokio `Notify`, and publish a post-commit queue/Simulation invalidation event. The command returns the created Simulation.
8. The scheduler takes the FIFO head only when the single execution lease is free, updates it to `running`, and dispatches pending trials into the reusable worker pool.

Do not move queue insertion to a second request, do not enqueue before the Simulation transaction commits, and do not run an initial trial inline in the create command. Creation means “persisted and waiting”; scheduling is a separate coordinator responsibility.

## 4. Lifecycle implementation

### 4.1 Pause and queue hand-off

The coordinator already has the core behavior. Make the following sequence explicit and test it as the contract:

1. User clicks Pause while status is `running`.
2. Frontend immediately disables the control and shows “Pausing…”. It invokes the typed `pause_simulation` command.
3. Rust atomically persists `running -> pausing`, then sends `Directive::Pause` through the worker-control watch channel.
4. The dispatch loop stops claiming new pending trials. Every `executeTrial` request already dispatched is allowed to return normally; all concurrent in-flight trials are drained.
5. Rust persists each returned trial result. It then verifies that no trial remains `running` and transitions `pausing -> paused`.
6. The SQLite lifecycle trigger releases the Simulation's execution lease. The coordinator notifies the scheduler.
7. The scheduler activates the first remaining FIFO queue entry and runs it. Its trial requests load their own source/configuration into the reusable JVM workers on demand.
8. The UI shows Resume and Cancel for the paused Simulation. The post-commit `simulation-data-changed` event invalidates its detail, Variant list, queue, summary, and trial projections as appropriate; focus/reconnect reconciliation covers missed notifications.

The `pause_simulation` command can return after the request is durably accepted; the persisted `pausing` state keeps the button disabled until the boundary has actually been reached. Do not rely only on a frontend mutation's `isPending`, because the command can return before the active trials drain and the page can be reloaded.

Repeated Pause requests while `pausing` are idempotent and ensure the Pause directive is present; concurrent requests re-read the persisted state rather than reporting a false conflict. If execution naturally completes while draining, finalize as `completed`. If an in-flight trial fails, persist the trial failure and fail the Simulation according to the existing execution-failure policy rather than falsely reporting a clean pause.

### 4.2 Resume

- [x] Allow Resume only when persisted status is `paused`.
- [x] Persist `paused -> queued`; rely on the existing trigger to append it to the FIFO tail.
- [x] Signal the scheduler after commit.
- [x] Do not load the Simulation into a worker immediately from the Resume command. It waits behind earlier queue entries and loads when it reaches the head and acquires the lease.

### 4.3 Cancel

- [x] Show Cancel only in `paused` state, beside Resume.
- [x] The cancel command accepts only `paused`; do not expose Cancel for `running`, `pausing`, or `queued` in the regular Simulation controls.
- [x] Because paused means no in-flight trials and no execution lease, cancellation is immediate: persist `paused -> cancelled`, mark pending trials skipped with `simulationCancelled`, preserve completed results, and set the terminal timestamp. The post-commit event invalidates the Simulation detail, Variant list, summary, and trial projections.
- [x] Remove Stop and Force Stop from the action surface and remove the separate `stopping`, `stopped`, and `cancelling` public statuses and transitions.

For deleting a Project or Variant, retain a private coordinator teardown path; parent deletion is not the user-facing Cancel action. It may remove queued Simulations without starting them, cancel already-paused ones, and request Pause for a currently running Simulation, wait on the coordinator's notification for the `paused` boundary, then cancel/remove it. Never delete a parent while a worker still owns one of its trial records. Use `Notify`/watch state rather than a loop that sleeps and polls.

### 4.4 Shutdown and recovery

- [x] On orderly application shutdown, request Pause for the active Simulation, stop new dispatch, drain active trials, persist `paused`, then stop the reusable worker processes. Keep already-queued and already-paused Simulations on disk.
- [x] An abrupt process kill cannot complete a Ludii trial. On next startup, mark any still-`running` trial as failed with an interruption reason and mark that Simulation `failed`; do not silently retry a partially executed trial or claim it was paused.
- [x] A Simulation already persisted as `paused` remains resumable after restart. Pending work remains on disk and returns to the queue only when the user explicitly resumes it.
- [x] Keep recovery idempotent and run it before starting the scheduler, as the current setup already does.

The current design intentionally waits for active trial RPCs to return naturally; it does not forcibly terminate a worker or impose a shutdown timeout. Shutdown duration is therefore bounded by the longest already-dispatched trial. Do not silently kill a worker while leaving the Simulation `pausing` forever.

## 5. Public state and database schema

The Rust enum, TypeScript status type, SQLite `CHECK`, lifecycle rules, triggers, UI status actions, and recovery code now share the seven-state lifecycle. Because this repository has no database file or saved user data yet, Milestone 2 updates `001_initial_schema.sql` as the canonical fresh-install schema rather than adding an unnecessary forward migration. This is an explicit pre-release exception; once a schema has shipped with user data, do not rewrite it.

### 5.1 Schema and trigger work

- [x] Update the initial `simulations` table status `CHECK` directly; no legacy table rebuild or status mapping is required for a database that has never shipped.
- [x] Update the active-state index and lifecycle triggers in the canonical baseline; run `PRAGMA foreign_key_check` in persistence tests.
- [x] Preserve the `simulation_queue` AUTOINCREMENT FIFO; queue insertion/removal remains trigger-driven and transactional.
- [x] Keep the singleton execution lease for `running` and `pausing`; `paused` and terminal states release it.
- [x] Keep the guard that prevents entering `paused` or a terminal state while any trial is still `running`.
- [x] Keep creation and resume queue triggers atomic with their Simulation status transactions.
- [x] Keep the terminal transition logic that skips pending trials; user cancellation writes `simulationCancelled`.

### 5.2 Legacy status mapping

Not applicable to this pre-release repository: there is no existing database file or persisted Simulation data to migrate. Historical trial termination strings remain in the trial protocol/schema only where the trial model still needs to deserialize or represent them; they are not Simulation lifecycle states and are not used by the new pause/cancel flow.

### 5.3 Rust and TypeScript contracts

- [x] Update `StatusOfSimulation`, terminal-state helpers, lifecycle events, validation rules, DTOs, generated TypeScript contract shape, and frontend status helpers. The checked-in generated binding was kept in sync manually because the Rust exporter is unavailable in the implementation environment; regenerate and verify it with the documented exporter.
- [x] Remove Stop/Force Stop commands and stop directives; retain one cooperative Pause directive and the immediate paused-only Cancel operation.
- [x] Restrict the domain-level user Cancel transition to `paused`. Keep queued/active cleanup for Project/Variant deletion in a separate internal teardown operation.
- [x] Update `delete_simulation` eligibility to `completed | cancelled | failed`; paused work must be cancelled before deletion.
- [x] Update Project/Variant deletion, startup recovery, shutdown, and worker-control code for the seven-state lifecycle.
- [x] Remove obsolete UI flows, confirmation copy, and status labels for Stop/Force Stop. Pausing renders a disabled button until the boundary is acknowledged.

## 6. Ludii integration: available operations and why pause belongs in Rust

The supplied Ludii JARs are version 1.3.14. The current Kotlin JSON-RPC boundary exposes:

| Method / notification | Current use |
| --- | --- |
| `game.inspect` | Inspect a game description |
| `game.compile` | Compile a game description |
| `ludii.listAgentsForGame` | Discover agents compatible with a game |
| `ludii.inspectAgents` | Inspect requested registered agents |
| `simulation.executeTrial` | Execute one complete trial; returns a `CompletableFuture` response |
| `log` (Host notification) | Worker-to-host logging |

There is no pause/resume/cancel simulation RPC and no Ludii worker notification for trial-boundary pause. The worker protocol has one execution request for an entire trial. Keep the lifecycle in Rust; adding a second pause protocol to Kotlin would add complexity without improving the required semantics.

The current executor loads the game, creates a trial context, initializes agents, and runs the game within one request. Its `Model.startNewStep(...)` call is blocking with explicit non-threaded execution settings. Ludii also exposes interruption-related APIs such as `Model.interruptAIs()` and `AI.setWantsInterrupt(...)`, but those interrupt agent execution; they are not a durable checkpoint or a safe way to serialize a partially executed trial. Do not use them for the normal Pause action. Let the current RPCs return naturally.

Ludii's `AI` exposes `closeAI()` for agent cleanup. The current `AgentForExecution` wrapper delegates `initAI`, action selection, and interrupt intent but does not delegate `closeAI` to the wrapped agent. Add a `try/finally` around each trial's initialized agents and delegate cleanup to each wrapped AI after the trial returns or fails. Ensure partially initialized agents are also closed. Do not retain `Game`, `Context`, `Trial`, `Model`, or agent references after the request returns. Keep the JVM process itself reusable.

The bundled 1.3.14 source is the authoritative API reference for the version Volvelle currently packages. Confirm any future Ludii upgrade against its matching source archive before changing these calls. The Ludii download page identifies 1.3.14 as the release published on 20 February 2025 and offers the matching source archive.

## 7. Tauri notifications and frontend updates without polling

### 7.1 Rust event contract

The repository uses Tauri 2 (`tauri` 2.12.x, `@tauri-apps/api` 2.13.x, and `tauri-specta` 2.0.0-rc.29). Tauri 2 provides `AppHandle::emit` for global events delivered to all WebViews in the same application process. Events accept small serializable JSON payloads; they are asynchronous notifications, not typed request/response calls and not a replacement for query commands. Define the event payload as an explicit shared TypeScript type (Tauri events do not give it the same generated command typing); keep it small, for example:

```ts
{
  idOfSimulation?: string;
  idOfVariant?: string;
  scopes: Array<"queue" | "simulation" | "trials" | "summary">;
}
```

One `simulation-data-changed` event is sufficient unless testing shows a concrete need to split it. Keep the manually maintained TypeScript payload type in `client/src/shared/api/events.ts`; Tauri event payloads are not generated with the Specta command bindings. Emit only after the SQLite transaction commits. Never emit a success event for a rolled-back transaction. Do not send the full Simulation or trial list over the event channel.

- [x] Retain an `AppHandle` in the small event publisher owned by the coordinator.
- [x] Emit after create, scheduler activation, pause request, pause acknowledgement, resume, cancel, completed/failed transition, trial claim/result commit, deletion, and startup recovery.
- [x] Include queue scope whenever queue order or lease availability changes. Include `trials` and `summary` when a trial result is committed. Do not emit for individual Ludii moves or per-turn progress.
- [x] Emit compact invalidations per committed transaction; the app-level TanStack Query listener in Milestone 5 batches same-turn events into scoped invalidations. Query results remain authoritative.
- [x] Keep local scheduler wakeups on Tokio `Notify`; they are already event-driven and should not be replaced by a polling loop.

### 7.2 Cross-process invalidation

- [x] Add a small database watcher around `notify::recommended_watcher` and keep its watcher handle alive for the app lifetime.
- [x] Watch the containing directory non-recursively and directly watch the SQLite database file plus any existing `-wal`, `-shm`, and journal files. Directory events detect sidecar creation/replacement; direct file watches detect writes to an already-existing WAL on backends that do not report child data changes through a directory watch. Re-arm file watches after create/remove/rename/rescan events because some backends end a file watch when its path is replaced.
- [x] Coalesce file events for 75 ms and then query SQLite / emit the same broad local Tauri invalidation. Do not pass filesystem paths or database contents into the frontend.
- [x] Wake the local scheduler and teardown waiters when a foreign process commits. The scheduler always re-reads the persistent FIFO and acquires the singleton lease transactionally before starting anything.
- [x] Ignore irrelevant directory events and log watcher errors. A lost watcher does not trigger a polling loop; query-on-window-focus/reconnect remains the frontend reconciliation path.
- [x] Test two independent SQLite pools against the same local database: an independently committed write changes the pinned observer's `data_version`, and concurrent queue activation acquires only one lease.
- [ ] Run the full two-desktop-process UI acceptance test against one supported local database.

SQLite `PRAGMA data_version` detects commits made by other connections, including connections in other processes, but it only helps when the same connection is sampled at two different times. Using it without polling would not detect a change. Do not add a pinned-connection one-second poll to a feature whose explicit goal is to eliminate polling.

### 7.3 Frontend listeners and query invalidation

- [x] Register one app-level `listen` subscription for `simulation-data-changed`, not one listener per row/card.
- [x] Await the `listen` Promise and always call the returned unlisten function when the owning React effect/provider unmounts; if registration resolves after unmount, immediately release the returned listener.
- [x] Invalidate only the affected TanStack Query prefixes: queue and queue status for queue changes; Simulation detail and its Variant list for lifecycle/annotation changes; summary/trials for result and terminal changes. Trial-scope events also invalidate queue status because trial claims/results change leased-worker occupancy. Missing identifiers fall back to the appropriate broad prefix. Duplicate prefixes in same-turn events are deduplicated.
- [x] Refetch authoritative DTOs through existing Tauri commands after invalidation. Do not mutate caches from partial event payloads. Same-process mutation handlers retain only direct response synchronization/cache removal and rely on the event for shared invalidation, avoiding duplicate refetch paths.
- [x] Remove all `refetchInterval` settings and the one-second polling constants/helpers from queue, queue status, detail/list, summary, and trials queries.
- [x] Retain initial query loads and configure runtime Simulation queries to refetch on focus/reconnect, even with the app's infinite default stale time; these are reconciliation triggers, not periodic polling.
- [x] Ensure paused and terminal Simulations have no recurring refresh; focus/reconnect is the only automatic reconciliation path.

## 8. Ordered implementation milestones

### Milestone 1 — Tighten creation data flow and document the wire contract

- [x] Shared create/edit form consolidation was already present in the supplied revision.
- [x] Add the minimal creation-requirements projection and ensure the create page consumes only player count and compatible-agent names from initial discovery.
- [x] Drive agent inspection from selected form assignments, deduplicated and sorted; retain query caching.
- [x] Keep server-side validation and immutable snapshot construction unchanged in responsibility.
- [x] Add tests that no agent inspection occurs before a player selection and that changes inspect only the selected distinct agent names.
- [x] Assert the create request mapper sends only editable values; the existing Rust creation-operation test confirms the persisted result is `queued` with all trials `pending`.

**Exit:** the form loads only what it renders and only inspects agents it uses; server-side validation remains authoritative.

### Milestone 2 — Migrate public lifecycle and durable queue transitions

- [x] Update the canonical `001_initial_schema.sql` directly for the seven-state lifecycle. No database file or saved application data exists yet, so there is no legacy data to map and no forward migration to preserve. Once a database has shipped with user data, later schema changes must use additive migrations.
- [x] Restrict the SQL status check, active-lease index/triggers, queue triggers, pause/finalization guard, and deletion guard to the new lifecycle while preserving the single global FIFO and singleton execution lease.
- [x] Update the Rust domain state machine, user commands, coordinator, shutdown/recovery, and Project/Variant deletion teardown.
- [x] Ensure Pause stops new dispatch, drains and persists all in-flight trial RPCs, acknowledges `paused`, releases the lease, and allows the next queue item to start.
- [x] Ensure Resume changes `paused -> queued`, appends to the FIFO tail, and does not load worker data before the simulation reaches the queue head.
- [x] Restrict user Cancel to `paused`; keep queued/parent-deletion cleanup in an internal teardown path.
- [x] Remove Stop/Force Stop and the public `stopping`, `stopped`, and `cancelling` states from Rust commands, generated TypeScript contract, and frontend actions/status presentation.
- [x] Add domain, persistence, and coordinator tests for duplicate pause, completion-vs-pause, failure-vs-pause, resume tail order, paused cancellation, rejection of queued/running cancellation, cooperative parent teardown, graceful shutdown, and paused-state recovery.

**Exit:** SQLite, Rust, scheduler and API share the seven-state lifecycle; the user-facing controls implement Pause → Pausing → Resume/Cancel, and no removed Simulation state or Stop action remains in a normal user flow. Toolchain-dependent test execution remains to be verified in a complete development environment.

### Milestone 3 — Release Ludii trial-scoped resources

- [x] Add `closeAI()` delegation to `AgentForExecution` and close all created trial agents after result construction in a `finally` path. Cleanup runs in reverse initialization order, attempts every agent even if another `closeAI()` throws, and preserves the primary trial failure (with cleanup failures attached as suppressed exceptions).
- [x] Register each wrapper for cleanup before calling `initAI()`. If a later agent fails during initialization, close every already-created delegate, including the delegate whose initialization failed partway through.
- [x] Verify the materialized source directory is removed after both successful and failed operations. Keep `Game`, `Context`, `Trial`, `Model`, and agent references local to the RPC; only the result DTO escapes.
- [x] Verify a pause-drained in-flight request is allowed to finish before agent cleanup. Do not call `setWantsInterrupt`, add a pause RPC, or terminate the reusable JVM worker process.
- [x] Add/adjust Kotlin integration tests for successful execution, failed execution, partial initialization, pause-boundary draining, source-directory cleanup, and sequential reuse of the same worker process.

**Exit:** each RPC releases trial-scoped resources after it returns or fails, including partial initialization; worker processes remain reusable; no unsupported checkpoint or interrupt-based pause behavior is introduced. Kotlin test execution remains to be verified in a complete development environment.

### Milestone 4 — Publish committed changes and observe foreign-process changes

- [x] Add the scoped post-commit `simulation-data-changed` event, retain the general `database-changed` event for non-simulation features, and add the database-directory watcher.
- [x] Publish identifiers and invalidation scopes for Simulation lifecycle/annotation changes, queue changes, trial claims/results, and parent deletion. Emit only after successful database operations.
- [x] Verify that rollback paths do not advance SQLite `data_version`, and coalesce native filesystem event bursts before checking the database.
- [x] Detect commits from another SQLite connection through a persistent observer connection, publish a broad `simulation-data-changed` invalidation, and wake the local FIFO scheduler and teardown waiters without a timer.
- [x] Verify independent SQLite pools racing to acquire the execution lease cannot activate more than one simulation.
- [ ] Run the full two-desktop-process UI acceptance check manually.

The publisher emits `simulation-data-changed` with optional `idOfSimulation` / `idOfVariant` and `queue`, `simulation`, `trials`, and `summary` scopes. It emits the payload-free general `database-changed` event as well, for existing non-simulation data flows. Trial claims invalidate Simulation, trial, and summary projections because pending/running counts change; committed trial results also invalidate those scopes. Lifecycle transitions include queue scope whenever queue order or lease availability changes. The event is a small invalidation hint; SQLite-backed query commands remain authoritative. Several same-turn commits may emit multiple compact events; the app-level frontend listener in Milestone 5 batches them into one scoped TanStack Query invalidation. Because the observer's `data_version` changes for commits from any other SQLite connection, the watcher may also emit a broad invalidation after this process's own pooled write; this is intentionally harmless and avoids trying to infer the writer process from filesystem events.

A native `notify::RecommendedWatcher` watches the database directory (non-recursively) and directly watches the database plus existing WAL/SHM/journal files. The directory watch detects sidecar creation/replacement; direct file watches detect writes to already-existing files on backends where directory watches do not report child data changes. File watches are re-armed after create/remove/rename/rescan events because some backends end a watch when a file is replaced. The watcher filters to these paths and compares `PRAGMA data_version` on one dedicated long-lived SQLite connection. A 75 ms quiet window coalesces filesystem bursts; SQLite decides whether a commit occurred. Foreign commits publish a broad local invalidation, wake the scheduler to re-read the persistent queue, and wake local lifecycle teardown waiters to re-read persisted status. Watcher activity alone is not treated as a committed change. The frontend listener and scoped invalidation are implemented in Milestone 5; runtime Simulation queries no longer use recurring refetch intervals.

**Exit:** backend mutation paths publish scoped post-commit events, foreign-process commits are detected without recurring database polling, and the local scheduler wakes to re-read SQLite. Frontend subscription and polling removal are implemented in Milestone 5.

### Milestone 5 — Convert frontend controls and remove polling

- [x] Replace Stop/Force Stop with Pause, disabled Pausing…, and paused-only Resume/Cancel (implemented with Milestone 2's lifecycle contract).
- [x] Make the button reflect persisted status, not only mutation pending state (implemented with Milestone 2's lifecycle contract).
- [x] Add one app-level Tauri listener with cleanup and scoped TanStack Query invalidation.
- [x] Remove the one-second polling constants/helpers and update their tests.
- [x] Add UI tests for queued, running, pausing, paused, and terminal controls, including a persisted `pausing` render with no pending mutation (the navigation/reload case).

**Exit:** all simulation views stay current through scoped events and focus/reconnect reconciliation; there are no recurring queue or active-simulation timers.

### Milestone 6 — Integrated verification and documentation closure

- [ ] Run frontend formatting, lint, type-check, tests, and build.
- [ ] Run Rust formatting, check, Clippy, and full tests.
- [ ] Run Kotlin formatting, static analysis, and tests.
- [ ] Run packaged Tauri scenarios with multiple windows and two app processes sharing the supported local database.
- [ ] Verify FIFO ordering, queue wakeup, no overlapping execution leases, pause boundary, memory cleanup, resume-to-tail, paused-only cancellation, orderly shutdown, crash recovery, and foreign-process invalidation.
- [ ] Measure idle IPC/database activity and confirm that no timer-driven queue/detail/trial refetch occurs while idle or active.
- [x] Audit the frontend simulation query source: no recurring `refetchInterval` or timer-driven simulation polling is configured; focus/reconnect reconciliation remains enabled.
- [x] Document the packaged acceptance procedure and the current verification blockers.
- [ ] Complete documentation closure after the automated and packaged acceptance checks have passed.

**Exit:** all lifecycle and migration tests pass; packaged multi-window/two-process acceptance passes; no timer-driven simulation polling remains; current data, process, and memory behavior are documented honestly.

#### Current verification record — 11 December 2026

A source-level review of the supplied archive found targeted coverage for the lifecycle and notification invariants: Rust coordinator and persistence tests cover FIFO activation/resume-to-tail, idle-scheduler wakeup, exclusive lease acquisition across independent SQLite pools, trial-boundary draining, paused-only cancellation, shutdown, and recovery; database-watcher tests cover event coalescing and SQLite `data_version`; Kotlin integration tests cover agent cleanup and sequential reuse of a worker process; frontend tests cover the app-level listener lifecycle, scoped invalidation, lifecycle controls, and the absence of query polling. These tests are present in the repository, but **the suites were not executed for this verification record**.

The supplied execution environment could not run the required checks: it provides Node.js 22.16.0 (the client requires at least 22.18.0), no installed pnpm, no `cargo`/`rustc`, and JDK 21 (the Kotlin build requires JDK 25). Corepack could not retrieve pnpm because the package registry was unreachable. The source archive also omits the local `Ludii-1.3.14.jar` dependency required by the Kotlin integration and packaging tasks. Consequently, formatting/lint/type checks, frontend tests/build, Rust checks/tests, Kotlin checks/tests, and packaged Tauri acceptance remain unverified.

The Tauri configuration declares one startup window and the repository does not currently expose an application-managed second-window workflow. The multi-window acceptance case therefore needs a test harness that creates an additional `WebviewWindow`; this migration does not add a user-facing window-management feature solely for testing. Cross-process and multi-window behavior must be exercised on a supported local filesystem before Milestone 6 can exit. The source audit confirms the absence of configured recurring simulation query refetches, but it is not a measurement of idle IPC/database activity.

## 9. Explicitly deferred / out of scope

This lifecycle migration does not include:

- A per-Project queue or multiple simultaneous Simulation leases.
- A user-facing worker-pool settings screen or changes to the existing worker-count environment variable.
- A generalized event bus, full DTO event transport, per-move Ludii progress notifications, or a new remote backend.
- Mid-trial Ludii checkpointing, interruption-based pause, or deterministic replay of partially completed trials.
- Eager inspection of every compatible agent, arbitrary agent parameter editing, or new form controls unrelated to the current request.
- Broad trial performance instrumentation, reflection optimization, or generalized Ludii compatibility wrappers unless required by the `closeAI()` cleanup change.

### 9.1 Player assignments: display effective default values

- [x] In the Simulation details **Player assignments** table, display the actual effective values instead of the literal `Default` for the **Seconds / move**, **Iterations / move**, **Search depth**, and **Leniency** columns when the saved assignment has no explicit override. Render every effective value as ordinary cell text.
- [x] Capture the resolved defaults in the immutable Simulation execution snapshot when the Simulation is created. Historical details show the values captured for that Simulation, not values re-read from the current Ludii installation or agent registry. When no numeric value is available, the table uses the ordinary em-dash placeholder.
- [x] Display the resolved effective value without a label or other visual distinction between an explicit override and the inspected agent value. Values come from the selected agent's Ludii inspection result; no Volvelle-wide constants or guessed defaults are introduced.

Implemented as a separate snapshot/presentation follow-up after Milestone 3's resource cleanup. Captured defaults are included in the configuration fingerprint for new simulations. The field is omitted when absent so historical snapshots retain their original fingerprint and remain readable. The details table presents only the effective value; it does not identify whether that value came from an override or the captured agent defaults.

## 10. References

### Tauri 2

- [Calling the frontend from Rust — event emitter, global events, JSON payloads, and listener cleanup](https://v2.tauri.app/develop/calling-frontend/)
- [Calling Rust from the frontend — commands versus events and frontend listen API](https://v2.tauri.app/develop/calling-rust/)
- [Single-instance plugin](https://v2.tauri.app/plugin/single-instance/) — alternative only if the product intentionally drops multiple-process support; current docs state a Rust 1.94 minimum, while this repository currently tracks the `stable` toolchain.

### Cross-process filesystem notifications and SQLite

- [notify crate](https://docs.rs/notify/latest/notify/) — cross-platform filesystem notification API; use its native recommended watcher rather than its optional polling backend.
- [SQLite PRAGMA documentation](https://www.sqlite.org/pragma.html#pragdata_version) — `data_version` changes for commits from other connections and is only meaningful when comparing readings from the same connection.

### Ludii

- [Ludii downloads and source archives](https://ludii.games/download.php) — lists the 1.3.14 player and matching source archive (20 February 2025).
- Supplied `Ludii-1.3.14-src.jar`: inspected `other.model.Model`, `other.AI`, and related trial/game classes for the version Volvelle packages.
- Repository adapter: `ludii-service/modules/transport/.../ServiceOfLudiiSimulation.kt`, `ServiceOfHost.kt`, and `ludii-service/modules/service/.../ExecutorOfLudiiTrial.kt`.
