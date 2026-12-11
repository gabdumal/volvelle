# Frontend Layer Inspection and Refactoring

## Purpose and scope

This document records the inspection process and incremental refactoring work for the frontend layer, with an emphasis on readability, separation of concerns, and consistent rendering conventions.

The work is intentionally incremental. Each step should improve a shared abstraction or a clearly bounded group of components without turning the inspection into a broad rewrite. The simulation execution, lifecycle, notifications, and settings migration is tracked separately in `simulation-execution-and-notifications-migration-plan.md`; that plan is frozen during this frontend work and must not be changed as part of these refactors.

## Status review — 2026-12-11

The page abstraction (Step 1) and mutually exclusive query-state rendering (Priority 1) are complete. The remaining opportunities below were rechecked against the current Option–Item frontend rather than carried forward mechanically from the original inspection.

## Inspection process

For each candidate pattern:

1. Read the component and the abstractions it composes, then trace all callers before changing a shared API.
2. Search the frontend for every usage of the abstraction or rendering pattern under review.
3. Separate stable page/section structure from state-dependent content. Prefer one common wrapper around content selected by the state logic when the wrapper is identical in every branch.
4. Use `switch` inside an immediately invoked function expression (IIFE) to express exhaustive matches over discriminated unions and other finite classifications. Use a `never` assignment in the default branch when compile-time exhaustiveness is appropriate.
5. Keep ordered guard clauses for sequential validation or classification logic; do not convert every `if` into a `switch` mechanically.
6. Preserve observable layout behavior during structural refactors. Explain compensating spacing and container relationships near the code that depends on them.
7. Search again for stale imports, symbols, and filenames, then run formatting, lint, type checks, focused tests, and broader checks when available.

## Step 1 — Consolidate the page abstraction

**Status: implemented in this change.**

### Goals

- Use one `Page` component for both standard and centered page content.
- Express page width and content layout as independent CVA variants.
- Remove the wrapper-only `PageWithCenteredContent` component.
- Make the entity-load error renderer's page responsibility explicit and keep its page shell outside the error-classification logic.
- Use an exhaustive `switch` to select the entity-load error content.

### Implementation

`client/src/shared/components/layout/page.tsx` now exposes two independent variants:

| Variant | Values | Responsibility |
| --- | --- | --- |
| `width` | `limited`, `full` | Maximum width of the page content column |
| `contentLayout` | `standard`, `centered` | Arrangement of the page's main content |

The default is `width="full"` and `contentLayout="standard"`, so existing standard pages retain their layout. Centered pages use `<Page contentLayout="centered">`. Pages focused in forms use `<Page width="limited">`.

The centered layout preserves the previous spacing behavior. The `@2xl/page:pb-13` compensation balances the vertical space introduced above the content by the application header and page shell: header height `h-12`, page top padding `pt-2`, content top padding `pt-3`, and page bottom padding `pb-4`. This is retained to avoid an incidental visual change. Reconsidering the overall viewport-centering strategy is a separate future decision, not part of this consolidation.

All consumers were migrated from `PageWithCenteredContent` to `Page contentLayout="centered"`, and the old wrapper file was removed.

The shared entity error renderer was renamed from `ErrorComponentOfEntity` to `PageForEntityLoadError` in `client/src/shared/router/page-for-entity-load-error.tsx`. The name now describes the rendered page rather than its use as a router callback. Its error classification is converted into content by an IIFE `switch`; one centered `Page` wraps the selected content.

### Files included in Step 1

- `client/src/shared/components/layout/page.tsx`
- Removed `client/src/shared/components/layout/page-with-centered-content.tsx`
- Renamed `client/src/shared/router/error-component-of-entity.tsx` to `client/src/shared/router/page-for-entity-load-error.tsx`
- Centered-page consumers migrated in:
  - `client/src/app/router/components/error-route.tsx`
  - `client/src/app/router/components/not-found-route.tsx`
  - `client/src/app/router/components/pending-route.tsx`
  - `client/src/routes/projects/$idOfProject/route.tsx`
  - `client/src/routes/projects/$idOfProject/prototypes/$idOfPrototype/route.tsx`
  - `client/src/routes/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant/route.tsx`
  - `client/src/routes/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant/edit/route.tsx`
  - `client/src/routes/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant/index.tsx`
  - `client/src/routes/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant/simulations/$idOfSimulation/route.tsx`
  - `client/src/routes/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant/simulations/$idOfSimulation/edit/route.tsx`
  - `client/src/routes/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant/simulations/$idOfSimulation/index.tsx`
  - `client/src/routes/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant/simulations/create/route.tsx`
  - `client/src/routes/projects/$idOfProject/prototypes/$idOfPrototype/variants/create/route.tsx`

- Entity-load error page consumers migrated in:
  - `client/src/routes/projects/index.tsx`
  - `client/src/routes/projects/$idOfProject/route.tsx`
  - `client/src/routes/projects/$idOfProject/edit/route.tsx`
  - `client/src/routes/projects/$idOfProject/prototypes/$idOfPrototype/route.tsx`
  - `client/src/routes/projects/$idOfProject/prototypes/$idOfPrototype/edit/route.tsx`
  - `client/src/routes/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant/route.tsx`
  - `client/src/routes/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant/edit/route.tsx`
  - `client/src/routes/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant/simulations/$idOfSimulation/route.tsx`
  - `client/src/routes/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant/simulations/$idOfSimulation/edit/route.tsx`

## Frontend refactoring priorities

The following findings were recorded during the initial inspection and were deliberately excluded from Step 1. Their implementation status is tracked here as the frontend refactoring proceeds.

### Priority 1 — Consolidate mutually exclusive query-state rendering

**Status: implemented in this change.**

**Implementation:**

- `SectionOfPrototypeConfiguration` and `SectionOfWorkspaceOfVariants` now select their content through exhaustive IIFE `switch` expressions. Each keeps one shared `Section` wrapper outside the state match.
- Both workspace components keep refresh warnings inside the `data` case, alongside the retained successfully loaded data. Their `idle` cases explicitly render no content, preserving the previous behavior.
- `SectionOfSimulationSummary` now derives the summary-section content and the optional results section from one exhaustive IIFE `switch`. Its `Section` wrapper is rendered once, while `SectionOfSimulationResults` remains a sibling section and is only present for the `data` state.
- `SectionOfSimulationTrialHistory` was inspected as a nearby reference and left unchanged because it already uses the intended common-wrapper and exhaustive-switch structure.

**Target files:**

- `client/src/routes/projects/$idOfProject/prototypes/$idOfPrototype/-variants/section-of-workspace-of-variants.tsx`
  - `SectionOfWorkspaceOfVariants`
- `client/src/routes/projects/$idOfProject/prototypes/$idOfPrototype/-variants/section-of-prototype-configuration.tsx`
  - `SectionOfPrototypeConfiguration`
- `client/src/routes/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant/simulations/$idOfSimulation/-details/section-of-simulation-summary.tsx`

**Reason:** These components render multiple mutually exclusive states (`loading`, `error`, `data`, and where applicable `idle`) while repeating the same outer section or dispersing state checks across the component. Keep the common wrapper at the top level and derive the state-specific content with an exhaustive IIFE `switch`. Keep refresh warnings attached to the successful-data case because stale data remains renderable alongside a refresh error.

### Priority 2 — Centralize repeated state-derived values

**Current status:** One focused opportunity remains; the original form-error item is obsolete.

**Remaining target:**

- `client/src/routes/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant/index.tsx`

The Variant details page reads `stateOfConfiguration.kind` in multiple parts of the same section to derive Option labels, loading/error feedback, and refresh warnings. Consolidate these state-derived view values in one small local derivation (or a focused IIFE `switch`) while keeping the `Section` wrapper and the fallback description visible when labels are unavailable. Do not force the entire page into a large state switch.

**Closed candidate:**

The old `variants/create/-components/form-of-variant-creation.tsx` target no longer exists. Creation now uses the shared `variants/-shared/form-of-variant.tsx`, where the former repeated `submissionError.kind` classification is no longer present; server field errors are mapped once through `getServerFieldError`. No replacement refactor is needed.

### Priority 3 — Remove repeated route-state page definitions and normalize small finite choices

**Current status:** One small route-rendering duplication remains. The other original candidates do not justify a refactor in their current form.

**Remaining target:**

- `client/src/routes/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant/edit/route.tsx`: `StateOfMissingVariantRoute` already renders the centered missing-Variant page, but `ViewToEditVariant` duplicates that exact page when its loaded Variant is absent. Reuse the helper (or extract a shared renderer accepting the IDs) so the missing state has one page definition. Preserve the same route params and layout.

**Reviewed and intentionally not refactored:**

- `client/src/shared/components/feedback/states/state-of-pending-content.tsx`: it has one presentation; callers decide page centering through the surrounding `Page`. There is no current `empty`/`centered` finite choice in this component, so adding a variant now would create an unused abstraction.
- `client/src/routes/projects/$idOfProject/prototypes/$idOfPrototype/-variants/section-of-prototype-configuration.tsx`: the two-case `origin.kind` ternary is already clear and does not benefit from a `switch`. The Origin Option `selectionMode` is not currently rendered; that is a domain-redesign presentation gap tracked in `volvelle-domain-redesign-plan.md`, not a generic conditional-refactoring task. Once the mode is displayed, choose the simplest exhaustive rendering that improves clarity; do not introduce a switch just to satisfy a convention.

**Reason:** Reuse should remove a real duplicate, and finite-state syntax should make the choices clearer. Do not add props or abstractions for hypothetical states.

## Out of scope for this frontend pass

- Changes to the frozen simulation execution/lifecycle/notifications/settings migration plan.
- Changes to Rust, Kotlin, persistence, Tauri events, or simulation worker behavior.
- A broad rewrite of all frontend conditionals.
- A new architecture-boundary enforcement tool or a blanket rule that every conditional must become a `switch`.

## Progress tracking

- [x] Step 1 — Consolidate the `Page` abstraction and entity-load error page.
- [x] Priority 1 — Consolidate mutually exclusive query-state rendering.
- [ ] Priority 2 — Consolidate the remaining repeated configuration-query state derivation in Variant details.
- [x] Priority 2 creation-form candidate — closed; the original duplicate classification no longer exists.
- [ ] Priority 3 — Reuse the missing-Variant page definition in the edit route.
- [x] Priority 3 pending-state and `origin.kind` candidates — reviewed; no refactor is justified.
- [x] Priority 3 `selectionMode` candidate — moved to the domain-redesign UI gap; implement as part of Origin configuration presentation, not as a standalone switch cleanup.
