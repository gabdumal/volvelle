# API Contract Design and Naming

This document defines how Volvelle names and structures data crossing an API boundary. It applies to Rust/Tauri commands and their TypeScript/Specta bindings. Kotlin JSON-RPC contracts are reviewed separately where their transport boundary has different responsibilities.

## 1. Core principle

**A DTO exists to carry a request to an API operation or a response from an API operation. It is not a transport-shaped copy of a domain entity.**

Do not create `DtoOfProject`, `DtoOfPrototype`, `DtoOfVariant`, or similar types merely because an entity needs to cross a boundary. Start with the operation and ask:

1. What information does this operation accept?
2. What information does this operation return?
3. Is that information a distinct contract with a meaningful purpose?
4. Does an existing contract already express the same meaning and wire shape?

A contract may be reused when both its semantics and structure are genuinely the same. Do not create redundant types solely to make command names look symmetrical. Conversely, do not combine unrelated operations into one oversized response just to reduce the number of types.

## 2. Naming

Use PascalCase for Rust and TypeScript types. Prefer a meaningful semantic head noun first, followed by the relationship or purpose when grammar allows it.

### Requests

Use `RequestTo<Action><Subject>` for operation inputs:

- `RequestToCreateProject`
- `RequestToUpdatePrototype`
- `RequestToCreateVariant`
- `RequestToUpdateSimulationAnnotations`

The name describes the action and its subject. Do not use generic names such as `Payload`, `Input`, or `Data` when the operation is known.

### Responses

Use `ResponseOf<Subject><Purpose>` for operation-specific response contracts:

- `ResponseOfProjectDetails`
- `ResponseOfVariantCreation`
- `ResponseOfVariantCreationRequirements`
- `ResponseOfAutomaticVariantMaterialization`
- `ResponseOfSimulationSummary`
- `ResponseOfSimulationQueueStatus`

Keep the semantic subject adjacent to the purpose. Avoid entity-only wrappers such as `DtoOfProject` and vague suffixes such as `Summary` when the operation's meaning can be stated precisely.

### List items

List operations normally return arrays, not collection-wrapper DTOs. When a list item is a distinct projection, name the item for its context:

- `ProjectListItem`
- `PrototypeInProjectList`
- `VariantInPrototypeList`
- `SimulationInVariantList`
- `TrialInSimulationList`

The operation expresses the collection; the item type expresses the projection. Do not create `DtoOfProjectPrototypes`, `DtoOfPrototypeVariants`, `Catalogue`, or `Collection` wrappers merely to represent a parent-child association.

### Other purpose-specific data

Use a noun-first name that communicates the actual contract, for example `SimulationInQueue` or `PlayerStatisticsInSimulationSummary`. Do not use `DtoOf...` as a universal prefix.

## 3. Rust/Tauri contract names selected for Milestone 1

The following names are the authoritative Rust/Specta contract names introduced by Milestone 1. These are API contracts, not renames of domain entities:

| Feature / responsibility | Request contract | Response / projection contract |
|---|---|---|
| Project create | `RequestToCreateProject` | `ResponseOfProjectDetails` |
| Project details and update | `RequestToUpdateProject` for update | `ResponseOfProjectDetails` |
| Project list | — | `ProjectListItem[]` |
| Prototype create | `RequestToCreatePrototype` | `ResponseOfPrototypeCreation` |
| Prototype details | — | `ResponseOfPrototypeDetails` |
| Prototype list and update result | `RequestToUpdatePrototype` for update | `PrototypeInProjectList[]` / `PrototypeInProjectList` |
| Variant create | `RequestToCreateVariant` | `ResponseOfVariantCreation` containing the resulting Variant projection |
| Variant annotation update | `RequestToUpdateVariantAnnotations` | `ResponseOfVariantUpdate` |
| Batch Variant activation | `RequestToUpdateVariantActivations` with `VariantActivationUpdate` entries | `()`; frontend independently invalidates the Variant list |
| Variant list | — | `VariantInPrototypeList[]` |
| Variant creation requirements | — | `ResponseOfVariantCreationRequirements` |
| Automatic base-Variant materialization | — | `ResponseOfAutomaticVariantMaterialization` |
| Read-only Prototype configuration reference | — | `ResponseOfPrototypeConfiguration` (Option Categories/Items and Origin Definitions) |
| Simulation create | `RequestToCreateSimulation` | `ResponseOfSimulationCreation` |
| Simulation details | — | `ResponseOfSimulationDetails` |
| Simulation annotation update | `RequestToUpdateSimulationAnnotations` | `ResponseOfSimulationUpdate` |
| Simulation lifecycle actions | — | `ResponseOfSimulationLifecycle` |
| Simulations belonging to a Variant | — | `SimulationInVariantList[]` |
| Queue | — | `SimulationInQueue[]` and `ResponseOfSimulationQueueStatus` |
| Simulation trial history | — | `TrialInSimulationList[]` |
| Simulation summary | — | `ResponseOfSimulationSummary` with `PlayerStatisticsInSimulationSummary` entries |

Milestone 2 removed the transitional `ResponseOfPrototypeVariantWorkspace` contract and the `get_catalogue_of_prototype` command. Variant listing, creation requirements, and automatic materialization now have separate commands and response contracts. The creation-requirements response contains only game metadata, default options, and Option Categories/Items; Origin Definitions are deliberately excluded because they are backend attribution rules, not user-selectable form presets. Batch activation returns no payload, so the frontend must invalidate/refetch the Variant list independently. Similarly, the simulation snapshot response types currently share a wire shape, but use separate names because their operation purposes differ; their serialization must remain identical until a later contract decision changes a specific operation.

### Ludii JSON-RPC transport responses reviewed in Milestone 8

The `game.inspect` and `game.compile` operations now return `ResponseOfLudiiGameInspection` and `ResponseOfLudiiGameCompilation`. Their Rust deserialization counterparts use the same names. This makes the top-level operation results explicit while keeping `Ludii` in the semantic name to distinguish the integration boundary from Volvelle's own Prototype and Variant contracts. JSON-RPC method names and serialized field names are unchanged.

Nested Ludii transport payloads such as `DtoOfGameMetadata`, `DtoOfGameDiagnostic`, and `DtoOfOptionCategory` remain named as payload components; they are not standalone operation results or Volvelle domain entities. The Origin Definition nested in `game.inspect` is deliberately named `OriginDefinitionInLudiiInspection`, with `CategoryOfOriginDefinitionInLudiiInspection` for its raw category rules. These contain Ludii headings and selection strings; Rust maps them into Volvelle’s typed `OriginDefinitionOfPrototype` and `CategoryOfOriginDefinition`. This avoids a misleading alias at the mapping boundary. The agent-discovery boundary also retains `DtoOfLudiiAgentsForGame` and `DtoOfLudiiRegisteredAgent`: these descriptive Ludii runtime projections are passed through the Tauri commands and appear in generated Specta bindings. Renaming those requires running the authoritative Rust/Specta exporter and updating generated frontend contracts in the same change; generated files must not be hand-edited. They remain integration payloads, not entity-mirror DTOs.

## 4. Domain entities and API contracts are different

Domain types remain named for the domain concepts they model: `Project`, `Prototype`, `Variant`, `Simulation`, `Trial`, `OriginDefinition`, and so on. They own domain invariants and behavior.

API request/response types are projections shaped for a particular operation. They may:

- contain a subset of entity fields;
- combine data required by one operation;
- represent a result that is not itself an entity (for example, a create-or-reuse result);
- expose read-only inspection or diagnostics without making those data domain entities;
- omit internal fields that must not cross the boundary.

Do not force a one-to-one mapping between domain entities and API types. Do not let frontend components or Zod schemas depend on Rust domain-model implementation details.

## 5. Operation boundaries for Prototype and Variant

Prototype details, Variant listing, and Variant creation requirements are separate operations. They must not be folded into one composite “catalogue” response.

| Responsibility | Operation | Response contract | Contents |
|---|---|---|---|
| Basic Prototype details | `get_prototype_of_project` | `ResponseOfPrototypeDetails` | Only basic Prototype information; no Variant list or form requirements |
| List Variants attached to a Prototype | `list_variants_of_prototype` | `VariantInPrototypeList[]` | Only the Variants belonging to the requested Prototype |
| Obtain Variant form requirements | `get_requirements_for_variant_creation` | `ResponseOfVariantCreationRequirements` | Option Categories, selectable Option Items, default selections, and the inspection-derived information actually needed to build the form |
| Read Prototype configuration reference | `get_configuration_of_prototype` | `ResponseOfPrototypeConfiguration` | Read-only Option Categories/Items and Origin Definitions for workspace labels and attribution context |
| Create or reuse a Variant | `create_variant` | `ResponseOfVariantCreation` | The resulting Variant plus `alreadyExisted` |

The create-requirements response is not a Variant list and must not include existing Variant records. The Variant-list response must not include inspection/form data. The Prototype detail response must remain basic.

Origin matching remains backend responsibility. The creation form does not offer a Ruleset/Origin selector. `ResponseOfVariantCreationRequirements` deliberately excludes Origin Definitions. The workspace and Variant Details use the separate, read-only `get_configuration_of_prototype` operation for reference labels and attribution context; this response does not make Origins selectable presets.

### Automatic base-Variant materialization

Initial automatic materialization is a separate process from user-created Variant configuration. Its counts and diagnostics must not be represented as Variant fields or smuggled into the basic Prototype detail, Variant list, or creation-requirements response.

The automatic-materialization result is exposed through `get_automatic_variant_materialization_of_prototype`, returning `ResponseOfAutomaticVariantMaterialization`. It contains only candidate counts and diagnostics, is read-only, and is scoped by `idOfPrototype`.

## 6. Query and API naming

Frontend API methods describe the operation with concise verbs. Parent identifiers scope the operation; they do not become artificial query names.

Examples:

| API method | Query identifier | Query key |
|---|---|---|
| `apiOfProject.list()` | `projects:list` | `['projects', 'list']` |
| `apiOfPrototype.list(idOfProject)` | `prototypes:list` | `['prototypes', 'list', idOfProject]` |
| `apiOfVariant.list(idOfPrototype)` | `variants:list` | `['variants', 'list', idOfPrototype]` |
| `apiOfVariant.getCreationRequirements(idOfPrototype)` | `variants:creation-requirements` | `['variants', 'creation-requirements', idOfPrototype]` |
| `apiOfVariant.getAutomaticMaterialization(idOfPrototype)` | `variants:automatic-materialization` | `['variants', 'automatic-materialization', idOfPrototype]` |
| `apiOfVariant.getPrototypeConfiguration(idOfPrototype)` | `variants:prototype-configuration` | `['variants', 'prototype-configuration', idOfPrototype]` |
| `apiOfSimulation.list(idOfVariant)` | `simulations:list` | `['simulations', 'list', idOfVariant]` |

Automatic materialization is queried independently from the Variant list and creation requirements. The read-only Prototype configuration reference is also separate: it supplies the workspace's Option Category/Item labels and Origin Definition attribution rules, without turning Origins into creation presets. The creation-requirements response continues to exclude Origin Definitions. Variant create, activation, and annotation mutations do not invalidate the automatic materialization read because they do not change automatic materialization results. Do not encode parent relationships into query identifiers (`prototypes:ofProject`, `variants:ofPrototype`). The identifier names the resource operation; the key parameters establish scope.

## 7. Specta-generated TypeScript names

Specta-generated names are generated transport types, not the naming model for hand-authored application contracts. Preserve Specta's generated `_Serialize` and `_Deserialize` names exactly. Do not hand-edit generated output or weaken `id-match` to accommodate it.

When application code needs a clearer name, introduce a local type alias at the API boundary with a meaningful noun-first name. Use aliases selectively; do not create a second type hierarchy for every generated type. Keep serialization and deserialization phases distinct whenever their shapes differ. A Tauri command result should use the concrete serialized shape when constructing backend-shaped fixtures and mocks.

Generated files must be regenerated from authoritative Rust declarations using the repository's documented exporter. Never rename generated symbols manually as a lasting solution. For Tauri command results, use the concrete generated `*_Serialize` shape: it is the actual resolved wire value, with nullable fields present. Do not redeclare the same fields in a feature model module. Keep Zod schemas as runtime validators typed with `z.ZodType<GeneratedResponse_Serialize>`. Introduce a frontend model only when it represents a genuinely transformed/application-specific concept; a direct alias is appropriate only when it materially clarifies a domain-facing name without copying the generated structure. A fresh exporter run and TypeScript verification remain required after authoritative Rust contract changes when the relevant toolchains are available.

## 8. Project-wide refactoring procedure

For each feature (Projects, Prototypes, Variants, Simulations, and any other Tauri command family):

1. Inventory every command, request type, response type, query, mutation, Zod schema, fixture, mock, and test.
2. Map each request/response type to the operation that consumes or returns it.
3. Identify entity-shaped DTOs, vague summary DTOs, collection wrappers, and composite responses containing unrelated responsibilities.
4. Design operation contracts and their names before changing code.
5. Update Rust command signatures and mapping code first; preserve domain model names and invariants.
6. Regenerate Specta bindings; do not hand-maintain generated files.
7. Update frontend schemas, API adapters, query keys, mutations, routes, fixtures, scenarios, and tests together.
8. Search the entire repository for old names and remove obsolete concepts, comments, docs, and generated references.
9. Verify wire-format compatibility, serialization phases, error handling, cache invalidation, and ownership scoping.

Do not rename database tables, migrations, internal domain types, or Kotlin JSON-RPC contracts merely to match Tauri DTO naming. Change those only when the audit establishes that the same conceptual mistake exists at that boundary and the change is justified independently. A DTO-only refactor must not cause unnecessary persistence migrations.

## 9. Completion criteria

The refactor is complete when every API request/response type has an identified operation and purpose; no type exists solely as an entity mirror; independent read responsibilities have independent contracts and query lifecycles; generated bindings match Rust; frontend schemas and mocks match the wire contract; old names are absent from active code and documentation; and all relevant checks and tests pass without suppressing lint or type rules.


For the current command-by-command baseline and planned migration, see [API Contract Inventory and Migration Map](api-contract-inventory.md).
