# Simulation queue page consistency plan

**Status:** Phases 1–4 source implementation complete. Full validation for Phases 1–4 remains pending. Phase 5 not started.

**Scope:** Frontend presentation, simulation-detail navigation contract, queue read path, tests, and supporting documentation.

**Compatibility:** The Tauri response contract may change incompatibly. No compatibility aliases or legacy response fields are required.

## 1. Recommended direction

Refactor the active-simulation area to follow the composition used by the simulation detail sections:

- Keep one `Section` around the active-simulation content. A query-state switch returns only the content for that section; it must not return another `Section` from each case.
- Once the active simulation details are available, render one `ListOfDescriptionEntries` containing `Name` and `Trial progress` entries.
- Render the simulation name as a `ButtonForEntityName` backed by a TanStack Router `Link` to the existing nested simulation details route.
- Render `ProgressOfSimulation` inside the `Trial progress` entry. Do not render that entry while the active simulation details are still loading or have failed to load.
- Remove the separate `Trials requested` entry. The requested count is already the denominator in the progress bar.
- Have `ProgressOfSimulation` use `summary.countOfTrialsRequested` directly, removing the separate count prop and eliminating two independently supplied values for the same quantity.

Do not add another queue view-model hook. In the supplied revision, `useSimulationQueueViewModel` is already absent: `OverviewOfSimulationQueue` owns two straightforward queries and a small amount of derived state, while its route-local section components render their own query states. Keep that direct `useQuery` + `stateOfQuery` arrangement. The `useSimulationDetails` hook on the simulation detail page has a different responsibility (summary/trial queries and lifecycle actions) and should remain unless a separate review finds it no longer useful.

Preserve the current nested detail URL:

`/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant/simulations/$idOfSimulation`

It deliberately carries parent context used by detail breadcrumbs, route ownership validation, edit navigation, and return-to-parent errors. Do not introduce a parallel `/simulations/$idOfSimulation` detail route for this change. Instead, make the detail response provide the missing route identifiers so the global queue can construct the established URL safely.

## 2. Findings in the current implementation

The findings below describe the baseline that motivated this plan; the implementation state of each phase is tracked in Section 4.

### 2.1 Active simulation combines two different section structures

`client/src/routes/simulations/index.tsx` currently builds `simulationDetails` and `trialProgress` as separate switch-derived values. The `trialProgress` switch creates a `Section headingLevel="h3" title="Trial progress"` in its loading, error, and data cases, then inserts that section inside the outer `Active simulation` section.

This causes several inconsistencies:

- The active-simulation details and its progress are rendered as separate content branches even though progress is meaningful only for a known active simulation.
- A loading or error state for the summary can appear while the active simulation details are not yet available.
- The same `Section` declaration is repeated in every summary state and creates a nested section solely to display one value in a description list.
- The active simulation name is plain text, unlike simulation names elsewhere in the application, which navigate to the detail page.
- `Trials requested` repeats the count already shown by `ProgressOfSimulation`.

The target composition is one `Section title="Active simulation"`, with its status badge in `pills`. When details are loading or unavailable, the section body displays only that details state. When details are available, the body displays the details refresh warning (when needed) and a `ListOfDescriptionEntries` with:

1. `Name`: a `ButtonForEntityName` that links to the established nested detail URL.
2. `Trial progress`: the summary query's loading, error, refresh-warning, or progress content.

The summary query may continue loading in parallel with the detail query to avoid delaying the progress result. Its UI must remain nested in the progress entry and must not be rendered until the detail query has usable data. Keep the two query keys and their independent retry behavior; they represent different projections.

### 2.2 The global queue does not currently have enough identifiers to build the detail URL

The simulation detail route requires `idOfProject`, `idOfPrototype`, `idOfVariant`, and `idOfSimulation`. The current `ResponseOfSimulationDetails` projection includes the simulation ID and `idOfVariant`, but not `idOfProject` or `idOfPrototype`. The former global `/simulations/queue` route had no parent route context from which to obtain those missing identifiers.

Do not guess route parameters, fetch unrelated lists to reverse-resolve ancestry in the browser, or create a second details URL. Extend the authoritative details response with the two missing ancestry identifiers:

- `idOfProject`
- `idOfPrototype`

`idOfVariant` and the simulation `id` are already present. The queue's `SimulationInQueue` embeds `ResponseOfSimulationDetails`, so both the active detail query and each waiting-queue record can use the same route identity.

Keep this navigation context in the operation response, not in the immutable simulation configuration or the simulation domain aggregate. The hierarchy belongs to the relational Project → Prototype → Variant ownership chain. The current database already stores those relationships; no schema migration is required.

### 2.3 The existing detail-page patterns already provide the desired composition

Use these current examples as references:

- `client/src/routes/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant/simulations/$idOfSimulation/-details/section-of-simulation-summary.tsx` calculates state-dependent content with a switch, then declares the `Trial progress` section once around that content. Its data case conditionally adds `DataRefreshWarning`; errors and loading render content inside the same section.
- `client/src/routes/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant/-details/section-of-simulations-for-variant.tsx` uses `ButtonForEntityName` with a router `Link` to make a simulation name a link-button. It also calculates `contentOfSimulations` with a switch and declares the `Simulations` section once after the switch.
- `client/src/shared/components/resources/list-of-description-entries.tsx` defines `EntryOfDescriptionList` as a semantic `dt`/`dd` pair. Its `term` accepts a React node, and its value container can hold the progress component.
- `client/src/shared/components/layout/section.tsx` is a semantic section with its own heading. It should remain for actual page sections, not be repeated to label a single row in a description list.

The worker-pool and waiting-queue sections in the current queue page already follow the correct outer-section/inner-switch pattern. Preserve their structure unless implementation reveals a concrete problem.

### 2.4 Progress currently accepts a redundant source for the requested count

`ResponseOfSimulationSummary` already contains `countOfTrialsRequested`. `ProgressOfSimulation` currently takes both `countOfTrialsRequested` and `summary`, even though the active queue passes the count from the summary itself and the simulation detail page passes it from the separate details response.

Change `ProgressOfSimulation` to use `summary.countOfTrialsRequested`. Remove the now-unnecessary `countOfTrialsRequested` prop from:

- `client/src/features/simulations/views/progress-of-simulation.tsx`
- `client/src/routes/simulations/index.tsx`
- `client/src/routes/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant/simulations/$idOfSimulation/-details/section-of-simulation-summary.tsx`
- the `SectionOfSimulationSummary` call site in the simulation detail page.

This keeps the progress numerator, denominator, and per-status counts within one summary snapshot and avoids a mismatch between independently refreshed detail and summary queries. The summary endpoint already derives the requested count from the simulation, so no new backend field is needed.

### 2.5 The active section can be blank before queue status is known

`SectionOfActiveSimulation` is always rendered. While queue status is loading or has failed, `idOfActiveSimulation` is derived as `null`, both child queries are disabled, and their states are `idle`. The active section can therefore render only its heading with no useful content. `hasQueueStatusData` exists only to prevent the free-slot alert from appearing in that situation.

Render the active section only after queue status has successful data:

- Queue status loading/error remains represented by `SectionOfWorkerPoolUtilization`; do not show an empty `Active simulation` section in parallel.
- If queue status succeeds and has an active simulation ID, render the active-simulation section and load its details/summary.
- If queue status succeeds and has no active simulation ID, render the active-simulation section with the existing free-slot alert.

This makes `hasQueueStatusData` unnecessary. Pass the active ID only to the active-simulation section after the parent has established that queue status is available, rather than passing both a nullable ID and a separate boolean that encode the same state.

### 2.6 Queue-list names should use the same navigation affordance

Waiting-queue rows currently render the simulation name as a non-interactive `<span>`. Once the detail projection contains all route identifiers, render the name with the same `ButtonForEntityName` + `Link` pattern used by the variant's simulation table and the active-simulation entry. Keep the queue position, requested-trial count, and status badge as row metadata; unlike the active section, the waiting item has no progress bar that duplicates its requested count.

### 2.7 The queue backend has an N+1 read pattern

`client/src-tauri/src/features/simulations/persistence/queue.rs::list_queued_simulations` currently selects the ordered queue IDs and then calls `get_simulation` once for each entry. Adding Project and Prototype identifiers through a separate per-row lookup would worsen this pattern.

Replace the queue-list read with one FIFO-ordered SQL query joining:

`simulation_queue` → `simulations` → `variants_of_prototype` → `prototypes`

Select the simulation fields needed to reconstitute the current record plus `id_of_prototype` and `id_of_project`, ordered by `queue_sequence`. Build the response records from those rows in one pass. Keep queue position derived from the ordered result, preserving the existing one-based position and FIFO semantics.

For the active detail read, add the same parent identifiers to the details projection using a joined read for the requested simulation. Avoid adding ancestry fields to the core `Simulation` aggregate or changing the coordinator's frequently used `operations::get_simulation` path; route metadata is a UI response concern.

Keep `get_simulation_queue_status` separate. It is a compact projection that combines the active simulation ID and queued count from SQLite with live worker occupancy/capacity from the coordinator. The ordered queue command provides full records and has different failure and payload characteristics. Merging them would couple the worker-status display to the potentially larger queue result and remove the useful queued-count fallback when queue listing fails.

## 3. Target component and state behavior

The active-simulation section should have the following state behavior:

| Queue status | Active ID | Detail query | Summary query | Active section |
| --- | --- | --- | --- | --- |
| Loading or error | Not yet known | Disabled | Disabled | Not rendered; worker-pool section reports queue-status state |
| Data | `null` | Disabled | Disabled | Render one section with the free-slot alert |
| Data | Present | Loading | Any state | Render one section with active-detail loading only; do not render a progress entry |
| Data | Present | Error without cached details | Any state | Render one section with active-detail retryable error only; do not render a progress entry |
| Data | Present | Data | Loading | Render name link and a loading state inside the Trial progress entry |
| Data | Present | Data | Error without cached summary | Render name link and a retryable error inside the Trial progress entry |
| Data | Present | Data | Data | Render name link and progress inside the Trial progress entry; retain a refresh warning when summary refresh failed |

When details have cached data and a refresh error, keep the name, status badge, and progress row visible and show the details refresh warning. When the summary has cached data and a refresh error, keep the progress visible and show the summary refresh warning within the progress entry. Retain independent retries for detail and summary failures.

The active section should use one `Section` declaration. A switch-and-IIFE (or a switch returning a small `{ content, pills }` result) should calculate the active detail state; a nested switch should calculate only the Trial progress entry's value. Do not place `Section` declarations in switch cases and do not use independent ternaries to select these query states.

The waiting-queue and worker-pool sections should continue to define their `Section` once and switch only their content. Preserve the queue list's successful empty state, loading skeleton and live announcement, retryable initial error, and background-refresh warning.

## 4. Implementation sequence

### Phase 1 — Define a route-capable simulation details response

**Implementation state:** The Rust details DTO, joined persistence projection, Tauri details command, FIFO queue join, Zod schema, fixtures, regression-test source, and corresponding route-capable fields in the checked-in Specta TypeScript bindings are present. The phase is not considered validated until the Rust and frontend checks below pass.

The latest Clippy run exposed two stale coordinator-test assertions that treated `QueuedSimulation.simulation` as the domain `Simulation`. It is a `SimulationWithAncestry` wrapper, so the assertions now access the underlying aggregate through `queued[index].simulation.simulation.id()`.

1. Split the Rust `ResponseOfSimulationDetails` DTO from the common snapshot macro if necessary; add `id_of_project` and `id_of_prototype` while retaining the existing `id`, `id_of_variant`, and detail fields.
2. Add a persistence/operation read projection that loads the simulation and its Project/Prototype/Variant ancestry with one joined query. Keep the core `Simulation` model and coordinator reads unchanged.
3. Use that projection from the Tauri `get_simulation` command so the active detail query returns complete route parameters. Leave the existing `operations::get_simulation` domain read unchanged for coordinator/execution callers.
4. Update `list_queued_simulations` to return each FIFO record with the same route metadata using one ordered join rather than one `get_simulation` read per item.
5. Update the frontend Zod schema for `ResponseOfSimulationDetails` and its fixtures. Keep the creation, update, lifecycle, and variant-list contracts focused on their existing purposes; do not add navigation fields to unrelated response contracts.
6. Regenerate Specta bindings from Rust. Do not hand-edit files under `client/src/shared/api/generated/`.
7. Add Rust persistence/operation tests for correct project, prototype, and variant identifiers, and for preserving FIFO position/order. Update the Specta binding contract test and frontend schema/fixture tests.

This is a breaking Tauri response-contract change; update every affected consumer in the same change. It requires no SQLite migration because the required ancestry is already represented by foreign-key relationships.

### Phase 2 — Simplify progress ownership and inputs

**Implementation state:** Source changes and a focused component regression test are present. Frontend checks remain pending.

1. `ProgressOfSimulation` reads the requested count from `summary.countOfTrialsRequested`.
2. Its separate count prop has been removed from the component, the queue call site, `SectionOfSimulationSummary`, and the simulation detail page call site.
3. The detail page retains its actual `Section title="Trial progress"`: there, trial progress is a genuine major section alongside results. Only the compact queue presentation will represent progress as an `EntryOfDescriptionList` in Phase 3.
4. `progress-of-simulation.test.tsx` verifies that the progress denominator and all per-status counts are rendered from the same summary response.

### Phase 3 — Recompose the queue active-simulation section

**Implementation state:** Source changes are implemented in `client/src/routes/simulations/index.tsx`, with queue data loading owned by `client/src/routes/simulations/route.tsx`. Active simulation is always rendered; queue-status loading/error and the no-active-simulation empty state stay inside it, while details and summary render through one outer section and a nested Trial progress entry. Frontend tests and full type/lint/format checks remain pending.

1. Render the Active simulation section unconditionally; show queue-status loading/error inside it and distinguish an absent active simulation with an Alert.
2. Remove `hasQueueStatusData` and its redundant null-state coordination.
3. Consolidate active details and progress into one content switch. If details are not data, render only the active-details loading/error state; do not render trial progress.
4. For active details data, render one `ListOfDescriptionEntries` with `Name` and `Trial progress` entries.
5. Render the `Name` value using `ButtonForEntityName` and a `Link` whose params come from the enriched details response.
6. Remove `Trials requested` from the active-simulation description list.
7. Put the summary loading/error/data switch inside the Trial progress entry. Keep detail and summary refresh warnings adjacent to the data they qualify.
8. Keep the active status badge in the outer section's `pills`; do not create a new section just for status or progress.

### Phase 4 — Make waiting-queue names navigable and preserve independent sections

**Implementation state:** Waiting-queue names now use `ButtonForEntityName` + `Link` with Project, Prototype, Variant, and Simulation IDs from each enriched queue record. Queue position, requested-trial count, status badge, independent worker-pool/waiting-queue query states and retries, and the ordered-list-length/status-count fallback are preserved. Frontend checks remain pending.

1. Use `ButtonForEntityName` + `Link` for each waiting simulation name, using the same route identifiers returned by the queue records.
2. Keep the queue position, requested-trial count, and status badge.
3. Keep worker-pool utilization and waiting queue as independent sections with their own `stateOfQuery` switches, retry callbacks, and refresh warnings.
4. Preserve the count fallback: use the ordered list length when that list has data, and the queue-status count when the list is loading or unavailable. Keep the distinction explicit because the status endpoint is deliberately independent and can still provide a count when the full list fails.
5. Do not add a queue-specific view-model hook or a generic query-rendering abstraction. Keep the query keys, retry paths, and section-level states visible in the route/page composition.

### Phase 5 — Align architecture documentation

**Implementation state:** Completed in `docs/architecture.md` and `docs/development.md`.

- The architecture guide describes `/simulations/` as route-local composition and no longer says that a colocated queue view model exists. This agrees with the Simulation UI section's description of direct `useQuery` + `stateOfQuery` composition.
- The development guide's verb-first naming examples use hooks that exist in the supplied revision (`useSimulationDetails` and `useAgentConfigurationsForAssignments`) and retain the action-oriented naming rule.
- The architecture guide identifies `ResponseOfSimulationDetails` as the authoritative source of Project, Prototype, and Variant IDs for both active and waiting-queue links. It also explains why the joined FIFO listing and compact queue-status read remain separate.
- The documentation preserves the existing nested simulation details route and its dependency on parent hierarchy for route ownership, breadcrumbs, and edit navigation.

### Follow-up route and presentation alignment

The global queue page now lives at `/simulations/`, with `routes/simulations/route.tsx` as the parent loader route and `routes/simulations/index.tsx` as its page. The navigation links, development route registry, route-state scenario map, README, and architecture/development guides must use this path consistently.

The Active simulation section is always present. Queue-status loading/error is rendered inside that section; a successful status response without an active ID renders an empty-state Alert and no status badge. When an active ID exists, the details response controls the status badge. `Pausing` is a valid active state because the database execution lease is retained for both `running` and `pausing`.

Queue-status and waiting-list queries are always enabled in production, so their `idle` query state is unexpected and should reach the route's unexpected-error boundary rather than silently render nothing. The active detail/summary queries are disabled only when no active simulation ID is available; that expected empty state is handled from queue status before their idle states are inspected.

The Waiting queue section is always present and reports its count in a secondary Badge pill. Its empty result is an Alert. Development scenarios use descriptive names for empty, active-running, active-pausing, waiting-only, loading, error, and refresh-error cases.

## 5. Verification checklist

### Frontend

- [ ] The Active simulation section is always visible and shows queue-status loading/error content when appropriate.
- [ ] A successful status response with no active ID shows an empty-state Alert exactly once and no status badge.
- [ ] Active-detail loading and initial error never display a Trial progress entry or summary loading/error state.
- [ ] Active-detail data renders exactly one Active simulation section, one Name entry, and one Trial progress entry.
- [ ] The active name link opens the existing nested detail route with the correct Project, Prototype, Variant, and Simulation IDs.
- [ ] Waiting-queue names open the same nested detail route with the correct identifiers.
- [ ] There is no `Trials requested` entry in the active section; the requested total is still visible in the progress bar.
- [ ] Summary loading/error/data and background-refresh error states remain local to the Trial progress entry.
- [ ] Detail refresh errors preserve the last successful name/status and do not hide progress.
- [ ] The waiting queue's empty, skeleton, initial-error, refresh-warning, and list states remain intact.
- [ ] The Active simulation status badge reflects the loaded simulation status, including `Pausing`, rather than assuming every leased simulation is `Running`.
- [ ] The Waiting queue count is shown in a secondary Badge pill, including `0 queued` for an empty queue.
- [ ] `idle` on always-enabled queue-status and waiting-list queries reaches the unexpected-error boundary rather than returning empty content.
- [ ] Worker-pool status and waiting-list failures remain independent; either section continues to show usable data when the other query fails.
- [ ] `ProgressOfSimulation` has a single source for requested count: its summary response.

### Backend and contracts

- [ ] `get_simulation` details returns `idOfProject`, `idOfPrototype`, and `idOfVariant` consistent with the simulation's owning hierarchy.
- [ ] `list_queued_simulations` returns the same hierarchy IDs for each simulation and preserves FIFO ordering/one-based positions.
- [ ] Queue listing uses one joined read rather than one follow-up simulation read per queue item.
- [ ] `get_simulation_queue_status` still returns the active ID, queued count, leased-worker count, and worker-pool capacity independently of full queue listing.
- [ ] No schema migration or immutable-configuration change is introduced for route metadata.
- [ ] Specta-generated TypeScript bindings, Zod schemas, fixtures, and contract tests agree on the new details response.

### Commands

Run from `client/`:

```sh
pnpm check:fix
pnpm test
pnpm build
```

Run the binding exporter and Rust checks from the paths documented in `docs/development.md`:

```sh
cargo run --manifest-path src-tauri/Cargo.toml --bin export_bindings
cargo test --manifest-path src-tauri/Cargo.toml --lib binding_tests::exports_feature_commands_rules_names_and_error_constants_into_separate_files
cargo fmt --manifest-path src-tauri/Cargo.toml -- --check
cargo check --manifest-path src-tauri/Cargo.toml
cargo clippy --manifest-path src-tauri/Cargo.toml --all-targets --all-features -- -D warnings
cargo test --manifest-path src-tauri/Cargo.toml --all-features
```

Review generated bindings and the final diff. Do not claim validation that was not run.

## 6. Explicitly out of scope

- Replacing the nested simulation detail URL with a global simulation-only URL.
- Combining queue status and queue listing into one endpoint.
- Adding a second in-memory queue or changing the persistent FIFO scheduler/lease model.
- Changing simulation lifecycle, trial execution, worker-pool concurrency, or event invalidation behavior.
- Removing `useSimulationDetails` from the simulation details page; it is not the queue view-model hook and currently owns related summary/trial and lifecycle behavior.
- Introducing a generic query-state component, a new feature-level queue model, or a new abstraction used by only this page.
