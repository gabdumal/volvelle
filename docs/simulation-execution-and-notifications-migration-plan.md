# Simulation Creation, Lifecycle, Queue, and Notifications — Updated Migration Plan

**Status:** Milestone 1 implemented; Milestones 2–6 remain planned. This document replaces the previous execution/settings migration plan.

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
8. A post-commit event invalidates this Simulation, the queue, and queue status. The UI now shows Resume and Cancel for the paused Simulation.

The `pause_simulation` command can return after the request is durably accepted; the persisted `pausing` state keeps the button disabled until the boundary has actually been reached. Do not rely only on a frontend mutation's `isPending`, because the command can return before the active trials drain and the page can be reloaded.

Repeated Pause requests while `pausing` should be idempotent or return a clear “already pausing” result; they must not send competing directives. If execution naturally completes while draining, finalize as `completed`. If an in-flight trial fails, persist the trial failure and fail the Simulation according to the existing execution-failure policy rather than falsely reporting a clean pause.

### 4.2 Resume

- [ ] Allow Resume only when persisted status is `paused`.
- [ ] Persist `paused -> queued`; rely on the existing trigger to append it to the FIFO tail.
- [ ] Signal the scheduler after commit.
- [ ] Do not load the Simulation into a worker immediately from the Resume command. It waits behind earlier queue entries and loads when it reaches the head and acquires the lease.

### 4.3 Cancel

- [ ] Show Cancel only in `paused` state, beside Resume.
- [ ] The cancel command accepts only `paused`; do not expose Cancel for `running`, `pausing`, or `queued` in the regular Simulation controls.
- [ ] Because paused means no in-flight trials and no execution lease, cancellation is immediate: persist `paused -> cancelled`, mark pending trials skipped with `simulationCancelled`, preserve completed results, set the terminal timestamp, and emit queue/Simulation/trial invalidations.
- [ ] Remove Stop and Force Stop from the action surface and remove the separate `stopping`, `stopped`, and `cancelling` public statuses and transitions.

For deleting a Project or Variant, retain a private coordinator teardown path; parent deletion is not the user-facing Cancel action. It may remove queued Simulations without starting them, cancel already-paused ones, and request Pause for a currently running Simulation, wait on the coordinator's notification for the `paused` boundary, then cancel/remove it. Never delete a parent while a worker still owns one of its trial records. Use `Notify`/watch state rather than a loop that sleeps and polls.

### 4.4 Shutdown and recovery

- [ ] On orderly application shutdown, request Pause for the active Simulation, stop new dispatch, drain active trials, persist `paused`, then stop the reusable worker processes. Keep already-queued and already-paused Simulations on disk.
- [ ] An abrupt process kill cannot complete a Ludii trial. On next startup, mark any still-`running` trial as failed with an interruption reason and mark that Simulation `failed`; do not silently retry a partially executed trial or claim it was paused.
- [ ] A Simulation already persisted as `paused` remains resumable after restart. Pending work remains on disk and returns to the queue only when the user explicitly resumes it.
- [ ] Keep recovery idempotent and run it before starting the scheduler, as the current setup already does.

If orderly shutdown cannot reasonably wait for the longest active trial, define an explicit timeout/escalation path and test the persisted outcome. Do not silently kill the worker while leaving the Simulation `pausing` forever.

## 5. Public state and database migration

The current Rust enum, TypeScript status type, SQLite `CHECK`, lifecycle rules, triggers, UI status actions, and recovery code all contain the larger ten-state lifecycle. Update them as one versioned change; do not update only the frontend enum.

### 5.1 Schema and trigger work

- [ ] Add a new SQL migration; do not edit the already-shipped initial migration.
- [ ] Rebuild the `simulations` table or use the repository's supported SQLite table-rebuild procedure so its status `CHECK` allows only `queued`, `running`, `pausing`, `paused`, `completed`, `cancelled`, and `failed`.
- [ ] Recreate affected indexes, foreign-key references, and lifecycle triggers as part of the migration. Run `PRAGMA foreign_key_check` in migration tests.
- [ ] Keep the `simulation_queue` AUTOINCREMENT sequence and existing FIFO rows for `queued` Simulations. Ensure every queued Simulation has exactly one queue row, and no non-queued Simulation has one.
- [ ] Keep the singleton execution lease, but allow only `running` and `pausing` to own it. `paused` and terminal states must release it.
- [ ] Keep the guard that prevents entering `paused` or a terminal state while any trial is still `running`.
- [ ] Keep creation and resume queue triggers atomic with their Simulation status transactions.
- [ ] Keep the terminal trigger that marks pending trials skipped; use the new cancellation reason for new cancellations.

### 5.2 Legacy status mapping

Migrate existing data without making old terminal work resumable:

| Legacy status | New status | Migration behavior |
| --- | --- | --- |
| `queued` | `queued` | Preserve queue order and entry |
| `running` | `running` | Keep for startup recovery; it has no surviving worker after process upgrade/restart |
| `pausing` | `pausing` | Keep for startup recovery; the former process may have died before draining |
| `paused` | `paused` | Preserve; remains resumable |
| `completed` | `completed` | Preserve |
| `failed` | `failed` | Preserve |
| `stopped` | `cancelled` | The old Stop flow was terminal and skipped remaining pending work; it must not become a resumable pause |
| `stopping` | `cancelled` | Preserve old terminal Stop intent: mark interrupted running trials failed, mark pending trials skipped with the historical `simulationStopped` reason, and release its lease |
| `cancelling` | `cancelled` | Preserve cancellation intent: mark interrupted running trials cancelled, mark pending trials skipped with `simulationCancelled`, and release its lease |

Preserve historical trial termination reasons such as `simulationStopped` as historical values if they are already stored; new Cancel actions should write `simulationCancelled`. Do not rewrite immutable Simulation configuration snapshots or their fingerprints.

The migration must run before any new scheduler starts and must not race an older Volvelle process still using the same database. It must be safe with SQLite foreign keys and the existing child tables. Implement the table rebuild with foreign-key handling appropriate to the SQLx migration transaction model, copy all Simulation columns, recreate triggers/indexes, and verify row counts, queue order, lease consistency, and foreign keys. The mapping of `stopping`/`cancelling` must ensure no stale active lease or `running` trial remains before the new triggers are enabled. `running` and `pausing` remain for the normal startup-recovery path, which marks their interrupted trial failed and the Simulation failed.

### 5.3 Rust and TypeScript contracts

- [ ] Update `StatusOfSimulation`, terminal-state helpers, lifecycle events, validation rules, DTOs, generated Specta bindings, and frontend status helpers.
- [ ] Remove Stop/Force Stop commands and `Directive::Stop`; retain one pause directive and the immediate paused-only cancel operation.
- [ ] Restrict the domain-level user Cancel transition to `paused`. Keep queued/active cleanup for Project/Variant deletion in an internal teardown operation, not as a hidden widening of the user command.
- [ ] Update `delete_simulation` eligibility to `completed | cancelled | failed`; paused work must be cancelled before deletion.
- [ ] Update project/variant deletion, startup recovery, shutdown, and worker-control code so no reference to removed states remains.
- [ ] Remove obsolete UI flows, confirmation copy, and status labels for Stop/Force Stop. Pausing must render a disabled button, not hide the action and leave the user unsure whether the request was accepted.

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

One `simulation-data-changed` event is sufficient unless testing shows a concrete need to split it. Emit only after the SQLite transaction commits. Never emit a success event for a rolled-back transaction. Do not send the full Simulation or trial list over the event channel.

- [ ] Retain an `AppHandle` in `CoordinatorOfSimulations` (the constructor already receives one) or pass it to the small event publisher owned by the coordinator.
- [ ] Emit after create, scheduler activation, pause request, pause acknowledgement, resume, cancel, completed/failed transition, trial-result commit, deletion, and startup recovery.
- [ ] Include queue scope whenever queue order or lease availability changes. Include `trials` and `summary` when a trial result is committed. Do not emit for individual Ludii moves or per-turn progress.
- [ ] Coalesce several same-turn trial completions into one invalidation where practical; query results remain authoritative.
- [ ] Keep local scheduler wakeups on Tokio `Notify`; they are already event-driven and should not be replaced by a polling loop.

### 7.2 Cross-process invalidation

- [ ] Add a small database-directory watcher around `notify::recommended_watcher` and keep its watcher handle alive for the app lifetime.
- [ ] Watch the containing directory (non-recursively) and filter for the SQLite database file and its related `-wal`, `-shm`, and journal files. Verify the actual configured journal mode and database path in `setup.rs` before implementation.
- [ ] Coalesce file events and then query SQLite / emit the same local Tauri invalidation. Do not pass filesystem paths or database contents into the frontend.
- [ ] Wake the local scheduler when a foreign process may have committed queue-changing work. The scheduler must always re-read the persistent FIFO and acquire the singleton lease transactionally before starting anything.
- [ ] Ignore irrelevant directory events and handle watcher errors with a visible diagnostic. A lost watcher should not trigger a silent permanent polling loop; use query-on-window-focus/reconnect as reconciliation and report the limitation.
- [ ] Test at least two Volvelle processes pointed at the same supported local database. Verify queue display updates, only one process can own the lease, and a foreign-process queue commit wakes an idle scheduler.

SQLite `PRAGMA data_version` detects commits made by other connections, including connections in other processes, but it only helps when the same connection is sampled at two different times. Using it without polling would not detect a change. Do not add a pinned-connection one-second poll to a feature whose explicit goal is to eliminate polling.

### 7.3 Frontend listeners and query invalidation

- [ ] Register one app-level `listen` subscription for `simulation-data-changed`, not one listener per row/card.
- [ ] Await the `listen` Promise and always call the returned unlisten function when the owning React effect/provider unmounts; the app uses an SPA router, so listener cleanup must be explicit.
- [ ] Invalidate only the affected TanStack Query keys: queue and queue status for queue changes; Simulation detail/list for lifecycle or annotation changes; summary/trials for trial-result changes. Invalidate the relevant Variant list as needed.
- [ ] Refetch the authoritative DTOs through existing Tauri commands after invalidation. Do not mutate caches from partial event payloads.
- [ ] Remove the one-second `refetchInterval` from queue, queue status, active detail/list, summary, and trials queries once their change paths emit events.
- [ ] Retain initial query loads and refetch on focus/reconnect; these are lifecycle/reconciliation triggers, not periodic polling.
- [ ] Ensure paused and terminal Simulations do not subscribe to any recurring refresh, because there is no recurring refresh.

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

- [ ] Add and test the new SQLite migration, legacy status mapping, trigger/index rebuild, foreign-key validation, queue-order preservation, and lease cleanup.
- [ ] Update the Rust domain state machine, commands, coordinator, shutdown/recovery and parent-deletion teardown.
- [ ] Keep the existing single global FIFO and execution lease.
- [ ] Ensure Pause drains all in-flight trial RPCs, persists their results, moves to `paused`, and releases the lease before the next queue item starts.
- [ ] Ensure Resume appends to FIFO tail and Cancel is immediate but allowed only from `paused`.
- [ ] Add tests for duplicate pause, completion-vs-pause race, failure-vs-pause race, resume tail order, cancel while paused, and rejection of direct cancel while running/queued.

**Exit:** SQLite, Rust, scheduler and API share the seven-state lifecycle; no removed status or Stop action remains in a normal user flow.

### Milestone 3 — Release Ludii trial-scoped resources

- [ ] Add `closeAI()` delegation to `AgentForExecution` and close all initialized agents in a `finally` path.
- [ ] Verify a partially initialized trial closes every successfully initialized agent.
- [ ] Verify the materialized source directory is still removed and no trial-scoped Ludii references escape the RPC.
- [ ] Verify pause does not interrupt a running AI or kill the reusable JVM worker pool.
- [ ] Add/adjust Kotlin integration tests for successful, failed, and pause-drained trial completion.

**Exit:** each RPC releases trial-scoped resources while worker processes remain reusable; no unsupported checkpoint behavior is introduced.

### Milestone 4 — Publish committed changes and observe foreign-process changes

- [ ] Add the small post-commit Rust event and the database-directory watcher.
- [ ] Verify that rollback paths publish no event and that bursts are coalesced.
- [ ] Verify foreign-process changes invalidate UI data and wake queue scheduling without a timer.
- [ ] Verify only one active lease can be acquired when multiple processes race.

**Exit:** every displayed lifecycle/queue/trial mutation has an event or explicit focus/reconnect reconciliation path; no periodic polling is needed.

### Milestone 5 — Convert frontend controls and remove polling

- [ ] Replace Stop/Force Stop with Pause, disabled Pausing…, and paused-only Resume/Cancel.
- [ ] Make the button reflect persisted status, not only mutation pending state.
- [ ] Add one app-level Tauri listener with cleanup and scoped TanStack Query invalidation.
- [ ] Remove the one-second polling constants/helpers and update their tests.
- [ ] Add UI tests for queued, running, pausing, paused, and terminal controls, including navigation/reload during `pausing`.

**Exit:** all simulation views stay current through events; there are no one-second queue or active-simulation timers.

### Milestone 6 — Integrated verification and documentation closure

- [ ] Run frontend formatting, lint, type-check, tests, and build.
- [ ] Run Rust formatting, check, Clippy, and full tests.
- [ ] Run Kotlin formatting, static analysis, and tests.
- [ ] Run packaged Tauri scenarios with multiple windows and two app processes sharing the supported local database.
- [ ] Verify FIFO ordering, queue wakeup, no overlapping execution leases, pause boundary, memory cleanup, resume-to-tail, paused-only cancellation, orderly shutdown, crash recovery, and foreign-process invalidation.
- [ ] Compare idle IPC/database activity before and after; the target is zero timer-driven queue/detail/trial refetches while idle or active.
- [ ] Update architecture/development docs only after behavior is implemented and verified.

**Exit:** all lifecycle and migration tests pass; no polling loop remains; current data and memory behavior are documented honestly.

## 9. Explicitly deferred / out of scope

This lifecycle migration does not include:

- A per-Project queue or multiple simultaneous Simulation leases.
- A user-facing worker-pool settings screen or changes to the existing worker-count environment variable.
- A generalized event bus, full DTO event transport, per-move Ludii progress notifications, or a new remote backend.
- Mid-trial Ludii checkpointing, interruption-based pause, or deterministic replay of partially completed trials.
- Eager inspection of every compatible agent, arbitrary agent parameter editing, or new form controls unrelated to the current request.
- Broad trial performance instrumentation, reflection optimization, or generalized Ludii compatibility wrappers unless required by the `closeAI()` cleanup change.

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
