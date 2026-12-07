# Variant Workflow and API Contract Refactoring Plan

**Status:** Updated against `volvelle(20261207-070338).zip` on 2026-12-07. Milestones 0–8 are applied in source. Full Rust/Specta and frontend verification remain pending because the authoring environment lacks the Rust toolchain, pnpm, and installed frontend dependencies; Kotlin verification is attempted through the checked-in Gradle wrapper. Milestones 9–10 remain open.

**Objective:** Complete manual Variant creation and its surrounding UX while refactoring the entire Tauri API contract surface to use operation-oriented request/response types, meaningful noun-first names, and independently scoped reads. This is not a narrow Phase 3–7 continuation. It is a coordinated cross-layer refactor.

**Normative naming and contract rules:** See [API Contract Design and Naming](api-contracts.md). That document is authoritative if this plan's examples and implementation details diverge.

## 1. Approved architectural decisions

### 1.1 DTOs describe API operations, not domain entities

A DTO must exist to carry a request to an API operation or a response from an API operation. Do not create a DTO merely as a transport-shaped copy of `Project`, `Prototype`, `Variant`, or `Simulation`. Use purpose-specific request and response names, and context-specific names for distinct list-item projections. Reuse a type only when its meaning and wire shape genuinely match.

- Requests use `RequestTo<Action><Subject>` (for example, `RequestToCreateVariant`).
- Operation responses use `ResponseOf<Subject><Purpose>` (for example, `ResponseOfVariantCreation`).
- List projections use meaningful noun-first contextual names (for example, `PrototypeInProjectList`).
- Specta `_Serialize` and `_Deserialize` generated names remain untouched.

### 1.2 Independent Prototype/Variant read responsibilities

These operations must have independent commands, response contracts, frontend APIs, query keys, loading/error states, and cache invalidation rules:

1. **Prototype details:** `get_prototype_of_project` returns only basic Prototype information. It must not return Variants, creation requirements, or automatic materialization diagnostics.
2. **Variant list:** `list_variants_of_prototype` returns only the Variants attached to the specified Prototype (`Vec<VariantInPrototypeList>`). It must not return inspection or form requirements.
3. **Variant creation requirements:** `get_requirements_for_variant_creation` returns only the inspected information needed to construct the form (`ResponseOfVariantCreationRequirements`). It must not include existing Variants or Origin Definitions.
4. **Read-only Prototype configuration reference:** `get_configuration_of_prototype` returns Option Categories/Items and Origin Definitions (`ResponseOfPrototypeConfiguration`) for workspace inspection and labels. It is not a creation-preset read; Origin Definitions remain backend attribution rules.

The frontend query identifiers are `prototypes:detail`, `variants:list`, `variants:creation-requirements`, and `variants:prototype-configuration`. Parent IDs are query-key parameters, not part of the query identifier. Do not introduce `prototypes:ofProject`, `variants:ofPrototype`, `DtoOfPrototypeVariants`, `DtoOfProjectPrototypes`, or a collection/catalogue wrapper.

### 1.3 Automatic materialization is a separate concern

Initial automatic base-Variant materialization is neither Variant identity nor Variant creation requirements. Its counts and diagnostics have an independently scoped response, `ResponseOfAutomaticVariantMaterialization`, retrieved by `get_automatic_variant_materialization_of_prototype` for the workspace summary. Do not put these fields on Prototype details, Variant list items, or creation requirements.

### 1.4 Variant creation and duplicate reuse

The backend create operation remains idempotent for equivalent complete configurations. It returns the resulting Variant and `alreadyExisted` in `ResponseOfVariantCreation`.

- Newly created Variant: invalidate the Variant list and navigate to its Details page.
- Existing equivalent Variant: show an informational Dialog. Its primary action opens the returned Variant's Details page; its secondary action closes the Dialog and preserves form selections.
- Do not turn reuse into a backend error or search for the existing Variant again in the frontend.
- Reuse must not imply that submitted annotations or activation were applied to the existing record.
- Compilation failure creates no Variant and preserves form state.

### 1.5 Other approved decisions

- No frontend Cartesian expansion and no Ruleset selector.
- Select exactly one Option Item per Option Category; backend validation and Ludii compilation remain authoritative.
- Origins are attribution, not identity. A Variant may have zero, one, or multiple matching Origin Definitions; there is no primary Origin.
- Origin Definitions and inspection are Prototype-owned and survive Variant deletion.
- Creation forms navigate to the created entity's Details page when a Details route exists. Project creation still needs this adjustment; Prototype and Simulation already do so.
- Never disable or weaken lint, formatting, type-check, or filename checks without the user's direct approval. See `AGENTS.md` and `docs/development.md`.

## 2. Baseline work already present

The following behavior is present in the supplied snapshot. Preserve it while refactoring; do not mistake it for completion of the new API architecture.

### Backend/domain work already present

- [x] Prototype inspection persists Option Categories, Option Items, and Origin Definitions without compiling every possible configuration.
- [x] Only the Default Game configuration and each Ruleset base configuration are automatically materialized, with deduplication.
- [x] Variants store complete Option Selections and support zero or more Origin attributions; there is no primary Origin.
- [x] Equivalent configurations are reused without recompilation and Origin attributions are reconciled against all matching definitions.
- [x] `create_variant` returns a Variant and an `already_existed` outcome.
- [x] Compilation failures do not invalidate Prototype inspection or persist a Variant.

### Earlier frontend integration already present (must be adapted)

- [x] The supplied snapshot contains generated Variant bindings for the newer Rust operation contracts; the authoritative Specta exporter still needs to be run and verified.
- [x] Variant Zod schemas, API create adapter, mutation, fixtures, mocks, and development scenarios were updated for Option Selections, Origins, and duplicate reuse.
- [x] Mock tests and scenario definitions cover duplicate reuse, invalid selections, multiple/zero Origins, and failed automatic base materialization.
- [x] The previous `DtoOfVariantCatalogue`/`variants:catalogue` integration is not accepted as the final contract; the frontend API, schema, query, route, and mock paths are split.
- [ ] Earlier type/lint fixes and naming changes must be revalidated after the cross-codebase contract refactor. Do not add suppressions.

## 3. Implementation milestones

The milestones are ordered to establish the API architecture before building further UI. Each milestone includes backend, frontend, tests, and documentation changes as appropriate.

### Milestone 0 — Repository-wide API contract inventory and migration map

**Status: Complete**

**Purpose:** Establish the complete scope before renaming public command contracts.

**Completed artifact:** [API Contract Inventory and Migration Map](api-contract-inventory.md). It records all 29 Tauri commands, current and proposed request/response contracts, frontend consumers, query identifiers, Kotlin JSON-RPC boundaries, and the persisted SQL schema/migration inventory. No application code or SQL was changed in this milestone.

- [x] Inventory every Tauri command in all feature and shared/integration command modules (the supplied snapshot exposes Projects, Prototypes, Variants, and Simulations command families; no Settings Tauri command module is present).
- [x] For every command, record its operation, request shape, response shape, current Rust type, generated TypeScript type, frontend API adapter, Zod schema, query/mutation, fixture/mock, and tests.
- [x] Identify entity-mirror DTOs (`DtoOfProject`, `DtoOfPrototype`, `DtoOfVariant`, `DtoOfSimulation`), vague summary DTOs, list projections, and composite response DTOs.
- [x] Inventory query identifiers and query keys. Identify names that encode relationships instead of operations.
- [x] Audit Kotlin JSON-RPC request/response types separately. Apply the policy only where those types are genuinely API-operation contracts; do not rename Ludii/library transport types mechanically.
- [x] Identify all persisted data and database structures currently called catalogue, distinguishing real persisted materialization diagnostics from an invented collection/domain concept.
- [x] Produce an explicit old-name → new-contract mapping before editing command signatures.

**Exit condition:** **Met.** A reviewed contract inventory covers all API boundaries and every planned rename/split has a stated reason and consumer impact. The SQL preference is recorded in the inventory: if a real schema change is needed, replace the migration history with a fresh baseline; do not reset migrations for API-only refactoring.

### Milestone 1 — Establish operation-oriented contracts across Rust/Tauri

**Purpose:** Replace entity-centric and ambiguous DTO names at the authoritative API boundary.

**Implementation status: Applied; toolchain validation pending.** The Rust/Tauri command signatures now use operation-oriented requests and responses and contextual list projections. This is deliberately limited to the Tauri contract layer; generated TypeScript is deferred to Milestone 3 and frontend adapters/schemas are deferred to Milestones 3–5.

- [x] Rename Project requests to `RequestToCreateProject` and `RequestToUpdateProject`; use `ResponseOfProjectDetails` for create/get/update and `ProjectListItem` for list results.
- [x] Rename Prototype requests to `RequestToCreatePrototype` and `RequestToUpdatePrototype`; use `ResponseOfPrototypeCreation`, `ResponseOfPrototypeDetails`, and `PrototypeInProjectList` for their respective operation results.
- [x] Rename Variant annotation and batch-activation requests to `RequestToUpdateVariantAnnotations` and `RequestToUpdateVariantActivations`, with `VariantActivationUpdate` entries; use `ResponseOfVariantCreation`, `ResponseOfVariantUpdate`, and `VariantInPrototypeList` for the respective operation results and list projection.
- [x] Give the existing composite Variant workspace response the transitional name `ResponseOfPrototypeVariantWorkspace`; rename automatic materialization diagnostics to `DiagnosticOfAutomaticVariantMaterialization`. The composite read remains for Milestone 2 to split.
- [x] Give Simulation creation, details, update, and lifecycle results their operation-specific names; introduce `SimulationInVariantList`, `SimulationInQueue`, `ResponseOfSimulationQueueStatus`, `ResponseOfSimulationSummary`, `PlayerStatisticsInSimulationSummary`, and `TrialInSimulationList`.
- [x] Remove Tauri-owned generic `DtoOf...` entity-mirror types. Preserve domain model types and Ludii integration transport projections.
- [x] Update Rust command signatures, conversion implementations, Specta binding contract assertions, and Rust call sites.
- [x] Keep SQL schema and migration files unchanged; no persistence change was identified.
- [ ] Run `cargo fmt --all`, `cargo check`, Clippy, and Rust tests. These could not be run in the authoring environment because `cargo`, `rustc`, and `rustfmt` are not installed.

**Exit condition:** Contract implementation is applied. The compile/test portion of the exit condition remains open until the Rust checks pass in an environment with the repository's stable Rust toolchain. Specta-generated TypeScript and frontend migration are subsequent milestones, not omitted M1 work.

### Milestone 2 — Split Prototype and Variant read operations

**Status: Implemented in Rust/Tauri; toolchain validation pending.**

**Purpose:** Remove the combined catalogue response and enforce the three approved responsibilities.

- [x] Replace `get_catalogue_of_prototype` with `list_variants_of_prototype`, returning only `Vec<VariantInPrototypeList>`.
- [x] Add `get_requirements_for_variant_creation`, returning `ResponseOfVariantCreationRequirements` with game metadata, default options, and Option Categories/Items only.
- [x] Keep `get_prototype_of_project` limited to basic Prototype details (`ResponseOfPrototypeDetails`).
- [x] Extract automatic materialization counts and diagnostics into `ResponseOfAutomaticVariantMaterialization` and `get_automatic_variant_materialization_of_prototype`.
- [x] Exclude Origin Definitions from creation requirements. They remain backend attribution rules, not form presets; add a separate read-only configuration operation only if a concrete workspace presentation need is established.
- [x] Split persistence/read-model assembly: inspection requirements, Variant list, and automatic materialization results are loaded by separate persistence operations. Variant creation and annotation updates no longer depend on a composite aggregate read.
- [x] Remove the `variants/catalogue` implementation module and rename generation/materialization types, functions, and errors to automatic-materialization terminology.
- [x] Retain diagnostics for failed automatic base configurations even when zero Variants were compiled.
- [x] Change Variant activation updates to return `()`; the frontend must independently invalidate/refetch the Variant list.
- [x] Add response-shape tests and a backend persistence/operation test covering independent reads, Prototype scoping, successful and failed automatic materialization, and missing inspection.
- [x] Repair the Milestone 1 Clippy compile failure by aligning generator and persistence imports with the renamed `DiagnosticOfAutomaticVariantMaterialization` and `SeverityOfAutomaticVariantMaterializationDiagnostic` types.
- [x] Update command registration, Specta binding assertions, API contract docs, and the migration inventory.
- [x] Keep SQL tables and migrations unchanged; no schema change is required for this API/read-model split.
- [ ] Run `cargo fmt --all`, `cargo check`, Clippy, and Rust tests. These remain unverified because the authoring environment has no Rust toolchain.

**Exit condition:** The composite Tauri response and aggregate persistence projection are removed. The three reads and automatic-materialization result are independently addressable and scoped by Prototype. The compile/test portion remains open until the Rust checks pass in an environment with the toolchain.

### Milestone 3 — Align Specta bindings and rebuild frontend schemas

**Purpose:** Make generated TypeScript contracts an exact reflection of Rust.

**Implementation status: Frontend schema refactor applied; binding regeneration and toolchain validation pending.** The supplied repository snapshot already contains the Milestone 1–2 Specta command/type output used by this migration. Those generated files were not hand-edited. The exporter could not be run in the authoring environment because the Rust toolchain is unavailable.

- [ ] Run the repository's documented `export_bindings` command from `client/` after Rust contracts stabilize. The checked-in generated command/type output is already present in the supplied baseline, but reproducibility is not yet verified.
- [x] Preserve Specta `_Serialize` and `_Deserialize` phase names and their different optional/nullability semantics in hand-authored schemas and request boundaries.
- [x] Replace old generated entity-centric type references in hand-authored Projects, Prototypes, Variants, and Simulations code with operation-oriented response types or contextual list-item projections. Ludii agent transport projections remain as designed.
- [x] Rebuild Zod response schemas per operation response/projection, including separate Simulation creation/details/update/lifecycle/list/queue/trial/summary schemas.
- [x] Add contract tests for serialized nullable fields, optional request fields, strict unknown-field rejection for Variant creation, independent Variant read responses, Simulation statuses, and response shapes.
- [x] Retain the Rust/Specta binding assertions for the new Variant commands and operation request/response types.
- [ ] Run the frontend type/lint/test checks and verify a fresh Specta export is clean. The authoring environment has no Rust or pnpm toolchain, so these checks remain unverified.

**Exit condition:** Frontend schemas now correspond to the operation contracts in the supplied generated bindings. Reproducible exporter output and compiler/test verification remain open.

### Milestone 4 — Refactor frontend API adapters, queries, mutations, and cache ownership

**Purpose:** Make frontend data access mirror operation boundaries.

**Implementation status: Applied in source; package/toolchain validation pending.**

- [x] Refactor Projects and Prototypes APIs to use operation-oriented response contracts and contextual list-item projections.
- [x] Implement `apiOfVariant.list(idOfPrototype)` and query `variants:list` with key `['variants', 'list', idOfPrototype]`.
- [x] Implement `apiOfVariant.getCreationRequirements(idOfPrototype)` and query `variants:creation-requirements` with its own key and schema.
- [x] Keep the automatic-materialization API operation separate from the workspace query consumers at this milestone; Milestone 5 adds a separately registered query for development scenario coverage.
- [x] Keep Prototype detail query `prototypes:detail` basic and independent of Variant/requirements queries.
- [x] Refactor Simulation APIs and query identifiers: `simulations:list`, `simulations:detail`, `simulations:summary`, `simulations:trials`, queue status, `simulations:agents`, and `simulations:agent-configurations`.
- [x] Replace relationship-shaped query identifiers such as `simulations:list-of-variant` with resource/operation identifiers; keep parent IDs and normalized agent names only in query-key parameters.
- [x] Define mutation invalidation precisely: Variant create/reuse, activation, and annotation updates invalidate only the affected Prototype's Variant list. Manual Variant changes do not alter automatic materialization counts or immutable creation requirements. None of these mutations invalidates basic Prototype details. Simulation mutations update/invalidate their own detail/list/queue/summary/trial resources as appropriate.
- [x] Update route loaders and context hooks to request the Variant list independently; remove the composite catalogue shortcut.
- [x] Remove stale `catalogue` names from active frontend APIs, schemas, query keys, route consumers, and development query registrations.
- [x] Add query-key contract tests for independent Variant reads and Variant-scoped Simulation lists/Simulation-scoped detail resources.
- [ ] Run frontend type/lint/test/build checks. The required package tooling/dependencies are unavailable in the authoring environment, so compiler/runtime verification remains pending.

**Exit condition:** Frontend API/query/cache source now has independent, typed operations matching the backend. Automated package validation remains open until run in an environment with the repository toolchain.

### Milestone 5 — Refactor development fixtures, mocks, and scenarios

**Purpose:** Make development behavior accurately model the new independent contracts.

**Implementation status: Applied in source; automated validation pending.** The fixture set uses distinct Variant list, creation-requirements, and automatic-materialization responses. The development query registry includes the independent automatic-materialization read so its loading/error/success state can be exercised before the workspace diagnostics panel is introduced.

- [x] Keep Variant list, creation requirements, and automatic materialization results in separate operation fixtures; no composite catalogue fixture remains.
- [x] Keep Prototype detail fixtures limited to basic Prototype information.
- [x] Ensure the mock create operation validates complete selections, reuses equivalent Variants, reconciles all matching Origins, and preserves existing annotations/activation on reuse.
- [x] Keep Project, Prototype, Variant, and Simulation fixtures typed with operation response types and contextual list projections.
- [x] Register `variants:automatic-materialization` with its own key, response type, Zod schema, and independent pending/error/success scenario states.
- [x] Preserve scenarios for an empty Variant list with successful inspection, failed automatic materialization with retained diagnostics, zero/multiple Origins, and multiple selectable Options.
- [x] Keep the Vite production-bundle assertion that rejects development fixtures/scenarios and devtools from production chunks.
- [ ] Run frontend checks and tests, and execute a production build to verify development-only modules remain excluded. Toolchain/dependencies are unavailable in the authoring environment.

**Exit condition:** Every API read used by the workspace has accurate fixtures/mocks, and scenarios independently exercise loading, error, empty, and success states. Automated package verification remains pending.

### Milestone 6 — Implement manual Variant creation using dedicated requirements

**Route:** `/projects/$idOfProject/prototypes/$idOfPrototype/variants/create`

**Implementation status: Applied in source; automated frontend verification pending.** The route loader awaits only the dedicated `variants:creation-requirements` query for form construction. Parent Project and Prototype details are read from their already-matched route context solely for breadcrumbs and stale-context warnings. No Variant-list or automatic-materialization query is loaded by this form route.

- [x] Load only `variants:creation-requirements` for form construction; do not load a Variant list or Prototype detail response as a substitute for requirements.
- [x] Render one selector per Option Category and its selectable Items, ordered by declaration order.
- [x] Initialize selections from the Default Game configuration supplied by requirements.
- [x] Present Option Category headings, Item menu headings/descriptions, and stable Item identities; store selections by category and Item IDs.
- [x] Submit exactly one Item per category. No frontend Cartesian expansion and no Ruleset selector.
- [x] Keep activation default undecided: neither Included nor Hidden is preselected, and the user must explicitly choose the request's `isActive` value.
- [x] On new creation, navigate to the returned Variant Details page.
- [x] On duplicate reuse, show the informational Dialog with “View existing Variant” and “Return to form”; preserve selections and annotations until the user chooses.
- [x] On compilation/validation errors, retain selections and show actionable diagnostics; name/notes field validation is attached to the corresponding field.
- [x] Test defaults, selection replacement, completeness, item/category matching, request shape, successful creation, duplicate reuse, form preservation, and compilation failure feedback. The route is included in the development route-state registry; the existing dedicated requirements query scenarios cover loading and error states.
- [ ] Run frontend checks and tests. The repository's pnpm/Vite Plus tooling and dependencies are unavailable in the authoring environment.

**Exit condition:** Source implementation is complete. Automated frontend checks remain pending until run in an environment with the repository toolchain.

### Milestone 7 — Rebuild the Prototype Variants workspace and Variant Details

**Status: Applied in source; automated verification pending.** The workspace and details now use independent reads and preserve local recovery when one read fails.

- [x] Load the Variant list independently from Prototype details and creation requirements.
- [x] Expose the existing Create Variant route through a workspace action, including when the list is empty or unavailable.
- [x] Present a read-only Option Category/Item and Origin Definition reference through a dedicated Prototype-configuration read; Origins are never selectable presets.
- [x] Load automatic materialization statistics/diagnostics independently and show them separately from the Variant list.
- [x] Make an empty Variant list a valid state. Explain failed automatic base materialization when diagnostics exist, but always allow manual Variant creation.
- [x] Keep Included/Manage views, filtering, pagination, and staged activation where semantics remain valid.
- [x] Display each Variant's selected Option Items by category and zero or more Origin attributions.
- [x] Remove Primary Origin and Cartesian-combination presentation/filter assumptions.
- [x] Preserve annotation editing and simulation navigation.
- [x] Add independent loading/error scenarios for each workspace read and cover empty lists and failed automatic materialization.
- [ ] Run Rust, frontend, and Specta-binding verification when the repository toolchain is available.

**Exit condition:** Source implementation is applied. Workspace and details consume the correct independent operations and no longer depend on a catalogue aggregate; automated verification remains pending.

### Milestone 8 — Complete operation-oriented naming across the whole application

**Purpose:** Ensure this is a codebase-wide convention, not a Variant-only exception.

- [x] Audit all 32 registered Tauri commands across Projects, Prototypes, Variants, and Simulations. Their Rust request/response/list-item contracts and Specta command bindings use the approved operation-oriented names; positional identifier arguments remain positional rather than gaining artificial wrapper requests.
- [x] Review shared API executors, query factories, forms, data-table components, columns, route context, hooks, mutations, error handling, development registries, fixtures, and tests. Shared helpers are generic over operation-specific response types and do not define transport/entity mirror DTOs; no unnecessary renames were introduced.
- [x] Verify operation names, API adapters, Zod response schemas, query identifiers, cache keys, development overrides, and generated command references for every feature family. `simulations:agents` and `simulations:agent-configurations` remain the agent-discovery operations; parent identifiers are query-key parameters.
- [x] Review Kotlin JSON-RPC separately. Rename the top-level `game.inspect` and `game.compile` result contracts to `ResponseOfLudiiGameInspection` and `ResponseOfLudiiGameCompilation` on both Kotlin and Rust sides. Preserve method names, JSON field names, nested Ludii transport payloads, and the agent-discovery projections surfaced through generated Tauri bindings.
- [x] Search the repository for `DtoOf`, `Catalogue`, `Summary`, retired command names, and obsolete query identifiers. Reviewed matches are documented: remaining `DtoOf...` symbols are integration/nested transport payloads or historical negative assertions; `Summary` names describe real simulation results/domain calculations; catalogue references are historical documentation or the distinct development scenario catalogue.
- [x] Confirm there are no active compatibility aliases for the retired Volvelle entity-mirror contracts.
- [x] Preserve lint, format, type-check, and filename enforcement; no suppressions or configuration changes were added.
- [x] Clarify the raw Ludii Origin Definition inspection payload names at the Kotlin/Rust boundary, remove the Rust import alias, and map explicitly into Volvelle domain types without changing JSON field names.
- [x] Remove the duplicate hand-authored Prototype-configuration TypeScript model; use Specta’s `ResponseOfPrototypeConfiguration_Serialize` contract in adapters, schemas, fixtures, mocks, and workspace query types. Route the read through the generated Tauri command wrapper instead of duplicating command error handling.
- [ ] Run Rust/Specta and frontend checks when the required toolchains are available.

**Exit condition:** The Tauri API surface and reviewed Kotlin operation results use documented operation/purpose names. Remaining `DtoOf...` types are confined to named Ludii integration payloads rather than Volvelle entity mirrors; no obsolete Variant catalogue contract or compatibility alias remains. Full automated verification is pending.

### Milestone 9 — Creation navigation, documentation, and architecture cleanup

- [ ] Change Project creation success navigation to the newly created Project Details page.
- [ ] Keep Prototype and Simulation creation navigation to their new Details pages.
- [ ] Add the Variant creation route and independent query responsibilities to the architecture route/data-loading documentation.
- [ ] Update `README.md`, `AGENTS.md`, `docs/architecture.md`, `docs/development.md`, and this plan to link to and consistently apply `docs/api-contracts.md` and `docs/api-contract-inventory.md`.
- [ ] Remove old catalogue/DTO terminology from architecture and development documentation when it describes the former combined API/domain concept.
- [ ] Preserve the distinction between the legitimate tracked development *scenario catalogue* and the rejected Variant Catalogue domain/API concept.
- [ ] Document generation of Specta bindings, contract test workflow, and the naming policy in the development guide.

**Exit condition:** Documentation describes the implemented API and query boundaries; no stale plan or architecture text instructs developers to use the retired model.

### Milestone 10 — Full verification and delivery

- [ ] Run Rust formatting, `cargo check`, Clippy with warnings denied, and Rust tests, including Specta binding tests.
- [ ] Regenerate TypeScript bindings and verify the generated diff is stable/reproducible.
- [ ] Run frontend `pnpm check`, filename checks, all tests, and production build.
- [ ] Run Kotlin formatting, ktlint, Detekt, and tests if Kotlin contracts were changed.
- [ ] Verify Tauri command registration and frontend command references match.
- [ ] Verify query keys, scenario registries, schemas, and fixtures have no stale operation IDs.
- [ ] Verify no new lint/type suppressions or weakened checks were introduced.
- [ ] Search for obsolete DTO names, `variants:catalogue`, `get_catalogue_of_prototype`, and other retired names.
- [ ] Inspect database migrations and confirm no migration was introduced solely for API DTO renaming.
- [ ] Validate the final unified patch against a clean extraction of the supplied archive.

**Exit condition:** All available checks pass, unavailable checks are explicitly documented, generated bindings match Rust, and the patch applies cleanly to the supplied baseline.

## 4. Open product decision

- [ ] **Default activation for manually created Variants:** the create request requires an explicit `isActive`. A prior recommendation was `true`, matching automatically materialized base Variants, but this has not been confirmed. Keep this decision open and do not silently choose a value during the refactor.

## 5. Non-negotiable domain and implementation constraints

1. A Prototype detail response contains only basic Prototype information.
2. Variant listing and Variant creation requirements are separate API operations and response contracts.
3. Automatic materialization results are independent from both Variant listing and creation requirements.
4. API DTOs exist to carry operation requests/responses, not to mirror domain entities.
5. List operations return arrays of context-specific list items; do not invent collection wrapper DTOs.
6. Specta-generated `_Serialize` and `_Deserialize` names remain generated and untouched.
7. No frontend Cartesian expansion; the backend validates and compiles the complete selection.
8. No Ruleset selector; Origin matching remains backend responsibility.
9. Origins are attribution, not identity; zero or multiple Origins are valid, and no Origin is primary.
10. Equivalent complete configurations reuse one Variant and reconcile the full matching Origin set.
11. Compilation failure creates no Variant and preserves the user's form selections.
12. Never disable lint, formatting, type-check, or filename checks without the user's direct approval.
