# Frontend refactoring plan

This document is the working roadmap for improving the Volvelle frontend. It records the architectural direction, the approved phases, the constraints that must be preserved, and an incremental implementation log. Update the progress log and phase status in the same change that completes a refactoring task.

The roadmap is based on a static inspection of `client/src/`. It is intentionally incremental: preserve the existing feature-oriented architecture, keep behavior stable, and make changes in small reviewable patches rather than reorganizing the frontend wholesale.

## Scope and non-negotiable boundaries

- The scope is the frontend under `client/src/`, its frontend-facing documentation, and only the related source files needed by each phase.
- **Do not modify `client/src/shared/components/ui/`.** These files intentionally stay as close as possible to their original shadcn components. Do not rename, reformat, wrap, delete, or refactor those primitives as part of this roadmap. Compose them from application components instead.
- Do not hand-edit generated files, including `client/src/routeTree.gen.ts` and `client/src/shared/api/generated/`.
- Keep Rust as the authority for domain rules and persistence. Keep Kotlin as the Ludii adapter. Frontend refactoring must not duplicate backend validation or change wire contracts without a separately scoped requirement.
- Keep domain-specific logic inside its feature. Promote code to `shared/` only when there are multiple real consumers or a stable cross-feature responsibility.
- Prefer small, semantically meaningful components and hooks. Do not extract a component merely to shorten a file, and do not replace a domain-specific component with a generic component that requires many render props or feature flags.
- Keep route identity and required resource loading at the TanStack Router boundary. Use TanStack Query for server state and cache ownership.
- Preserve accessible semantic HTML, field grouping, URL-driven navigation state, query cache behavior, and existing simulation lifecycle semantics.

## Target architecture

The existing top-level organization is retained:

```text
client/src/
├── app/          # Application setup, router/query configuration, global styles
├── routes/       # TanStack file-based routes and route-level orchestration
├── features/     # Domain-specific APIs, forms, hooks, components, pages and tables
├── shared/       # Stable cross-feature components, forms, hooks, query and router helpers
└── test/         # Frontend test setup and shared test infrastructure
```

Within a feature, add subdirectories only when actual files justify them. Likely placements include `forms/components/`, `forms/hooks/`, feature-level `hooks/`, and feature-specific `components/`. Avoid creating empty or speculative directory structures.

### Responsibility guidelines

| Responsibility | Preferred owner |
| --- | --- |
| URL shape, required route data, parent/child resource validation | `routes/` and `shared/router/` |
| Domain API calls, query keys, mutations and DTO validation | `features/<domain>/api/` |
| Stateful behavior reused by multiple components in one feature | `features/<domain>/hooks/` or `forms/hooks/` |
| Feature-specific form field composition | `features/<domain>/forms/` |
| Feature-specific visual and semantic units | `features/<domain>/components/` |
| Stable cross-feature behavior and visual composition | `shared/` |
| shadcn primitives close to upstream | `shared/components/ui/` — preserve unchanged |

## Approved phases

### Phase 1 — Dead code and consistency

**Status: Implemented in the current patch; full project checks pending.**

Scope:

- Remove unreferenced product modules that have no route, production consumer, or test-only contract to preserve.
- Resolve feature utilities that were exported and tested but not used by production code.
- Remove redundant Page/Section subtitles where the title and content already establish the purpose.
- Keep operational or immutability information when it matters; move it next to the content it explains rather than dropping it.
- Remove unused imports and stale placeholder code found during the cleanup.
- Leave every file under `client/src/shared/components/ui/` untouched, including apparently unused Dialog, Pagination, ScrollArea, and SidebarInset exports.

Implemented:

- Deleted `features/overview/page-for-overview.tsx`, an unreferenced Lorem ipsum placeholder.
- Deleted `shared/hooks/use-highlighted-code.ts`; the application uses `shared/lib/highlighter.tsx` through the current CodeBlock path, and the unused hook had a separate render-time state update implementation.
- Deleted `shared/lib/name-of-source-file.ts`; it had no consumers and enforced filename restrictions that conflict with the active prototype schema and its tests (which intentionally trim without sanitizing characters and allow Rust to add `.lud`).
- Connected `isAgentDiscoveryErrorOfSimulation` to the Create simulation route error boundary so the existing tested classifier now selects agent-discovery-specific messaging instead of remaining a test-only export.
- Removed redundant subtitles from the project list, project prototype section, prototype details and Ludii description section, simulation queue page, simulations-for-variant section, simulation details page, and variant details page.
- Moved the simulation queue's important FIFO/worker explanation into the section content, where it is directly associated with queue information.
- Moved the simulation-edit immutability explanation from the page subtitle into the Definitions fieldset description.
- Removed the unused `AlertForError` import from the simulation creation form.

Intentionally retained:

- `client/src/shared/components/ui/` is not part of dead-code removal. The unused Dialog, Pagination and ScrollArea wrappers and SidebarInset export remain untouched to honor the upstream shadcn preservation boundary.
- The agent-discovery classifier was retained and connected to production route error handling rather than deleted.
- `TableOfVariants` descriptions remain because the active-variants and management tables use them to distinguish recommendation and selection behavior.

Exit checks:

- No imports reference the deleted modules.
- No unreviewed files under `client/src/shared/components/ui/` changed.
- Essential queue and immutability explanations remain visible in context.
- Frontend lint, type-check, tests, filename checks and build pass in a fully provisioned development environment.

### Phase 2 — Shared abstractions

**Status: Implemented in the current patch; full project checks pending.**

Implemented:

- `useFormForEntity` and `createOnSubmitOfFormForEntity` no longer constrain result DTOs to `{ name: string }`. Each caller supplies `getNameOfRecord`, which also supports derived labels for unnamed records.
- `getServerFieldError` is optional and defaults to no field-level error. Removed no-op resolver callbacks from simulation forms.
- Variant annotations now submit and return `DtoOfVariant` directly. The artificial `ResultOfFormOfVariantAnnotations` wrapper is removed, and `labelOfVariant` supplies the success/navigation label for unnamed variants.
- `loadEntityOfRoute` now returns the loaded `TData` while preserving existing error classification and Router not-found behavior.
- Variant catalogue and simulation detail loaders validate parent/child relationships directly from the data returned by `loadEntityOfRoute`; their duplicate immediate QueryClient lookups are removed.
- Project and prototype parent loaders explicitly retain their existing `null` loader-data contract while using the updated helper for resource loading.
- Variant editing now uses `useContextOfVariant` like the other variant child pages, removing its repeated project, prototype and catalogue query composition.
- Added tests for unnamed entity labels, omitted server-field-error resolvers, and successful entity return/cache population from `loadEntityOfRoute`.

Exit checks:

- Named and unnamed records use their supplied display-label function for success and navigation feedback.
- Missing server-field-error resolvers do not change generic error feedback; supplied resolvers continue mapping allowed fields.
- Route error classification and relationship validation remain unchanged.
- Focused tests were added for the form result label, optional resolver behavior, and loaded route data/cache population. Full frontend lint, type-check, filename checks and build remain pending because project dependencies are unavailable in this environment.

### Phase 3 — Prototype decomposition

**Status: Implemented in the current patch; full project checks pending.**

1. Extract the `.lud` file selection/reading UI from `fields-of-form-of-prototype.tsx` into a feature-local `FieldForLudiiDescriptionFile` component.
2. Keep file-read lifecycle and stale-read protection inside the extracted component or a focused feature-local hook such as `useReadLudiiDescriptionFile` if that lifecycle is independently reusable/testable.
3. Extract prototype tab preference synchronization from `page-for-prototype-details.tsx` into `features/prototypes/hooks/`.
4. Move prototype-specific tab preference storage out of `shared/lib/` into the Prototype feature.
5. Decompose the Prototype detail page into focused overview, Ludii-description and variants-tab components.
6. Move source download behavior into the Ludii-description component or a small feature-local utility.
7. Preserve URL search as the source of truth for the selected tab; local storage supplies only the initial preference when the URL has no explicit tab.

Implemented:

- Extracted `FieldForLudiiDescriptionFile` into `features/prototypes/forms/components/`. The prototype form now only composes it with the filename/content form fields.
- Preserved the file input contract, validation messaging, loading state, clear action, and request-identity guard that prevents a stale read from changing form state after unmount.
- Added component tests for `.lud` selection and reading, rejected file extensions, read failures, clearing the selected file, and a read resolving after unmount.
- Moved the last-selected prototype tab storage helper from `shared/lib/` to `features/prototypes/preferences/`.
- Added `usePrototypeTabPreference` in `features/prototypes/hooks/`. URL search remains authoritative; local storage is read only for the initial tab when the URL has no tab, and committed URL changes update the stored preference.
- Split the prototype detail content into `ContentOfPrototypeOverview`, `SectionOfLudiiDescription`, and `ContentOfPrototypeVariants`.
- Moved source download behavior into `SectionOfLudiiDescription` and catalogue querying, retry, loading skeleton and unavailable-state rendering into `ContentOfPrototypeVariants`.
- Kept catalogue querying disabled unless the Variants tab is active, so inactive tab content does not trigger catalogue discovery.
- Added preference-helper and hook tests for valid stored tabs, URL-over-preference precedence, and persistence of URL tab changes. The hook remains above tab panels, so tab selection survives tab-content unmounting.
- Updated README, Architecture and Development documentation. No file under `client/src/shared/components/ui/` was changed.
- TypeScript syntax parsing, import-reference checks and `git diff --check` passed. Full lint, type-check, test execution, filename validation and build remain pending because frontend dependencies and pnpm are unavailable in this environment.

Acceptance criteria:

- File selection, invalid file, read failure, clear, and stale asynchronous read cases are covered by focused component tests.
- URL search is authoritative and the stored preference is only the initial fallback; tab content can unmount without losing deep-linkable state.
- Existing deletion, download, catalogue retry and navigation behavior is preserved by keeping those actions at their owning component boundaries.

### Phase 4 — Variant management

**Status: Implemented in the current patch; full project checks pending.**

1. Extract `useVariantActivationDraft` from `components/panel-for-variant-management.tsx`.
2. Move staged activation state derivation, activation counts, changed-update derivation, individual/bulk staging, discard, and saved-catalogue synchronization into the hook.
3. Keep `PanelForVariantManagement` focused on the mutation lifecycle, error display, table composition, and sticky save/discard actions.
4. Simplify `TableOfVariants` configuration: move stable origin/status filter options into the feature table, derive the status filter from management-only inclusion controls, replace the post-table render callback with a static `footer` slot, and replace the bespoke table-actions render callback with a focused filtered-activation callback.
5. Preserve the workspace provider above tab content so staged activation and workspace-view state survive Prototype Overview/Variants tab unmounting.

Implemented:

- Added `features/variants/hooks/use-variant-activation-draft.ts`. It derives the staged activation map from the prototype-scoped workspace provider, decorates table variants, derives included/hidden counts and only-changed update requests, and exposes individual/bulk changes, discard, and saved-catalogue synchronization.
- `WorkspaceOfVariants` now owns one draft hook instance and passes its model to `PanelForVariantManagement`. The provider remains in the Prototype parent route, above the nested tab content, so draft state survives tab switches and remounts.
- `PanelForVariantManagement` no longer owns activation-map state, derived counts, bulk-update loops, or update-list calculations. It retains only mutation handling, error presentation, and sticky actions. Failed saves do not call the saved-catalogue synchronizer, so the staged draft remains intact.
- `TableOfVariants` now owns its stable origin/status filter choices. The inclusion column determines whether the management-only status filter is shown. Bulk include/hide buttons are composed internally from `onBulkActivationChange` and receive the filtered row set from TanStack Table; they are disabled when no filtered variants are available or the activation column is pending.
- Replaced `renderActionsOfTable` with the focused `onBulkActivationChange` callback. Replaced `renderAfterTable` with a static `footer` node. Retained `renderResults` because the Included table has a distinct count summary, and retained `actionsOfSection` for the management count badges.
- Removed now-redundant filter-option and label props from `TableOfVariants` and its two consumers.
- Added hook tests for initial counts, single changes, filtered bulk changes, discard, saved-catalogue synchronization, and staged-draft persistence when workspace content unmounts and remounts.
- Kept `client/src/shared/components/ui/` unchanged.

Exit checks:

- Draft edits survive workspace content unmount/remount because activation state remains in the provider above the prototype tab outlet.
- Bulk actions receive the complete filtered row set (not just the current page) and modify only those variants.
- Discard clears staged changes and returns the workspace to Included, falling back to the current catalogue activation state.
- A successful save installs the saved catalogue activation state as the new baseline and returns to Included. A failed save leaves the staged map untouched and keeps the panel error visible.
- TypeScript/TSX syntax parsing and `git diff --check` pass. Full lint, type-check, hook test execution, filename checks and production build remain pending because pnpm and frontend dependencies are unavailable in this environment.

### Phase 5 — Simulation decomposition

**Status: Approved; not started.**

1. Keep page-level unavailable-agent rendering outside `FormOfSimulation`; the route loader owns required compatible-agent discovery and route pending/error handling.
2. Extract selected-agent inspection state and derivation into `useAgentConfigurationsForAssignments`.
3. Keep the form responsible for form state, field composition, validation, mutation submission and success navigation.
4. Extract a simulation queue view-model hook for queue queries, active simulation, progress, worker utilization, and error precedence.
5. Extract simulation detail orchestration into a focused hook for summary/trial queries, polling, lifecycle mutations and final refresh behavior.
6. Review unconditional one-second global queue polling while idle. Any change must preserve timely updates when simulations are added or advanced by another window/process.
7. Keep the player-assignment fieldset components cohesive; do not fragment them into components without independent semantic responsibility.

Acceptance criteria:

- Agent selection and per-agent inspection stay synchronized by player position.
- Empty agent selection does not trigger unnecessary inspection queries.
- Queue worker utilization and active simulation remain accurate.
- Pause/resume/stop/force-stop/cancel behavior and trial history refresh semantics do not change.
- Polling changes are covered by query tests and integration tests.

### Phase 6 — Integration tests and final polish

**Status: Approved; not started.**

1. Add integration tests around prototype file selection and detail-tab persistence.
2. Add Variant workspace tests for draft edits, bulk operations, save, failure and discard.
3. Add Simulation form tests for agent discovery, inspection, defaults, validation and submission.
4. Add Simulation queue/detail tests for worker utilization, polling, lifecycle transitions and final refresh.
5. Add route tests for missing entities, invalid parent/child relationships and retry.
6. Add Settings tests for theme persistence, system-theme synchronization and cross-tab updates.
7. Review accessibility and semantic HTML after component extraction.
8. Review the repeated table composition in `TableOfSimulationsForVariant` (toolbar, sorting, results, responsive rows and pagination) and identify a small collection-table composition only if it can be shared without turning `DataTableOfEntities` into a render-prop-heavy framework.
9. Add Tailwind `@utility` definitions only for stable, cohesive visual recipes used across unrelated components. Do not create utilities for ordinary Tailwind primitives such as `min-w-0`, `w-full`, or `flex-col`.
10. Keep the existing independent table skeleton components; do not force loading skeletons into the fully interactive table through a broad `isLoading` flag.
11. Keep `ProviderForTheme` and `useNavigationAvailability` intact unless extraction is supported by independent testable behavior. Small pure theme-resolution and editable-target functions may be extracted and tested without decomposing the provider itself.
12. Run the full frontend checks, tests, filename validation and production build.

Acceptance criteria:

- New tests cover behavior at the feature or route boundary, not implementation trivia.
- Existing tests continue to pass.
- No generated files or `shared/components/ui/` primitives are changed as incidental refactoring.
- The frontend production build succeeds.
- Any shared collection-table composition has a small, explicit API and does not make the entity table generic over unrelated view behavior.

## Progress log

### Already present at the first audited baseline

These changes were already present when the approved refactoring roadmap was adopted; they are recorded here to preserve the incremental history, not attributed to Phase 1:

- Entity create/edit forms use the shared `FieldGroup` layout and semantic feature fieldsets.
- The shared TanStack Form component is exposed as `form.PageForEntityForm`, and entity form subtitles are optional.
- Simulation creation uses route-level agent discovery loading and a Suspense query rather than rendering a duplicate loading form.
- Simulation player assignments are split into feature-local definitions, player-assignment, agent selector and agent-limit components.
- Each Player X assignment is a semantic `FieldSet` with `FieldLegend`.
- Simulation details display the four per-player limit overrides and identify unspecified values as defaults.
- Simulation lifecycle UI exposes Stop and only offers Force stop during the stopping transition; the backend cancellation operation remains available for force-stop and deletion workflows.

### Phase 1 — implemented in this patch

- Removed three confirmed unreferenced non-UI modules: the Overview placeholder, the unused highlighted-code hook, and the unused source-filename validator helper.
- Connected agent-discovery error classification to the Create simulation route error boundary.
- Removed redundant page/section subtitles and relocated useful queue and simulation-immutability explanations into their content sections.
- Removed one unused import.
- Updated README, Architecture and Development documentation to reference this roadmap and describe the current frontend boundaries.
- Verified that no file under `client/src/shared/components/ui/` was modified.
- Syntax and diff checks are run for the patch; full project lint, type-check, tests, filename checks, and build remain pending because the project dependency toolchain is not installed in this environment.

### Phase 2 — implemented in this patch

- Generalized shared entity-form submission to accept any result type and receive its user-facing record label through `getNameOfRecord`.
- Made server-field-error extraction optional and removed simulation no-op callbacks.
- Simplified Variant annotation submission to operate directly on `DtoOfVariant`; unnamed variants use `labelOfVariant` in feedback.
- Changed `loadEntityOfRoute` to return the loaded entity data and reused that return value for variant/simulation relationship checks.
- Kept Project and Prototype parent loaders' null loader-data behavior explicit.
- Reused `useContextOfVariant` on the Variant edit route.
- Added focused regression tests for generic/unnamed form result labels and returned route entity data, including cache population.
- `client/src/shared/components/ui/` remains untouched.
- TypeScript syntax parsing and `git diff --check` passed. Full type-check, lint, focused test execution, filename checks and build remain pending because frontend dependencies and pnpm are unavailable in this environment.

### Phase 3 — implemented in this patch

- Extracted the Ludii `.lud` file input/read/clear UI into a feature-local `FieldForLudiiDescriptionFile` component and added focused tests for successful reads, unsupported extensions, failures, clear, and stale completion after unmount.
- Moved prototype tab preference persistence from `shared/lib/` into `features/prototypes/preferences/` and introduced `usePrototypeTabPreference` for URL/local-storage synchronization.
- Made the URL search parameter authoritative. The last-selected tab stored in local storage is used only to initialize the route when the URL does not contain a tab; successful route state changes update the preference.
- Decomposed the prototype detail page into overview, Ludii description and variants content components. Source download belongs to the Ludii-description section; catalogue query/retry/loading/error presentation belongs to the variants content.
- Kept catalogue fetching disabled while the Variants tab is inactive, retaining the previous lazy-query behavior.
- Updated README, Architecture and Development documentation. `client/src/shared/components/ui/` remains untouched.
- TypeScript syntax parsing, local import checks and `git diff --check` passed. Full lint, type-check, tests, filename validation and production build remain pending because the frontend dependency toolchain is unavailable in this environment.
- Follow-up lint/design refinement: removed both `useState` and `useEffect` from `usePrototypeTabPreference`. The selected tab is derived directly from the URL or stored preference, and local storage is updated in the tab-change event handler. Added regression coverage for URL precedence, stored fallback, and unsupported tab values.

### Phase 4 — implemented in this patch

- Extracted `useVariantActivationDraft` into `features/variants/hooks/`; the hook now derives staged variants, counts, changed updates, individual/bulk edits, discard, and successful-save synchronization from the existing prototype-scoped workspace provider.
- `WorkspaceOfVariants` composes the hook with Included/Manage tabs. The provider remains above route tab content, preserving draft and view state when the Prototype Overview/Variants content unmounts.
- Simplified `PanelForVariantManagement` to mutation lifecycle, error feedback, table configuration, and sticky save/discard actions. A rejected save does not replace or clear staged state.
- Simplified `TableOfVariants`: stable origin/status choices are internal, status filtering follows the inclusion-control column, filtered bulk include/hide behavior is a focused callback, and the former render-after-table callback is now a static footer slot. The custom Included results renderer remains because it reports included/hidden/generated counts.
- Added tests for initial derivation, individual updates, filtered bulk updates, discard, save synchronization, and persistence across workspace-content unmount/remount.
- Updated README, Architecture and Development documentation. No file under `client/src/shared/components/ui/` was changed.
- TypeScript/TSX syntax parsing and `git diff --check` passed. Full lint, type-check, tests, filename validation and production build remain pending because pnpm and frontend dependencies are unavailable in this environment.

## How to maintain this document

- Update the relevant phase status and progress log whenever a patch completes a meaningful step.
- Keep unimplemented work under its approved phase; do not mark a phase complete because part of it was implemented.
- Record deviations and reasons, particularly when an item is intentionally deferred or a protected boundary prevents a proposed cleanup.
- Update `README.md`, `docs/architecture.md`, and `docs/development.md` when a completed phase materially changes current architecture or development conventions.
