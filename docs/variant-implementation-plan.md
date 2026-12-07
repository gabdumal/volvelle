# Variant Frontend Integration and Creation UX Plan

**Status:** Updated against the supplied `volvelle(20261207-011834).zip` archive on 2026-12-06. Phases 1 and 2 have been implemented in the working tree. The TypeScript binding files were aligned manually with the authoritative Rust types because this environment has no Cargo toolchain; rerunning the generator and executing the repository test/check commands remain verification tasks.

**Scope:** Complete the frontend integration for the inspected Option Category/Item and Origin Definition model, add manual Variant creation, and align creation-success navigation.

## 1. Decisions

### 1.1. Navigate to the new entity's Details page

When a creation operation returns a newly created entity and that entity has a Details route, navigate directly to that Details page. This gives immediate confirmation of what was created and lets the user continue from the entity's canonical workspace.

Current application flows:

- **Project creation:** currently navigates back to `/projects`. Change it to navigate to the new Project's Details route.
- **Prototype creation:** already navigates to the new Prototype's Details route; keep this behavior.
- **Simulation creation:** already navigates to the new Simulation's Details route; keep this behavior.
- **Variant creation:** when a new Variant is created, navigate to that Variant's Details route.

This is the default for the current single-entity creation forms. A future bulk-entry workflow may reasonably return to a collection so the user can create several records consecutively, but that is not the behavior of the current forms.

### 1.2. An equivalent existing Variant is an informational outcome, not an error

The backend create operation is intentionally idempotent for equivalent complete configurations. It returns the existing Variant and indicates reuse with `alreadyExisted: true`; it does not need to turn this case into a backend error or reject the request.

The frontend must distinguish this outcome from creation of a new Variant:

- `alreadyExisted === false`: invalidate/synchronize the Variant catalogue as appropriate, then navigate directly to the newly created Variant's Details page.
- `alreadyExisted === true`: show an informational **Dialog** explaining that a Variant with this configuration already exists. Do not silently treat it as an ordinary creation success and do not navigate away automatically.

The Dialog should provide:

- **Primary action — “View existing Variant”:** navigate to the returned Variant's Details page.
- **Secondary action — “Return to form”:** close the Dialog and leave the form and its selected options intact, so the user can change the configuration or cancel.

Use the application's regular Dialog primitive rather than an error state. This is not a failed operation: the requested configuration is already represented by a valid Variant. The Dialog is user feedback and an explicit navigation choice.

The existing Variant must be the one returned by the backend; do not attempt to find it again from the frontend catalogue. The request's name, notes, and activation value are not applied to a reused Variant, so the UI must not suggest that those submitted values updated the existing record.

### 1.3. No backend change is currently planned

The current Rust implementation already provides the necessary contract and behavior:

- `create_variant` returns `DtoOfVariantCreation`.
- `DtoOfVariantCreation` contains `variant` and `already_existed`.
- An equivalent existing configuration is reused without compiling it again.
- Origin attributions are reconciled from the complete set of matching persisted Origin Definitions.

Do not add a duplicate-configuration error code or change the command to fail for this case. Revisit backend code only if frontend contract integration or focused tests reveal a defect in the existing response, uniqueness, transactional reuse, or attribution reconciliation behavior.

## 2. Work already implemented in the supplied archive

The following items are present in the Rust/backend implementation and are considered complete for this plan:

- [x] Prototype inspection and persistence of Option Categories, Option Items, and Origin Definitions.
- [x] Declarative Origin Definition support for Default Game and named Rulesets, including variation constraints.
- [x] Automatic materialization of only the Default Game and each Ruleset's base configuration, with deduplication and catalogue diagnostics.
- [x] Variant model and DTO support for complete `optionSelections` and zero or more `origins`; there is no `primaryOrigin` in the Rust DTO.
- [x] Catalogue DTO includes inspection information, Variants, diagnostics, and automatic-base-configuration counts.
- [x] Rust `create_variant` command and creation DTO (`variant` plus `alreadyExisted`).
- [x] Backend validation of complete Option Category/Item selections and compilation as the final validity check for a new configuration.
- [x] Backend reuse of equivalent Variants without another compilation, followed by reconciliation of all matching Origin attributions.
- [x] Existing Project, Prototype, Variant, and Simulation Details routes.
- [x] Prototype and Simulation creation already navigate to their newly created Details pages.

The following frontend portions remain outside the completed phases:

- [x] Generated TypeScript Variant command contract aligned with `createVariant`, the new DTOs, Option Selections, Origin Definitions, and automatic base configuration counters. **Pending verification:** rerun Tauri Specta's generator on a machine with Cargo and inspect any generator-specific differences.
- [x] Variant Zod schemas, API create method, create mutation, and catalogue invalidation aligned with the new model.
- [x] Development fixtures, mock catalogue, duplicate-create behavior, and scenario coverage aligned with the new model.
- [ ] There is no manual Variant creation route/form.
- [ ] The Prototype Variant workspace still needs its inspection/reference panels and automatic materialization summary.
- [ ] Variant Details still needs the selected Option Items presented by category; the obsolete Primary Origin display has been removed and zero Origins are now shown explicitly.
- [ ] Project creation still navigates to the Projects collection instead of the new Project's Details page.

## 3. Implementation plan

### Phase 1 — Regenerate and align the TypeScript API contract

**Files/areas:** `client/src/shared/api/generated/variants/`, `client/src/features/variants/data-access/`, Rust binding-export tests.

- [ ] Run the binding generator from the authoritative Rust declarations on a Rust-enabled machine and inspect the generated diff:

  ```sh
  cd client
  cargo run --manifest-path src-tauri/Cargo.toml --bin export_bindings
  ```

  The generated Variant TypeScript files have been manually aligned to the inspected Rust declarations in this implementation environment because `cargo` is unavailable here.
- [x] Align the API export with `createVariant` and the new DTOs/types, including `DtoOfVariantCreation`, `InspectionOfPrototype`, `OptionSelection`, and the Origin Definition types.
- [x] Ensure the generated Variant DTO contract has `optionSelections` and zero or more `origins`, with no `primaryOrigin` or Cartesian-combination Origin variant.
- [x] Ensure the catalogue DTO has `inspection` and automatic base configuration counters rather than previous candidate counters.
- [x] Extend the Rust binding contract test to protect `createVariant`, its request/result types, and the new error constants.
- [x] Update `schemas-of-variant.ts` and its tests for inspection, Option Categories/Items, Option Selections, zero/multiple Origins, catalogue diagnostics, and automatic base configuration counts.
- [x] Add validation for the create request and `DtoOfVariantCreation` response.
- [x] Add `apiOfVariant.create` calling `commands.createVariant`.
- [x] Test that the API validates and preserves both newly-created and reused results from `createVariant`.
- [x] Add a create mutation that invalidates the Variant catalogue after both newly-created and reused outcomes.

**Exit condition:** Contract, schema, API, and mutation changes are implemented. TypeScript type-checking, tests, and regeneration verification remain pending because the environment lacks Cargo, pnpm dependencies, and network access to install them.

### Phase 2 — Update development fixtures and mocks

**Files/areas:** `client/src/features/variants/development/` and related scenario definitions.

- [x] Replace old `primaryOrigin`, Cartesian Origin, index-based Origin, and candidate-counter fixture fields.
- [x] Provide a realistic Adugo mock catalogue inspection with its Option Category/Items and Default Game Origin Definition. Adugo has no named rulesets, so its alternative configuration has `origins: []`.
- [x] Represent Variants with no matching Origin using `origins: []`; the scenario catalogue also demonstrates multiple Origins.
- [x] Implement mock creation with complete-selection validation, duplicate configuration detection, and the same `{ variant, alreadyExisted }` result semantics as Rust.
- [x] Test new creation, duplicate reuse, invalid selections, annotation validation, and activation updates in the Variant mock.
- [x] Ensure reuse returns the existing Variant, reconciles its Origins, and does not overwrite its annotations or activation state.
- [x] Update development scenarios to cover multiple categories and choices, multiple/zero Origins, and an empty Variant catalogue where all automatic base configurations failed while inspection remained available.
- [x] Update Variant Origin utilities and their existing UI/test consumers to use Origin Definition `displayName`, support unmatched Variants, and remove the Primary Origin/Cartesian assumptions.

**Exit condition:** Mock-mode creation and catalogue views follow the current backend contract, including duplicate reuse. Automated execution is pending dependency/toolchain availability.

### Phase 3 — Implement the manual Variant creation workflow

**Route:** `/projects/$idOfProject/prototypes/$idOfPrototype/variants/create`

- [ ] Add the dedicated creation route. Keep it as a page rather than a Dialog because a Prototype can expose many Option Categories.
- [ ] Build one selector for each `catalogue.inspection.categoriesOfOptions` category, populated by that category's Option Items.
- [ ] Initialize selections from the Default Game Origin Definition's base configuration.
- [ ] Present readable item headings and descriptions using the inspected menu metadata.
- [ ] Store each selection by `idOfOptionCategory` and `idOfOptionItem`, and submit exactly one Item per category.
- [ ] Do not add a Ruleset selector or frontend Cartesian-combination generation. The user selects the actual configuration; the backend identifies matching Origins.
- [ ] Submit the Prototype ID, complete Option Selections, name/notes as specified by the current request contract, and an explicit `isActive` value.
- [ ] On a newly created result, navigate to the returned Variant's Details page.
- [ ] On an already-existing result, show the informational Dialog described in Decision 1.2. Its primary action navigates to the returned existing Variant; its secondary action returns to the intact form.
- [ ] On compilation/validation failure, show a form-level diagnostic and preserve the user's selections. Do not create or display a Variant for a failed compilation.
- [ ] Ensure the form does not imply that submitted name, notes, or activation values changed an existing Variant when the backend returns a reuse result.

**Exit condition:** Both new and duplicate configurations have distinct, tested user experiences, and compilation failures preserve the form state.

### Phase 4 — Update the Prototype Variant catalogue/workspace

**Files/areas:** `client/src/routes/projects/$idOfProject/prototypes/$idOfPrototype/-variants/` and related Variant feature utilities.

- [ ] Add a Create Variant action that opens the new creation route.
- [ ] Present a read-only configuration reference for the inspected Option Categories and Items, and Origin Definitions.
- [ ] Replace old candidate counters with attempted/successful/failed automatic base configuration counts.
- [ ] Preserve the existing Variant table/workspace, search, filtering, pagination, and activation management where their semantics remain valid.
- [ ] Remove Primary Origin and Cartesian-combination filter assumptions; display zero or more named Origins.
- [ ] Update empty states: an empty Variant collection does not mean Prototype inspection failed. Offer manual creation and retain automatic materialization diagnostics.

**Exit condition:** The Prototype Variants tab reflects the inspection model and remains useful when no automatic Variant was compiled.

### Phase 5 — Update Variant Details and shared Variant presentation

**Files/areas:** `client/src/features/variants/model/`, Variant route details, columns, badges, and utilities.

- [ ] Remove Primary Origin presentation and support zero or multiple matching Origins.
- [ ] Display selected Option Items by category using `optionSelections` and the catalogue inspection where useful.
- [ ] Use Origin Definition names from their persisted `displayName` rather than old indexes/headings.
- [ ] Remove obsolete Cartesian-combination filters/utilities and update related tests.
- [ ] Preserve existing annotation editing, activation behavior, and simulation navigation.

**Exit condition:** Variant Details and collection presentation describe the actual compiled configuration and its complete Origin attribution set.

### Phase 6 — Align creation navigation and documentation

- [ ] Change Project creation success handling in `client/src/routes/projects/create/route.tsx` to navigate to `/projects/$idOfProject` using the returned Project ID.
- [ ] Keep Prototype and Simulation creation success navigation unchanged; they already navigate to the created entity's Details page.
- [ ] Add the Variant creation route to the route table in `docs/architecture.md` and document its created-versus-reused navigation behavior where appropriate.
- [ ] Update architecture documentation that still describes the old frontend Variant model, if any such descriptions remain after implementation.

**Exit condition:** Current creation flows consistently open entity Details pages when a new entity is created, and the route documentation matches the implementation.

### Phase 7 — Tests and verification

- [x] Add schema tests for inspection, Option Selections, zero/multiple Origins, catalogue diagnostics/counters, and the creation response.
- [x] Add API tests for `createVariant` and preservation of both new and reused response outcomes.
- [x] Add mock tests for duplicate reuse, invalid selections, annotations, and activation.
- [x] Add scenario tests for multiple categories/choices, zero/multiple Origins, and failed automatic materialization with inspection retained.
- [ ] Add/extend mutation tests for catalogue invalidation after both new and reused outcomes.
- [ ] Run backend-focused regression tests, if needed, for duplicate reuse, no recompilation, annotation/activation preservation, and full Origin reconciliation.
- [ ] Form tests: default selections, changing choices, complete submission, compilation failures retaining selections, and active-state default.
- [ ] Duplicate Dialog tests: clear explanation, “View existing Variant” navigation to the returned Variant, and “Return to form” closing without losing selections.
- [ ] Route tests: newly created Variant navigates to Details; duplicate Variant does not navigate until the user chooses the Dialog action; Project creation navigates to its Details page.
- [ ] Add workspace/Details tests for empty catalogues, automatic diagnostics, zero/multiple Origins, selected options, and existing activation/edit behavior.
- [ ] Execute the frontend checks, tests, and build, plus Rust binding tests after regenerating bindings. Execution was not possible in the current environment (Cargo is missing; pnpm could not be downloaded because network access is unavailable).

## 4. Remaining product decision

- [ ] **Default activation for manually created Variants:** the create request requires an explicit `isActive`. The previous recommendation was `true`, matching automatically materialized base Variants, but this has not been settled. Preserve this as an explicit product decision until confirmed; do not silently change backend semantics as part of the navigation/Dialog work.

## 5. Constraints to preserve

1. No frontend Cartesian expansion: the form submits one selected Item per category, and backend compilation determines validity.
2. No Ruleset selector: Rulesets are Origin Definitions used for attribution, not a separate creation mode.
3. Origins are attribution, not identity: a Variant may have zero, one, or multiple matching Origins; no Origin is primary.
4. Equivalent complete configurations reuse one Variant. The frontend communicates that reuse explicitly without turning an idempotent backend result into an error.
5. A failed compilation creates no Variant and must not discard the user's in-progress form selections.
