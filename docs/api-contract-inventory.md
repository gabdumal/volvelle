# API Contract Inventory and Migration Map

**Baseline:** `volvelle(20261207-070338).zip` (2026-12-07); updated after Milestones 1–2 and Milestones 7–8.

**Purpose:** Milestone 0 inventory for the codebase-wide API contract refactor. This is a migration map, not an implementation specification for every field. Where a proposed contract needs a final field-level decision, that is called out rather than inferred from a type name.

**Authority:** Naming and contract design rules are defined in [API Contract Design and Naming](api-contracts.md). This inventory records the current implementation and the planned migration from it.

## 1. Scope and boundary inventory

The Tauri API is currently organized into four command families in `client/src-tauri/src/features`: Projects, Prototypes, Variants, and Simulations. The command registration and Specta export are centralized through the application setup/exporter. The inventory baseline contained 29 Tauri commands; after Milestone 2 replaces one composite read with three independent reads, the command surface contains 32 commands after Milestone 7 adds the read-only Prototype-configuration read. There is no separate Settings Tauri command family in this snapshot.

The frontend has corresponding feature data-access modules, generated Specta bindings under `client/src/shared/api/generated`, Zod schemas, fixtures/mocks, query/mutation definitions, and development scenario registries. The principal hand-authored feature boundaries are:

| Feature | Frontend API and query files | Supporting contracts/fixtures |
|---|---|---|
| Projects | `features/projects/data-access/api-of-project.ts`, `queries-of-project.ts`, `mutations-of-project.ts` | `schemas-of-project.ts`, `definition-of-project.ts`, `development/fixtures-of-project.ts` |
| Prototypes | `features/prototypes/data-access/api-of-prototype.ts`, `queries-of-prototype.ts`, `mutations-of-prototype.ts` | `schemas-of-prototype.ts`, `definition-of-prototype.ts`, `development/fixtures-of-prototype.ts` |
| Variants | `features/variants/data-access/api-of-variant.ts`, `queries-of-variant.ts`, `mutations-of-variant.ts` | `schemas-of-variant.ts`, `definition-of-variant.ts`, `development/fixtures-of-variant.ts`, `development/mock-of-variant.ts` |
| Simulations | `features/simulations/data-access/api-of-simulation.ts`, `queries-of-simulation.ts`, `mutations-of-simulation.ts` | `schemas-of-simulation.ts`, `definition-of-simulation.ts`, `development/fixtures-of-simulation.ts` |

Generated command contracts currently live in:

- `client/src/shared/api/generated/projects/commands.ts`
- `client/src/shared/api/generated/prototypes/commands.ts`
- `client/src/shared/api/generated/variants/commands.ts`
- `client/src/shared/api/generated/simulations/commands.ts`

Generated files are outputs of the Rust/Specta exporter. They must be regenerated after authoritative Rust contract changes, not renamed by hand.

## 2. Tauri command inventory and proposed contract map

The following map records the original pre-Milestone-1 command contract baseline for the four feature command modules. Sections 2.1, 2.2, and 2.4 retain baseline names to make the cross-feature migration traceable; Section 2.3 records the applied Milestone 1–2 Variant API. Splitting the former composite Variant read into three independent reads increased the command surface from 29 to 31; Milestone 7 added the read-only Prototype-configuration operation, bringing the current surface to 32 commands. `()` denotes a command with no response payload. `id` parameters currently passed as positional strings remain candidates for operation-specific request structs only when doing so improves the actual contract; do not introduce wrappers merely for naming symmetry.

### 2.1 Projects

| Current command | Current request | Current response | Proposed request / response or projection | Frontend consumer |
|---|---|---|---|---|
| `create_project` | `CreateRequestOfProject` | `DtoOfProject` | `RequestToCreateProject` → `ResponseOfProjectDetails` (same payload as the canonical Project details contract; no separate response type unless creation semantics add fields) | `apiOfProject.create`; create mutation |
| `get_project` | `id: String` | `DtoOfProject` | `ResponseOfProjectDetails` | `apiOfProject.get`; `projects:detail` |
| `list_projects` | none | `Vec<DtoOfProjectSummary>` | `Vec<ProjectListItem>`; remove duplicate summary type because its current fields exactly mirror `DtoOfProject` | `apiOfProject.list`; `projects:list` |
| `update_project` | `UpdateRequestOfProject` | `DtoOfProject` | `RequestToUpdateProject` → `ResponseOfProjectDetails` | `apiOfProject.update`; update mutation |
| `delete_project` | `id: String` | `()` | Keep no-payload success unless a meaningful deletion response is required | `apiOfProject.delete`; delete mutation |

**Observed issue:** `DtoOfProject` and `DtoOfProjectSummary` both contain exactly `id`, `name`, and `notes`. The summary type is not a distinct projection today. The list can use `ProjectListItem`; details/create/update can share the same details response shape.

### 2.2 Prototypes

| Current command | Current request | Current response | Proposed request / response or projection | Frontend consumer |
|---|---|---|---|---|
| `create_prototype_for_project` | `CreateRequestOfPrototype` | `DtoOfPrototypeSummary` | `RequestToCreatePrototype` → `ResponseOfPrototypeCreation` (or a shared list-item response only if its meaning and fields are deliberately identical) | `apiOfPrototype.create`; create mutation |
| `get_prototype_of_project` | `id_of_project`, `id_of_prototype` | `DtoOfPrototype` | `ResponseOfPrototypeDetails`; basic Prototype fields only | `apiOfPrototype.get`; `prototypes:detail` |
| `list_prototypes_of_project` | `id_of_project` | `Vec<DtoOfPrototypeSummary>` | `Vec<PrototypeInProjectList>` | `apiOfPrototype.list`; `prototypes:list` |
| `update_prototype_of_project` | `UpdateRequestOfPrototype` | `DtoOfPrototypeSummary` | `RequestToUpdatePrototype` → purpose-specific update response or the exact matching list projection if semantics/wire shape match | `apiOfPrototype.update`; update mutation |
| `delete_prototype_of_project` | `id_of_project`, `id_of_prototype` | `()` | Keep no-payload success unless a meaningful deletion response is required | `apiOfPrototype.delete`; delete mutation |

**Observed issue:** `DtoOfPrototype` is the full detail projection; `DtoOfPrototypeSummary` is a smaller list/create/update projection. Prototype details must remain independent of Variant list, creation requirements, and automatic materialization diagnostics.

### 2.3 Variants

| Current command | Current request | Current response | Current contract / status | Frontend consumer |
|---|---|---|---|---|
| `create_variant` | `RequestToCreateVariant` | `ResponseOfVariantCreation` | Implemented; returns the created/reused Variant and `alreadyExisted` | `apiOfVariant.create`; invalidates `variants:list` |
| `list_variants_of_prototype` | `id_of_prototype` | `Vec<VariantInPrototypeList>` | Implemented; returns only Variant list items | `apiOfVariant.list`; `variants:list` |
| `get_requirements_for_variant_creation` | `id_of_prototype` | `ResponseOfVariantCreationRequirements` | Implemented; returns game metadata, defaults, Option Categories and Items only | `apiOfVariant.getCreationRequirements`; `variants:creation-requirements` |
| `get_automatic_variant_materialization_of_prototype` | `id_of_prototype` | `ResponseOfAutomaticVariantMaterialization` | Implemented; returns only automatic candidate counts and diagnostics | `apiOfVariant.getAutomaticMaterialization`; `variants:automatic-materialization` |
| `get_configuration_of_prototype` | `id_of_prototype` | `ResponseOfPrototypeConfiguration` | Implemented in Milestone 7; read-only Option Categories/Items and Origin Definitions, separate from creation requirements | `apiOfVariant.getPrototypeConfiguration`; `variants:prototype-configuration` |
| `update_activation_of_variants` | `RequestToUpdateVariantActivations` | `()` | Implemented; mutation result carries no composite workspace payload | `apiOfVariant.updateActivation`; invalidates `variants:list` |
| `update_annotations_of_variant` | `RequestToUpdateVariantAnnotations` | `ResponseOfVariantUpdate` | Implemented | `apiOfVariant.updateAnnotations`; invalidates `variants:list` |

**Retired aggregate:** The baseline `get_catalogue_of_prototype` / `DtoOfVariantCatalogue` / `ResponseOfPrototypeVariantWorkspace` path combined Prototype inspection, Variants, and automatic materialization counts/diagnostics. Milestone 2 removed the command, Tauri response type, and aggregate persistence projection. The former `CatalogueFromStorage` was removed. Persistence exposes narrow reads for Prototype inspection, Variant list items, and automatic materialization results; the Tauri API presents creation requirements and the read-only Prototype configuration as separate response projections of inspection data. Variant creation and annotation updates also consume the narrower reads rather than loading the old aggregate.

**Variant response contract map:**

- `ResponseOfVariantCreation` contains the resulting `VariantInPrototypeList` and `alreadyExisted`.
- `VariantInPrototypeList` is the contextual list projection, also nested in creation outcomes.
- `ResponseOfVariantUpdate` is the annotation-update result.
- `ResponseOfVariantCreationRequirements` contains only the form's metadata/defaults/Option Categories and Items. Origin Definitions are deliberately excluded: they are backend attribution rules, not selectable presets.
- `ResponseOfPrototypeConfiguration` is a separate read-only reference projection of Option Categories/Items and Origin Definitions for the workspace and Variant detail views; Origin Definitions remain attribution/reference data, not selectable creation presets.
- `ResponseOfAutomaticVariantMaterialization` contains only automatic base-configuration counts and diagnostics.
- `RequestToUpdateVariantActivations` and `VariantActivationUpdate` preserve batch activation semantics; the command returns `()` so frontend cache invalidation remains an explicit, separate concern.

The Rust implementation module formerly named `variants/catalogue` is now `variants/materialization`; its generator and errors describe automatic materialization. The SQL tables and migration history are unchanged.

### 2.4 Simulations

| Current command | Current request | Current response | Proposed request / response or projection | Frontend consumer |
|---|---|---|---|---|
| `list_ludii_agents_for_variant` | `id_of_variant` | `DtoOfLudiiAgentsForGame` | Operation-specific compatible-agent discovery response; inspect whether this is a Volvelle Tauri response or a pass-through Ludii transport contract before renaming | `apiOfSimulation.listLudiiAgentsForVariant`; `simulations:agents-for-variant` |
| `inspect_ludii_agents_for_variant` | `id_of_variant`, `registered_names` | `Vec<DtoOfLudiiRegisteredAgent>` | Operation-specific agent-configuration inspection response/projection; preserve integration semantics | `apiOfSimulation.inspectLudiiAgentsForVariant`; `simulations:agent-configurations` |
| `create_simulation` | `RequestToCreateSimulation` | `DtoOfSimulation` | `RequestToCreateSimulation` → `ResponseOfSimulationCreation` | `apiOfSimulation.create`; create mutation |
| `update_annotations_of_simulation` | `RequestToUpdateAnnotationsOfSimulation` | `DtoOfSimulation` | `RequestToUpdateSimulation` (or a narrower annotation request if retained as a distinct operation) → update/details response | `apiOfSimulation.updateAnnotations`; annotation mutation |
| `delete_simulation` | `id` | `()` | Keep no-payload success | `apiOfSimulation.delete`; delete mutation |
| `get_simulation` | `id` | `DtoOfSimulation` | `ResponseOfSimulationDetails` | `apiOfSimulation.get`; `simulations:detail` |
| `list_simulations_of_variant` | `id_of_variant` | `Vec<DtoOfSimulation>` | `Vec<SimulationInVariantList>` | `apiOfSimulation.listOfVariant`; currently `simulations:list-of-variant` |
| `list_queued_simulations` | none | `Vec<DtoOfQueuedSimulation>` | `Vec<SimulationInQueue>` | `apiOfSimulation.listQueued`; `simulations:queue` |
| `get_simulation_queue_status` | none | `DtoOfSimulationQueueStatus` | `ResponseOfSimulationQueueStatus` | `apiOfSimulation.getQueueStatus`; `simulations:queue-status` |
| `list_trials_of_simulation` | `id_of_simulation` | `Vec<DtoOfTrial>` | `Vec<TrialInSimulationList>` | `apiOfSimulation.listTrials`; `simulations:trials` |
| `get_simulation_summary` | `id_of_simulation` | `DtoOfSimulationSummary` | `ResponseOfSimulationSummary` | `apiOfSimulation.getSummary`; `simulations:summary` |
| `pause_simulation` | `id` | `DtoOfSimulation` | `ResponseOfSimulationLifecycle` (or details response if exact semantics/wire shape match) | `apiOfSimulation.pause` |
| `resume_simulation` | `id` | `DtoOfSimulation` | `ResponseOfSimulationLifecycle` (or details response if exact semantics/wire shape match) | `apiOfSimulation.resume` |
| `stop_simulation` | `id` | `DtoOfSimulation` | `ResponseOfSimulationLifecycle` (or details response if exact semantics/wire shape match) | `apiOfSimulation.stop` |
| `cancel_simulation` | `id` | `DtoOfSimulation` | `ResponseOfSimulationLifecycle` (or details response if exact semantics/wire shape match) | `apiOfSimulation.cancel` |

**Observed issue:** `DtoOfSimulation` is reused for create, details, variant listing, annotation update, and lifecycle commands. These operations do not necessarily have the same response responsibility. `DtoOfSimulationSummary`, `DtoOfQueuedSimulation`, `DtoOfSimulationQueueStatus`, `DtoOfTrial`, and `DtoOfPlayerStatisticsInSimulation` are purpose-shaped but use generic `DtoOf` naming. Preserve distinct queue, summary, trial, and lifecycle semantics.

## 3. Current query identifier inventory

The active frontend query identifiers now name the resource operation. Parent IDs and selected agent names are query-key parameters, not parts of the identifier.

| Current identifier | Query key scope |
|---|---|
| `projects:detail` | Project ID |
| `projects:list` | none |
| `prototypes:detail` | Project ID, Prototype ID |
| `prototypes:list` | Project ID |
| `variants:list` | Prototype ID |
| `variants:creation-requirements` | Prototype ID |
| `variants:automatic-materialization` | Prototype ID |
| `variants:prototype-configuration` | Prototype ID |
| `simulations:agents` | Variant ID |
| `simulations:agent-configurations` | Variant ID, normalized registered agent names |
| `simulations:detail` | Simulation ID |
| `simulations:list` | Variant ID |
| `simulations:queue` | none |
| `simulations:queue-status` | none |
| `simulations:summary` | Simulation ID |
| `simulations:trials` | Simulation ID |

`apiOfVariant.getAutomaticMaterialization(idOfPrototype)` has its own validated React Query operation, `variants:automatic-materialization`, keyed by Prototype ID. It is independently overridable in development scenarios. Variant create, activation, and annotation mutations do not invalidate this query because those operations do not change automatic materialization results. The workspace consumes this query for its independent diagnostics panel.

Scenario IDs such as `variants:loading`, `variants:error`, `variants:empty`, `variants:populated`, and `simulations:variant-history` describe development scenarios; they are not query identifiers. Scenario query overrides use the operation identifiers listed above. Variant list, creation-requirements, automatic-materialization, and Prototype-configuration pending/error/success states remain independently overridable.

Query identifier sources include feature query definitions, `client/src/shared/development/registry-of-development-queries.ts`, `client/src/app/composition/schemas-of-development-queries.ts`, and the example scenario files under `client/src/app/composition/`.

## 4. Frontend consumer map

| Concern | Current location(s) | Required migration |
|---|---|---|
| Generated command/type bindings | `client/src/shared/api/generated/{projects,prototypes,variants,simulations}/commands.ts` | Source snapshot contains the Milestone 1–2 operation contracts and Specta phase types; regenerate from Rust when the toolchain is available, never hand-edit |
| Command wrappers and runtime validation | `client/src/shared/api/api-for-commands.ts`, feature `data-access/api-of-*.ts` | Use operation-specific request/response types, command calls, schemas, and resource wording |
| Runtime response schemas | Feature `data-access/schemas-of-*.ts` | One named schema per operation response/projection; simulation response operations retain separate schema/type names even where fields match |
| Query identifiers and keys | Feature `data-access/queries-of-*.ts` | Use operation/resource identifiers; parent IDs are key parameters |
| Mutation/cache invalidation | Feature `data-access/mutations-of-*.ts` and `shared/query/operations-of-query-cache.ts` | Invalidate only reads affected by each operation |
| Development fixtures and mocks | Feature `development/fixtures-of-*.ts`; Variant `mock-of-variant.ts` | The Variant fixture/mock layer now stores and returns the Variant list, creation requirements, Prototype configuration, and materialization diagnostics independently; broader scenario coverage continues in Milestone 5 |
| Development query schema/registry | `app/composition/schemas-of-development-queries.ts`, `shared/development/registry-of-development-queries.ts` | Register `variants:list`, `variants:creation-requirements`, `variants:prototype-configuration`, and operation-oriented Simulation queries separately |
| Scenario examples/tests | `app/composition/scenarios.example.ts`, `scenarios.example.test.ts`, route tests | Scenario query overrides now use the current operation IDs; additional Milestone 5 scenario expansion remains |
| Routes and views | `client/src/routes/`, feature views/components | Route loaders/context hooks use Prototype details and Variant list independently; the workspace and Variant detail views also consume the separate read-only Prototype-configuration reference; no active frontend catalogue adapter remains |

## 5. Kotlin JSON-RPC boundary inventory

Kotlin JSON-RPC is a separate Ludii/service integration boundary, not the Volvelle Tauri API. The transport services exposed in `ludii-service/modules/transport` are:

| Kotlin service | RPC operation(s) | Current request/response contracts |
|---|---|---|
| `games/ServiceOfGame.kt` | `inspectGame`, `compileGame` | `RequestToInspectGame` → `ResponseOfLudiiGameInspection`; `RequestToCompileGame` → `ResponseOfLudiiGameCompilation` |
| `ludii/ServiceOfLudiiAgents.kt` | `listLudiiAgentsForGame`, `inspectLudiiAgents` | `RequestToInspectLudiiAgents` → `DtoOfLudiiAgentsForGame`; `RequestToInspectLudiiAgentConfigurations` → `List<DtoOfLudiiRegisteredAgent>` (retained as stable Ludii runtime projections surfaced through generated Tauri bindings) |
| `simulations/ServiceOfLudiiSimulation.kt` | `executeLudiiTrial` | `RequestToExecuteLudiiTrial` → `ResponseOfLudiiTrialExecution` |
| `ServiceOfHost.kt` | `log` | Host logging transport; not a Volvelle domain API DTO |

The Kotlin transport DTO set also includes `DtoOfGameDiagnostic`, `DtoOfGameMetadata`, `DtoOfOptionArgument`, `DtoOfOptionCategory`, `DtoOfOptionChoice`, and `DtoOfLudiiDiagnostics`. These are nested Ludii inspection/diagnostic payloads, not top-level operation results. The two Origin Definition inspection payloads are named `OriginDefinitionInLudiiInspection` and `CategoryOfOriginDefinitionInLudiiInspection` so they cannot be confused with Volvelle's normalized `OriginDefinitionOfPrototype` and `CategoryOfOriginDefinition` models. Milestone 8 renamed the top-level game operation responses to `ResponseOfLudiiGameInspection` and `ResponseOfLudiiGameCompilation`; the follow-up clarified the nested Origin Definition shapes. JSON-RPC method names and JSON field names remain unchanged. Agent discovery and registered-agent projections retain their descriptive `DtoOfLudii...` names because they are also exposed through the generated Tauri contract. Changing those names is coupled to authoritative Specta regeneration and must not be done by editing generated TypeScript manually.

Kotlin transport contract tests are under `ludii-service/modules/transport/src/test` and diagnostics contract tests under `ludii-service/modules/diagnostics/src/test`.

## 6. Persisted SQL schema and migration inventory

There is exactly one checked-in migration file in this snapshot:

- `client/src-tauri/migrations/001_initial_schema.sql`

It creates 17 tables:

1. `projects`
2. `prototypes`
3. `inspection_of_prototype`
4. `option_categories_of_prototype`
5. `option_items_of_category`
6. `origin_definitions_of_prototype`
7. `origin_definition_categories`
8. `origin_definition_items`
9. `variants_of_prototype`
10. `variant_option_selections`
11. `origins_of_variant`
12. `activation_of_variant`
13. `diagnostics_of_variant`
14. `simulations`
15. `simulation_queue`
16. `simulation_execution_lease`
17. `trials_of_simulation`

The migration also defines 14 indexes (including unique indexes) and 52 triggers. These encode project/prototype identity, immutable inspection definitions and compiled Variant data, Origin attribution, activation constraints, persistent FIFO simulation queue/lease behavior, and trial lifecycle constraints. The exact definitions remain in the migration source and should be consulted before any schema decision.

**Retired aggregate distinction:** There is no `catalogue` table or persisted catalogue entity. The former combined Variant workspace response was assembled from Prototype inspection, Variant, and diagnostic tables. Milestone 2 removed that aggregate persistence/read model and split the reads. The persisted automatic-materialization diagnostics remain in `diagnostics_of_variant`; they are real records and must not be deleted or conflated with the retired aggregate API name.

### SQL migration policy recorded from the user

If implementation work establishes that a real SQL schema change is necessary, the preferred approach is to remove the existing migration files and rebuild the migration history as a fresh baseline reflecting the intended schema, rather than adding a chain of incremental migration files. This is conditional: do not reset migrations for API type renames, query-key changes, generated bindings, or frontend refactors. Before executing a reset, verify database initialization/migration tracking and the implications for existing local databases; resetting checked-in migration history does not by itself transform or safely reset already-created database files.

**Current assessment:** The approved API contract refactor does not, by itself, require a SQL schema change. The existing schema already persists Prototype inspection, Option Categories/Items, Origin Definitions, Variants and selections, Origin attributions, activation, materialization diagnostics, simulations, queue/lease state, and trials. Milestone 0 therefore recommends leaving the sole migration untouched unless later implementation uncovers a concrete persistence requirement that cannot be met by the current schema.

## 7. Naming and dependency hotspots

The following are confirmed migration hotspots, not a mechanical global-replace list:

- **Completed in Milestone 1:** Rust/Tauri entity-mirror contracts and ambiguous request names across Projects, Prototypes, Variants, and Simulations were replaced with operation-oriented contracts and contextual projections. The supplied generated binding files reflect those operation contracts; fresh regeneration remains pending.
- **Completed in Milestone 2:** The backend Variant aggregate ownership (`features/variants/catalogue/*`, `CatalogueFromStorage`, `get_catalogue_of_prototype`, `DtoOfVariantCatalogue`, and `DiagnosticOfVariantCatalogue`) was removed/renamed.
- **Implemented in Milestones 3–4:** Hand-authored frontend schemas, APIs, query identifiers, cache keys, mutations, route loaders, and development query schema registrations use operation-specific contracts. Generated files were not hand-edited. Exporter/compiler/test validation remains pending because the authoring environment has no Rust or pnpm toolchain.
- Simulation list uses `apiOfSimulation.list` and `simulations:list`, with the Variant ID in the query key. Agent discovery and inspection use `apiOfSimulation.listAgents` / `inspectAgents`, registered as `simulations:agents` / `simulations:agent-configurations`.
- Frontend generic entity helpers and naming (`schemas-of-entity`, `create-entity-queries`, `form-for-entity`, data table helpers) are shared UI abstractions, not necessarily API DTOs. Keep them unless the full consumer audit shows they encode entity-mirror contracts.
- **Completed in Milestone 8:** The full Tauri command surface remains the four inventoried feature families (Projects, Prototypes, Variants, Simulations); generated command bindings and hand-authored adapters use the matching operation names, response schemas, and query identifiers. Shared API executors are generic over each operation's concrete response type, while form and table helpers use generic data parameters rather than API DTO mirrors. The Ludii `game.inspect` / `game.compile` top-level response names were clarified as `ResponseOfLudiiGameInspection` / `ResponseOfLudiiGameCompilation` on both Kotlin and Rust sides. Nested Ludii payloads and agent-discovery projections remain scoped to the integration boundary as described in [API Contract Design and Naming](api-contracts.md#3-rusttauri-contract-names-selected-for-milestone-1).

## 8. Ordered implementation map

| Order | Milestone | Inputs from this inventory | Main outputs |
|---:|---|---|---|
| 1 | Milestone 1 — Rust/Tauri contract refactor | Command/request/response map in §2; naming hotspots in §7 | Operation-oriented Rust requests/responses and command signatures |
| 2 | Milestone 2 — Split Variant reads | Variant command and aggregate map in §2.3; persisted diagnostics distinction in §6 | Independent Prototype details, Variant list, creation requirements, and optional materialization read |
| 3 | Milestone 3 — Specta and schemas | Generated bindings and frontend schema locations in §§1 and 4 | Reproducible generated TypeScript contracts and per-operation schemas |
| 4 | Milestone 4 — Frontend APIs/queries/cache | Query inventory in §3 and consumer map in §4 | Operation-scoped APIs, keys, mutations, and invalidation |
| 5 | Milestone 5 — Fixtures/mocks/scenarios | Development consumers in §4 | Independent fixture/mock/scenario states |
| 6–7 | Milestones 6–7 — Variant creation/workspace | Variant read/write contracts in §2.3 | Manual creation form, read-only Prototype configuration reference, and independent workspace sections |
| 8 | Milestone 8 — Whole-app naming pass | All command families in §2 and Kotlin boundary in §5 | Consistent API naming, with transport boundary protected |
| 9–10 | Milestones 9–10 — Documentation/verification | Full migration map and SQL policy | Updated docs, full tests, clean final patch |

## 9. Milestone 0 completion checklist

- [x] Inventory every Tauri command in Projects, Prototypes, Variants, and Simulations.
- [x] Record current request/response types and proposed operation-oriented contracts for each command.
- [x] Map frontend API adapters, query definitions, schemas, generated bindings, fixtures/mocks, and development scenario registries.
- [x] Identify generic entity-mirror DTOs, list projections, summary/queue/trial responses, and the composite Variant aggregate.
- [x] Inventory query identifiers and distinguish query identifiers from scenario state IDs.
- [x] Audit Kotlin JSON-RPC service operations and separate Ludii transport DTOs from Volvelle Tauri contracts.
- [x] Inventory persisted SQL tables, indexes, triggers, and migration files; distinguish the aggregate catalogue from persisted diagnostic records.
- [x] Record the user's preference to reset the migration history to a fresh baseline if a real SQL schema change becomes necessary.
- [x] Produce this explicit old-name → proposed-contract migration map before editing command signatures.

**Milestone 0 exit assessment:** Complete. The repository-wide contract inventory and migration map are documented. No application code, command signature, generated binding, SQL schema, or migration file was changed as part of this milestone.

## 10. Operation-to-frontend schema, query, mock, and test mapping

This section makes the cross-layer dependency map explicit. Tests listed here are the current feature-level contract/API suites; a test file may exercise multiple operations rather than having one test file per command.

### Projects

| Tauri operation | Frontend API method | Runtime response schema | Query/mutation and cache behavior |
|---|---|---|---|
| `create_project` | `apiOfProject.create` | `SCHEMA_OF_PROJECT_DETAILS` | mutation `projects:create`; invalidates the Project list |
| `get_project` | `apiOfProject.get` | `SCHEMA_OF_PROJECT_DETAILS` | `projects:detail`, key `['projects','detail',id]` |
| `list_projects` | `apiOfProject.list` | `SCHEMA_OF_PROJECT_LIST` (`ProjectListItem[]`) | `projects:list`, key `['projects','list']` |
| `update_project` | `apiOfProject.update` | `SCHEMA_OF_PROJECT_DETAILS` | mutation `projects:update`; synchronizes detail and invalidates list |
| `delete_project` | `apiOfProject.delete` | `SCHEMA_OF_DELETE_PROJECT_RESPONSE` (`null`) | mutation `projects:delete`; removes detail and invalidates list |

Shared query construction is in `shared/query/create-entity-queries.ts`; query definitions/keys are in `features/projects/data-access/queries-of-project.ts`; mutations are in `mutations-of-project.ts`; response schemas are in `schemas-of-project.ts`.

### Prototypes

| Tauri operation | Frontend API method | Runtime response schema | Query/mutation and cache behavior |
|---|---|---|---|
| `create_prototype_for_project` | `apiOfPrototype.create` | `SCHEMA_OF_PROTOTYPE_CREATION` | mutation `prototypes:create`; invalidates project-scoped list |
| `get_prototype_of_project` | `apiOfPrototype.get` | `SCHEMA_OF_PROTOTYPE_DETAILS` | `prototypes:detail`, key includes Project and Prototype IDs; contains basic detail only |
| `list_prototypes_of_project` | `apiOfPrototype.list` | `SCHEMA_OF_PROTOTYPE_LIST` (`PrototypeInProjectList[]`) | `prototypes:list`, key includes Project ID |
| `update_prototype_of_project` | `apiOfPrototype.update` | `SCHEMA_OF_PROTOTYPE_LIST_ITEM` | mutation `prototypes:update`; invalidates detail and project-scoped list |
| `delete_prototype_of_project` | `apiOfPrototype.delete` | `SCHEMA_OF_DELETE_PROTOTYPE_RESPONSE` (`null`) | mutation `prototypes:delete`; removes detail and invalidates list |

Shared query construction is in `shared/query/create-entity-queries.ts`; query definitions/keys are in `features/prototypes/data-access/queries-of-prototype.ts`; mutations are in `mutations-of-prototype.ts`; response schemas are in `schemas-of-prototype.ts`; form validation is under `forms/schemas/`.

### Variants

| Tauri operation | Frontend API method | Runtime response schema | Query/mutation and cache behavior |
|---|---|---|---|
| `create_variant` | `apiOfVariant.create` | `SCHEMA_OF_VARIANT_CREATION` | mutation `variants:create`; invalidates only `variants:list` for the resulting Prototype |
| `list_variants_of_prototype` | `apiOfVariant.list` | `SCHEMA_OF_VARIANT_IN_PROTOTYPE_LIST.array()` | `variants:list`, key `['variants','list',idOfPrototype]` |
| `get_requirements_for_variant_creation` | `apiOfVariant.getCreationRequirements` | `SCHEMA_OF_VARIANT_CREATION_REQUIREMENTS` | `variants:creation-requirements`, key `['variants','creation-requirements',idOfPrototype]` |
| `get_automatic_variant_materialization_of_prototype` | `apiOfVariant.getAutomaticMaterialization` | `SCHEMA_OF_AUTOMATIC_VARIANT_MATERIALIZATION` | `variants:automatic-materialization`, key `['variants','automatic-materialization',idOfPrototype]`; not invalidated by manual Variant mutations |
| `get_configuration_of_prototype` | `apiOfVariant.getPrototypeConfiguration` | `SCHEMA_OF_PROTOTYPE_CONFIGURATION` | `variants:prototype-configuration`, key `['variants','prototype-configuration',idOfPrototype]`; read-only reference, separate from creation requirements |
| `update_activation_of_variants` | `apiOfVariant.updateActivation` | `z.null()` | mutation `variants:update-activation`; invalidates `variants:list` for the Prototype |
| `update_annotations_of_variant` | `apiOfVariant.updateAnnotations` | `SCHEMA_OF_VARIANT_UPDATE` | mutation `variants:update-annotations`; invalidates the corresponding Prototype's Variant list |

Variant query definitions/keys are in `features/variants/data-access/queries-of-variant.ts`; mutations are in `mutations-of-variant.ts`; operation response schemas and contract tests are in `schemas-of-variant.ts` and `schemas-of-variant.test.ts`; API tests are in `api-of-variant.test.ts`. `queries-of-variant.test.ts` verifies the independent list, creation-requirements, automatic-materialization, and Prototype-configuration keys. The route loader uses the Variant list operation; the workspace also consumes the independent configuration and materialization reads, while Prototype details and creation requirements remain separate.

Development fixtures, mocks, and scenarios are kept operation-specific. The reference scenarios include independent list, creation-requirements, Prototype-configuration, and automatic-materialization states, including successful inspection with an empty list and failed automatic base materialization with retained diagnostics.

### Simulations

| Tauri operation | Frontend API method | Runtime response schema | Query/mutation and cache behavior |
|---|---|---|---|
| `list_ludii_agents_for_variant` | `apiOfSimulation.listAgents` | `SCHEMA_OF_LUDII_AGENTS_FOR_GAME` | `simulations:agents`, key includes Variant ID |
| `inspect_ludii_agents_for_variant` | `apiOfSimulation.inspectAgents` | `SCHEMA_OF_LUDII_REGISTERED_AGENT.array()` | `simulations:agent-configurations`, key includes Variant ID and sorted unique names |
| `create_simulation` | `apiOfSimulation.create` | `SCHEMA_OF_SIMULATION_CREATION` | mutation `simulations:create`; seeds detail and invalidates queue, queue status, and Variant-scoped list |
| `update_annotations_of_simulation` | `apiOfSimulation.updateAnnotations` | `SCHEMA_OF_SIMULATION_UPDATE` | mutation `simulations:update-annotations`; synchronizes detail and invalidates queue and Variant-scoped list |
| `delete_simulation` | `apiOfSimulation.delete` | `SCHEMA_OF_DELETE_SIMULATION_RESPONSE` (`null`) | mutation `simulations:delete`; removes Simulation-scoped queries and invalidates queue/list |
| `get_simulation` | `apiOfSimulation.get` | `SCHEMA_OF_SIMULATION_DETAILS` | `simulations:detail`, key includes Simulation ID |
| `list_simulations_of_variant` | `apiOfSimulation.list` | `SCHEMA_OF_SIMULATION_IN_VARIANT_LIST.array()` | `simulations:list`, key includes Variant ID |
| `list_queued_simulations` | `apiOfSimulation.listQueued` | `SCHEMA_OF_SIMULATION_IN_QUEUE.array()` | `simulations:queue` |
| `get_simulation_queue_status` | `apiOfSimulation.getQueueStatus` | `SCHEMA_OF_SIMULATION_QUEUE_STATUS` | `simulations:queue-status` |
| `list_trials_of_simulation` | `apiOfSimulation.listTrials` | `SCHEMA_OF_TRIAL_IN_SIMULATION_LIST.array()` | `simulations:trials`, key includes Simulation ID |
| `get_simulation_summary` | `apiOfSimulation.getSummary` | `SCHEMA_OF_SIMULATION_SUMMARY` | `simulations:summary`, key includes Simulation ID |
| `pause_simulation` | `apiOfSimulation.pause` | `SCHEMA_OF_SIMULATION_LIFECYCLE` | lifecycle mutation helper; synchronizes detail and invalidates queue/status/trials/summary |
| `resume_simulation` | `apiOfSimulation.resume` | `SCHEMA_OF_SIMULATION_LIFECYCLE` | lifecycle mutation helper; synchronizes detail and invalidates queue/status/trials/summary |
| `stop_simulation` | `apiOfSimulation.stop` | `SCHEMA_OF_SIMULATION_LIFECYCLE` | lifecycle mutation helper; synchronizes detail and invalidates queue/status/trials/summary |
| `cancel_simulation` | `apiOfSimulation.cancel` | `SCHEMA_OF_SIMULATION_LIFECYCLE` | lifecycle mutation helper; synchronizes detail and invalidates queue/status/trials/summary |

Simulation query definitions/keys are in `features/simulations/data-access/queries-of-simulation.ts`; mutations are in `mutations-of-simulation.ts`; operation response schemas are in `schemas-of-simulation.ts`; create/annotation form schemas are under `forms/schemas/`; fixtures are in `development/fixtures-of-simulation.ts`. Query-key tests assert Variant/Simulation scoping and queue tests cover polling.

## 11. Inventory notes and confidence boundaries

- Command signatures and Rust DTO declarations were inspected directly in the baseline source. Generated TypeScript command modules were also inspected to confirm the current Specta contract names.
- Frontend API method/schema/query mappings were inspected in the four feature data-access modules. Test/fixture file references identify the current feature-level suites; they are not a claim that every operation already has a dedicated isolated test.
- The SQL counts in §6 are based on the sole checked-in migration: 17 tables, 14 indexes, and 52 triggers.
- The Kotlin audit covers the transport services, service implementations, and DTO package in the supplied tree. Top-level game inspection/compilation responses were renamed by operation; nested Ludii payloads and agent projections were reviewed and retained as integration contracts.
- This is an inventory of the supplied source archive. It does not include untracked developer files, local database contents, or external deployments.


## 12. Milestone 1 implementation result

Milestone 1 applied the Tauri contract-name migration in `client/src-tauri/src` without changing command operation names, JSON field names, persisted schema, SQL migration files, or Ludii/Kotlin JSON-RPC contracts.

| Baseline Rust contract | Current Rust contract after Milestone 1 |
|---|---|
| `CreateRequestOfProject` | `RequestToCreateProject` |
| `UpdateRequestOfProject` | `RequestToUpdateProject` |
| `DtoOfProject` | `ResponseOfProjectDetails` |
| `DtoOfProjectSummary` | `ProjectListItem` |
| `CreateRequestOfPrototype` | `RequestToCreatePrototype` |
| `UpdateRequestOfPrototype` | `RequestToUpdatePrototype` |
| `DtoOfPrototype` | `ResponseOfPrototypeDetails` |
| `DtoOfPrototypeSummary` | `ResponseOfPrototypeCreation` or `PrototypeInProjectList`, according to the consuming operation |
| `DtoOfVariant` | `VariantInPrototypeList` for list/create nesting; `ResponseOfVariantUpdate` for annotation updates |
| `DtoOfVariantCreation` | `ResponseOfVariantCreation` |
| `DtoOfVariantCatalogue` | Removed in Milestone 2; replaced by independent `VariantInPrototypeList[]`, `ResponseOfVariantCreationRequirements`, and `ResponseOfAutomaticVariantMaterialization` operations |
| `RequestToUpdateAnnotationsOfVariant` | `RequestToUpdateVariantAnnotations` |
| `RequestToUpdateActivationOfVariants` | `RequestToUpdateVariantActivations` |
| `UpdateOfVariantActivation` | `VariantActivationUpdate` |
| `DiagnosticOfVariantCatalogue` | `DiagnosticOfAutomaticVariantMaterialization` |
| `SeverityOfVariantCatalogueDiagnostic` | `SeverityOfAutomaticVariantMaterializationDiagnostic` |
| `RequestToUpdateAnnotationsOfSimulation` | `RequestToUpdateSimulationAnnotations` |
| `DtoOfSimulation` | `ResponseOfSimulationCreation`, `ResponseOfSimulationDetails`, `ResponseOfSimulationUpdate`, `ResponseOfSimulationLifecycle`, or `SimulationInVariantList`, according to the command |
| `DtoOfQueuedSimulation` | `SimulationInQueue` |
| `DtoOfSimulationQueueStatus` | `ResponseOfSimulationQueueStatus` |
| `DtoOfTrial` | `TrialInSimulationList` |
| `DtoOfSimulationSummary` | `ResponseOfSimulationSummary` |
| `DtoOfPlayerStatisticsInSimulation` | `PlayerStatisticsInSimulationSummary` |

The separate simulation response names currently serialize the same snapshot fields as the former shared DTO. This preserves the wire shape while making each command's purpose explicit. `DtoOfLudiiAgentsForGame` and `DtoOfLudiiRegisteredAgent` remain unchanged because they are Ludii runtime integration types, not Volvelle-owned entity mirrors.

**Validation limitation:** The environment used to author this patch does not have `cargo`, `rustc`, or `rustfmt` installed. Rust formatting, compile, Clippy, and test results therefore remain unverified and the Milestone 1 exit condition stays open pending those checks. The migration is still limited to code and documentation; the SQL migration was not modified.
