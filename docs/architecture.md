# Architecture

This document describes the architecture implemented by the current repository snapshot, the invariants the implementation must preserve, and the areas that remain intentionally out of scope. All paths are relative to the repository root.

The current domain model uses structured Option–Item selections across Kotlin/Ludii, SQLite, Rust/Tauri, and the TypeScript frontend. The frontend consumes checked-in Specta-generated contracts; Rust command and DTO declarations remain authoritative, and generated bindings must be regenerated with the documented exporter after any future contract change.

The central execution invariant is **one active Simulation at a time, with that Simulation's Trials dispatched through Rust-owned logical trial slots**. The preferred scaling candidate is to place eligible concurrent Trials in one reusable JVM. Separate supervised JVM shards remain available as an experimental isolation comparator or fallback, but sharding is not the preferred production topology. Simulations are serialized by a persistent FIFO queue; eligible Trials may overlap inside one JVM, while unverified workloads occupy an otherwise-idle JVM exclusively.

Process count and trial concurrency are separate limits. The default production topology remains one trial slot per JVM. `VOLVELLE_EXPERIMENTAL_TRIAL_SLOTS=2` opts into two local coroutine slots, but same-JVM overlap is allowed only for the exact reviewed default Tic-Tac-Toe source with no Option–Item selections and two Random agents mapped to players 1 and 2. Rust and Kotlin independently enforce this allowlist. All other workloads remain supported through exclusive process-slot leases. Production multi-slot defaults remain disabled pending Phase 6 certification. When comparing equal global slot counts, evaluate same-JVM multi-slot execution before adding JVM shards; retain sharding as a measured isolation option rather than an assumed target. Memory and concurrency safety gates are documented separately in the [backend execution redesign](backend-execution-redesign.md) and [Ludii 1.3.14 concurrency audit](ludii-1.3.14-concurrency-audit.md).

## 1. Application architecture and ownership

```mermaid
flowchart LR
    UI[React and TypeScript] -->|Tauri commands| APP[Rust application]
    APP <--> DB[(SQLite)]
    APP <-->|Content-Length JSON-RPC, lazy startup| SIDE[Kotlin sidecar]
    APP <-->|Multiplexed JSON-RPC, one connection per JVM shard| POOL[Reusable JVM shard pool + trial slots]
    SIDE --> LUDII[Ludii 1.3.14]
    POOL --> LUDII
```

| Layer | Owns | Code |
| --- | --- | --- |
| React/TypeScript | Routes, forms, rendering, UI state, query cache | `client/src/` |
| Rust/Tauri | Validation, domain rules, commands, persistence, queue, scheduler, lifecycle, process supervision | `client/src-tauri/src/` |
| SQLite | Durable entities, immutable Simulation configuration snapshots, logical Trials, physical trial Attempts, FIFO queue, and execution lease | `client/src-tauri/migrations/` |
| Kotlin sidecar | Game source loading/inspection/compilation, game-filtered agent discovery, and selected-agent inspection | `ludii-service/modules/sidecar/` and `:service` |
| Kotlin simulation worker | Executes bounded concurrent trial requests per JVM shard; the service enforces shared-workload eligibility and exclusive fallback | `ludii-service/modules/simulation-worker/` and `:service` |
| Kotlin transport | Shared production JSON-RPC interfaces and DTOs | `ludii-service/modules/transport/` |
| Ludii | Game rules, initialization, player/turn progression, registered agents, and trial mechanics | External `Ludii-1.3.14.jar`; do not modify the JAR |

Rust is authoritative for Volvelle state and workflow. Kotlin adapts Ludii; it does not create Volvelle domain entities, schedule simulations, persist application data, or aggregate results. The Ludii JAR is an external dependency and must not be modified. Integration behavior belongs in Volvelle's Rust/Kotlin code around Ludii's public APIs.

## 2. Domain model

```text
Project
└── Prototype
    └── Prototype inspection (immutable)
        ├── Options
        │   └── Items
        ├── Origin definitions
        │   └── Per-Option base Items and allowed Items
        └── Variants (complete Option–Item selections; zero or more origins)
            └── Simulations
                └── Trials
```

- A **project** owns prototypes. Project names are unique across the database.
- A **prototype** belongs to one project and stores a designer-facing name, notes, normalized `.lud` filename, and exact immutable source text. Its Ludii description is immutable for the entire lifetime of the prototype: there is no source replacement or revision workflow, and none is planned. A changed description requires creating a new prototype. Prototype names are unique within a project.
- A **prototype inspection** is the immutable interpretation of the prototype's Ludii source. It stores declared Options and their Items, plus every named Origin definition. Each Origin definition records a base Item and permitted Items for every Option, so the Default game configuration is derived from the Default game Origin rather than stored separately.
- An **Origin definition** is a durable configuration source extracted from the Ludii description: either `Default game` or a named ruleset. It records one base Item for every Option and, for each Option, whether its selection is fixed or may vary among a declared set of Items. Every Default game definition is fixed. A fixed definition permits only its base Item. A variation definition permits its base Item and the Items declared by its variations. A ruleset's displayed name is its Ludii name; it is not expanded with variation combinations. Origin definitions are independent of compiled Variants and survive Variant deletion.
- A **Variant** is one successfully compiled, complete Option–Item selection for a Prototype: exactly one Item per Option. It stores those selections, a canonical fingerprint, editable name/notes, and activation state. It can be associated with zero or more Origin definitions. Each Variant–Origin pair is unique; its associations are the complete set of definitions that allow that exact selection. Variant names are optional and unique within a Prototype.
- A **simulation** is an independent experimental run associated with a variant. Its execution snapshot includes the variant's immutable source/options, player-to-agent assignments, requested trial count, turn cap, per-agent settings, runtime versions, and internal randomness assessments. Trial game seeds are separate immutable attributes of the individual trial rows, not Simulation configuration. Its name and notes are editable annotations; the execution snapshot is immutable after creation. Identical configurations are allowed and represent distinct runs.
- A **trial** is the independently executable unit. Trials have stable identities/numbers and can finish in any order. Every trial receives a fresh signed 64-bit game seed directly from the operating-system CSPRNG; the seed is persisted before dispatch, immutable, and unique among the Trials belonging to the same Simulation. Separate Simulations may independently use the same 64-bit value. Exactly one logical trial-slot lease owns a running trial at a time; several leases may refer to one JVM process only for a workload admitted by both execution adapters.

Rust validates names and notes by extended grapheme clusters. Project, prototype, variant, and simulation names use the shared name limit (40 graphemes); required names have a minimum of one grapheme. Notes allow 4,000 graphemes. Prototype source filenames are limited to 200 graphemes before normalization and 200 UTF-8 bytes afterward. Source text must be nonblank and is otherwise preserved exactly.

### Prototype inspection, origin definitions, and variants

Kotlin inspection reads Ludii's Option declarations and named rulesets. Its JSON-RPC contract returns each Option's name and Items, each Item's name and nullable description, and one Origin Option definition containing its base Item, fixed/variation mode, and allowed Items. It does not expose Ludii arguments or native setting strings. Inspection does not compile games or expand variation products. The SQLite baseline stores the normalized Option–Item/Origin model, and Rust persists that inspection atomically with prototype creation. The Rust boundary accepts structured Option–Item selections for compilation, game-filtered agent discovery, and trial execution; Ludii-native setting strings remain inside Kotlin.

Initial variant generation compiles only the complete Default game configuration and the base configuration of each ruleset. Identical complete item selections are deduplicated before compilation. Other allowed variation choices are not materialized automatically; a user can explicitly create a complete selection later. If no initial configuration compiles, the prototype and its inspection still persist, and the variant collection is simply empty.

Origin definitions are not variants. A variant may have no matching origin definition, or it may match several. A ruleset variation can therefore be associated with multiple compiled variants, and the same variant may match multiple origin definitions. On every create-or-reuse operation, Rust reconciles the variant's attribution rows to the full set of matching immutable definitions. No primary origin is stored or selected.

Deleting a variant removes its option item selections and origin definition associations but does not delete the prototype's origin definitions. Deleting the prototype removes its normalized inspection data, dependent definitions, and variants.

A Variant configuration fingerprint is a SHA-256 digest of canonical, sorted, length-prefixed Option–Item selection pairs. Configuration identity within one Prototype is the complete selected Option–Item pair for every Option; it is not a simulation run. A simulation may retain a configuration fingerprint for diagnostics or grouping, but it is not unique: repeated experiments with identical settings must remain possible.

#### Rust Variant persistence boundaries

The Rust persistence entry points remain available through `client/src-tauri/src/features/variants/persistence.rs`, which is a small façade over private responsibility modules:

- `materialization.rs` persists immutable Option/Item and Origin-definition data together with automatically generated base Variants.
- `variants.rs` owns Variant insertion, exact-configuration reuse and attribution reconciliation, source reads, and deletion with terminal simulation history.
- `inspection.rs` reconstructs and validates the normalized immutable prototype inspection.
- `listing.rs` loads Variants and their normalized selections and Origin attributions.
- `updates.rs` owns annotation and activation updates.
- `mapping.rs` defines SQLx row projections and converts persisted identifiers, enum values, and Variant rows into domain values.

Keep SQL and transaction boundaries with the operation that owns the invariant. Mapping helpers and row projections stay private to the persistence feature; this is not a generic repository/DAO layer. SQLite constraints and triggers remain authoritative, and this module split does not change the schema or public Tauri contracts.

### Simulation annotations and deletion

Simulation editing changes only `name` and `notes`. Assignments, variant snapshot, agent settings, trial count, turn cap, fingerprints, and trial history cannot be changed through the edit form. Individual trial seeds are immutable persistence attributes and are not editable through the UI.

Deleting a simulation is a domain operation, not a direct row removal. User cancellation is available only after a simulation reaches `paused`; the coordinator then marks its remaining pending trials skipped and preserves completed trial results. SQLite permits deletion only after the simulation is terminal (`completed`, `cancelled`, or `failed`). The simulation's trial history is then removed by the parent foreign-key cascade; standalone trial deletion is prohibited.

### Project deletion

Deleting a project must also remove every descendant prototype inspection, origin definition, variant, simulation, and trial record. This is coordinated because `simulations.id_of_variant` deliberately uses `ON DELETE RESTRICT`: a project cannot be deleted while a descendant simulation still exists.

The project command performs an internal cooperative teardown sequence, distinct from the user-facing paused-only Cancel action:

1. List all simulations reachable through the project's prototypes and variants.
2. Cancel queued simulations without starting them. For an active simulation, request Pause, let all in-flight Ludii trial requests finish and persist their results, wait for the `paused` boundary and released execution lease, then cancel it. Already-paused simulations are cancelled immediately. Wait for each worker-control entry to be released.
3. Begin an immediate SQLite write transaction, confirm that the project still exists, and recheck that no descendant simulation is non-terminal. This second check protects against a simulation created concurrently with the teardown pass.
4. Delete the now-terminal simulation rows explicitly. Each simulation's trial history is removed by its `ON DELETE CASCADE` relationship.
5. Delete the project. The existing foreign-key cascades remove its prototypes, Options and Items, Origin definitions, Variants, Variant activation state, and attributions.

The persistence transaction contains no worker execution and remains short; cooperative worker teardown happens before it begins. The same internal process is used for Variant deletion.

## API operations and response boundaries

API request/response types are contracts for operations, not DTO copies of domain entities. Rust/Tauri command declarations are authoritative; Specta generates the TypeScript transport bindings. Preserve generated `_Serialize`/`_Deserialize` names and use meaningful application-facing aliases only where they improve clarity. Prefer operation-specific request/response names and contextual list projections; do not create entity-mirror DTOs or collection wrappers. The [development guide](development.md#tauri-api-contracts-and-generated-bindings) documents the conventions, generation, and verification workflow.

Prototype and variant data have independent read responsibilities:

- `get_prototype_in_project` returns basic prototype details only.
- `list_variants_in_prototype` returns only variants attached to that prototype.
- `get_requirements_for_variant_creation` returns the Default game Origin definition and Options/Items needed to construct the creation form. The form derives its initial selections from the origin definition's base item relationships; it does not receive a second default-options list.
- `get_configuration_of_prototype` returns the read-only Option/Item and Origin definition reference used by the workspace and variant details. Origin definitions describe provenance; the Default game origin supplies initial selections, while named rulesets are attribution sources rather than selectable presets.
- `update_activation_of_variants` returns no payload; the frontend invalidates and reloads the variant list.

These operations have independent response contracts, query keys, loading/error states, and cache lifecycles. Do not reintroduce a combined variant workspace response or a collection-wrapper API contract. Parent IDs scope operations and query keys; query identifiers name the resource operation (for example, `variants:list`, not `variants:ofPrototype`).
Simulation route identity belongs to the details read projection, not the immutable Simulation aggregate. `ResponseOfSimulationDetails` includes the owning Project, Prototype, and Variant IDs required to construct the existing nested detail URL. The active-simulation link uses that details response, and each waiting-queue record embeds the same projection so its link uses the same authoritative ancestry. The `get_simulation` command and ordered queue listing load this ancestry with joined persistence projections; the coordinator's core Simulation read remains unchanged. Queue listing returns each FIFO row and its ancestry from one ordered join. Queue status deliberately remains a separate lightweight read: it supplies the active Simulation ID, queued count, and live trial-slot occupancy/capacity even when loading the full ordered list fails.

Simulation business operations are exposed through `features/simulations/operations/mod.rs`, which keeps the shared request, summary, queue-status, and error types and re-exports the established operation names. Its implementation is divided by responsibility: `creation.rs` owns creation, annotation updates, and deletion; `reads.rs` owns entity/list/history reads and summary aggregation; `queue.rs` owns FIFO listing, activation, and queue status; and `lifecycle.rs` owns Simulation transitions and trial start/claim/finalization/skip operations. The preserved operation tests live in `operations/tests.rs`. These modules continue to delegate to the existing persistence API; SQL and transaction ownership remain in `features/simulations/persistence/`.

## 3. Persistence and database invariants

SQLite runs in WAL mode with an eight-connection SQLx pool and a five-second busy timeout. WAL supports concurrent readers, while SQLite intentionally serializes writers. Volvelle therefore persists only meaningful domain boundaries: Simulation lifecycle changes, atomic trial claims plus Attempt creation, and trial result plus Attempt completion. No transaction is held across JSON-RPC, coroutine waits, Ludii execution, or move playback. Intermediate moves, AI decisions, search trees, slot occupancy, process handles, and live telemetry remain in Rust/Kotlin memory; large diagnostic outputs belong in files with a durable catalog only when that feature is introduced.

`trials_of_simulation` is the logical work ledger. `trial_attempts` is the physical execution ledger. A process UUID and slot index are attributes of an Attempt, not of the logical trial and not live database-managed leases. A process may have several running Attempts, but one logical trial may have at most one running Attempt. Startup recovery closes active Attempts as `interrupted` while marking the logical trial failed. Trial responses contain no process identity; callers that need execution attribution query Attempt history.

Rust owns validation and uniqueness. Names are normalized to Unicode NFD, full case-folded, and normalized again for canonical uniqueness keys. SQLite foreign keys and indexes enforce ownership and uniqueness. Triggers prevent updates and direct deletion of immutable prototype source, Options and Items, Origin definitions, Origin allowed-Item rows, Variant selections, and Variant–Origin attributions; they also enforce complete inspection/selection boundaries, simulation execution configuration, queue/lease consistency, and trial lifecycle constraints. Prototype inspection rows are inserted only through the atomic prototype-creation persistence operation; no separate completion marker or post-creation insertion workflow exists. Variant–origin associations are reconciled from the immutable definitions during every create-or-reuse operation.

The current SQLx schema is created directly by `001_initial_schema.sql`; the previous database was dropped before Phase 3.5, and the obsolete second migration was removed. The logical trial row has no process/slot columns. `trial_attempts` records process-instance UUIDs and slot indexes, with a non-unique process lookup index and a partial unique index allowing at most one active Attempt per trial. Trial rows and responses contain no process identity. A claim returns the exact Attempt ID, and every terminal update targets that Attempt ID in the same transaction as the logical trial update. SQLite WAL and short claim/result transactions allow concurrent readers and bounded serialized writes; live execution state remains in Rust/Kotlin memory. The storage boundary and schema decisions are documented in [Persistence and artifact storage redesign](persistence-redesign.md).

The current schema retains normalized Options, Items, Origin definitions, Variants, selections, and Origin associations. Inspection data is reconstructed from normalized relationships; Variant configuration is represented by selected Option–Item pairs, and default selections are derived from the Default game Origin. Before public release, `001_initial_schema.sql` is the only canonical schema and may be edited directly. Local databases are disposable and should be reset when the schema changes; do not add compatibility migrations or preserve development data. Introduce forward migrations only after released user data requires an upgrade path.

Important database guarantees:

- At most one simulation owns the global execution lease.
- A simulation keeps the lease while active work is being resolved, including transitional states.
- A paused, queued, or terminal simulation does not own the lease.
- Queue order is persisted and survives application restart.
- Multiple trials of the active simulation may be `running` concurrently.
- A trial number is unique within its simulation. The transitional schema records the JVM process instance on the trial row; several running trial rows may share one process ID. The target schema moves process/slot attribution to `trial_attempts`.
- Simulation execution configuration is immutable after creation.
- Simulation deletion requires a terminal status; trial history is deleted only as part of its parent simulation's deletion.
- Project deletion cannot bypass simulation lifecycle coordination: descendant simulations must be terminal and have released worker controls before their rows are deleted.
- Project deletion rechecks descendant simulation states under an immediate SQLite write transaction before removing terminal simulation history and the project hierarchy.

Project, Prototype, and Variant persistence use SQLx runtime query APIs with parameter binding. Their query behavior is verified by integration tests against temporary databases initialized through the canonical migration path in `connect_database`; this exercises the actual SQLite columns, unique indexes, foreign keys, and triggers rather than a parallel test schema. Row reconstitution rejects malformed identifiers, non-normalized names/source filenames, and canonical-name keys that do not match the stored name. Duplicate-name errors are reserved for the relevant canonical-name unique indexes; Variant fingerprint collisions use their dedicated domain error, and unrelated unique violations, such as primary-key collisions, remain storage failures.

Use short, atomic write transactions for lease changes, trial claims, finalization, prototype-plus-materialization insertion, and deletion. Never hold a SQLite transaction while a Kotlin worker executes a trial.

## 4. Application routes and frontend composition

The TanStack Router route tree is generated from `client/src/routes/`. The root route is a small, data-independent Overview page that provides a stable recovery destination. The global simulation queue has its own page at `/simulations/`, with a parent route that owns its development-aware queue-data loader.

| Route | Page |
| --- | --- |
| `/` | Static Overview page and workspace navigation |
| `/simulations/` | Global simulation queue and live Usage indicators |
| `/projects` | Project collection and search |
| `/projects/create` | Create a project; successful creation opens its details page |
| `/projects/$idOfProject` | Project details and prototype collection |
| `/projects/$idOfProject/prototypes` | Redirects to project details, where the prototype collection is displayed |
| `/projects/$idOfProject/edit` | Edit project |
| `/projects/$idOfProject/prototypes/create` | Create prototype |
| `/projects/$idOfProject/prototypes/$idOfPrototype` | Basic prototype details and independently loaded variant workspace |
| `/projects/$idOfProject/prototypes/$idOfPrototype/variants/create` | Create a variant using independently loaded creation requirements |
| `/projects/$idOfProject/prototypes/$idOfPrototype/edit` | Edit prototype annotations |
| `/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant` | Variant details, configuration, activation, and simulation table |
| `/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant/edit` | Edit variant annotations |
| `/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant/simulations/create` | Create a simulation for the variant |
| `/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant/simulations/$idOfSimulation` | Simulation details, results, and lifecycle actions |
| `/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant/simulations/$idOfSimulation/edit` | Edit simulation name and notes |
| `/settings` | Appearance and machine-local Performance settings |

The prototype variant workspace reads two concerns independently: `variants:list` supplies the variant collection, and `variants:prototype-configuration` supplies read-only Option/Item and Origin definition labels. Those reads retain separate query keys, cache lifecycles, loading states, and retryable errors; a failure in one does not suppress the other. The manual variant creation route uses a third independent read, `variants:creation-requirements`, and blocks only on that operation; it does not wait for the workspace reads or bundle them into a combined response. Its form initializes one Item selection per Option from the Default game configuration, defaults workspace inclusion to Included, and submits stable Option/Item IDs; the user may choose Hidden instead. The frontend does not expand combinations or expose ruleset/origin selectors. A newly created variant opens its details page. An idempotent reuse result opens an informational Dialog that either navigates to the existing variant or returns to the still-populated form without changing the existing variant's annotations or activation. Compilation and validation failures retain form state. Project creation likewise navigates to the newly created project's details page; prototype and simulation creation already follow that behavior.

Simulation routes are nested under the owning variant so the project/prototype/variant context remains available for breadcrumbs and navigation. The `simulations/route.tsx` file provides the nested route outlet; `simulations/create/route.tsx`, `simulations/$idOfSimulation/index.tsx`, and `simulations/$idOfSimulation/edit/route.tsx` implement the create, detail, and edit pages. A simulation detail/edit route validates that the simulation belongs to the variant named by the URL.

### Frontend boundaries and refactoring

The frontend is **route-first for UI composition, feature-first for domain behavior, and shared-first for generic infrastructure**. `routes/` owns each screen and the components that exist to render that screen. `features/` owns domain models, data access, validation, mutations, and reusable domain workflows. `shared/` owns stable application-wide primitives and infrastructure. `app/` owns application startup and genuinely cross-route composition, not individual page content.

#### Folder semantics

The route tree is also the primary UI ownership tree:

- Every URL segment is represented by a directory, and the route definition lives inside that directory. Use `route.tsx` for the directory route and `index.tsx` for its index child. For example, `/projects/create` is `routes/projects/create/route.tsx`, `/projects/$idOfProject/edit` is `routes/projects/$idOfProject/edit/route.tsx`, and `/projects/$idOfProject` is the index child `routes/projects/$idOfProject/index.tsx` under its parent `route.tsx`.
- `routes/index.tsx` defines the static Overview page at `/`. It deliberately has no data loaders or feature-specific dependencies so it remains a dependable destination from unknown-error and not-found states.
- The global simulation queue page is `/simulations/`, defined by `routes/simulations/index.tsx`; `routes/simulations/route.tsx` provides the parent outlet and owns the queue-status and ordered-list loaders. The page composes queue and queue-status query state directly through `useQuery` and `stateOfQuery`. Its substantial Usage, Active simulation, and Waiting queue sections live in the route-colocated `-sections/` directory; each section owns the secondary reads and loading/error presentation it needs. Active simulation shows a status badge only when active details are available, and Waiting queue shows its count in a secondary Badge pill.
- A route file owns URL parameters/search, loaders, route-level validation, and the page component registered with TanStack Router. Define the page and its small local components directly in that route file; only extract substantial or independently meaningful implementations into colocated `-` files/directories.
- Route-specific components, tables, columns, filters, mobile rows, and forms live beside their owning route. Components used only within one page should normally be defined in that page module, kept unexported, and split into more files only when they have a meaningful independent responsibility or make the page module materially harder to navigate.
- For larger route implementations, use files or subdirectories beginning with `-` (for example, `-details/` or `-create/`). TanStack Router excludes these from route generation, so they provide colocation without creating URLs. Put cross-page helpers under the nearest common route's `-shared/` directory when their consumers belong to the same route subtree.
- `features/<feature>/data-access/` owns feature API adapters, TanStack Query definitions, mutations, and runtime schemas for backend responses.
- `features/<feature>/model/` contains domain definitions, constants, options, and pure utilities. It must not depend on React, routes, or backend execution.
- Feature `forms/` directories should contain domain form schemas and other non-route form rules. Actual form UI and single-route fields belong beside their route. If a form UI is intentionally shared by several routes, place it under their nearest common route directory. Keep a route-specific form façade responsible for form context, validation and submission, and extract substantial cohesive field groups beside it (for example, Simulation definitions and player assignments under the Simulation create/edit route’s `-shared/` directory).
- Feature `hooks/`, `state/`, and `development/` are reserved for domain workflows/state and feature-owned development fixtures/adapters. Route-specific UI hooks and view models belong beside their route.

Create a folder only when it has real contents. Do not recreate `pages/`, `tables/`, or `views/` under features as generic UI buckets. A component should not be moved to `shared/` merely because it is technically reusable; it must have multiple real consumers or be a stable cross-feature primitive.

Shared UI follows the same responsibility-first rule. `shared/components/` groups reusable visual composition by domain (`collections/`, `feedback/`, `layout/`, `navigation/`, and `resources/`); `shared/providers/` owns application context providers; `shared/forms/` separates generic `fields/`, `controls/`, and `layout/`; and `shared/api/`, `shared/development/`, `shared/mutation/`, `shared/query/`, `shared/router/`, `shared/hooks/`, and `shared/lib/` retain their infrastructure boundaries. One scenario runtime in `shared/development/` serves route, query, selected form-mutation, and machine-resource event overrides in development. The adapters load their scenario implementations only behind Vite's compile-time development flag; the production build asserts that scenario/runtime/fixture modules are absent. The central development scenario registry remains `app/composition/scenarios.example.ts`; reusable query overrides and screen/domain scenario groups are organized in its colocated `app/composition/scenarios/` directory. This is cross-feature fixture composition, so lower-level shared modules never depend upward on `app/` or on feature modules. This tooling catalogue is distinct from application API/domain contracts. See the [Development guide](development.md#frontend-development-override-scenarios) for scenario selection, supported states, and fixture workflows. Prefer importing directly from the defining module rather than introducing barrel `index.ts` files for convenience.

#### Import boundaries

The dependency direction is an architectural convention reviewed when changing module ownership and imports; the repository does not use a custom architecture-check script. Keep these boundaries explicit in code review:

- `shared/` must not import from `app/`, `routes/`, or `features/`.
- Routes may import from `features/` and `shared/`; features must never import route modules. A feature should not know which route renders it.
- A feature may import its own modules and `shared/`, but should not import another feature or `app/`.
- `app/composition/` is reserved for genuinely cross-route/cross-feature composition. Page-specific composition belongs beside its route, not in `app/`.
- Feature `model/` modules remain framework-independent and should not depend on that feature's `data-access/`, UI layers, or React/TanStack React packages.
- Feature `data-access/` modules should not depend on routes, page components, or UI orchestration. A feature data adapter may use its own `development/` mock implementation.
- Import from the defining file rather than a directory barrel. Avoid adding `index.ts`/`index.tsx` files solely to shorten imports.

Unit tests may import the feature or entity definition needed to exercise a shared classifier; production module dependencies should still follow the boundaries above.

`client/src/shared/components/ui/` keeps low-level primitives close to upstream shadcn components. Prefer composing them from `feedback/`, `layout/`, or feature components rather than adding application-specific behavior to individual primitives. Changes to shared semantic or accessibility defaults (for example, avoiding an implicit assertive live-region role or using semantic heading and description elements) belong in the primitive when they consistently benefit every consumer; route-specific presentation and announcement policies belong in higher-level components.

### Entity and resource terminology

Use **entity** when referring to a domain object and its data/behavior: project, prototype, variant, or simulation. Feature definitions, validation, API contracts, form state, and entity collections use this term (`FormOfEntity`, `useFormOfEntity`, and `DataTableOfEntities`).

Use **resource** when referring to an entity as an addressable item in the navigation and detail-page composition. Breadcrumbs, ancestor hierarchies, mobile collection rows, resource actions, and resource-detail sections use this term (`BreadcrumbsOfResource`, `ActionsOfDetailsOfResource`, and `SectionOfDetailsOfResource`). A resource is not a different domain object from its entity; it is the same object viewed through its route/navigation role. Use **of** for type, ownership, and composition relationships (`FormOfEntity`, `SectionOfDetailsOfResource`); reserve **for** for purpose (`DialogForResourceDeletion`). Keep these terms distinct rather than alternating them in names for the same responsibility.

### Page and form composition

A route page is the screen-level composition boundary. It owns the page header, breadcrumb hierarchy, page width, route-specific context, and the arrangement of page content. The route file should be the first place a developer looks when editing a screen; keep its page component there, or in a colocated `-` file when the implementation is large. A feature/domain form owns form state, validation, fields, and submission UI; it does not render or impersonate a page.

Use the query-state model from `shared/query/state-of-query.ts` when a section or page renders query results. It distinguishes initial loading, initial failure, successful data, and idle/disabled queries; when a background refetch fails, it preserves the last successful data and exposes `refreshError`. The owning route or section handles query orchestration and the query-level states: use layout-matched skeletons for initial loading, retryable error feedback when no usable data exists, and a refresh warning when cached data remains usable but may be stale. An idle state is not an empty result. Handle it as a normal state only when the owning query is intentionally disabled for the current branch (for example, agent configuration before any agent is selected or the development-only prototype-configuration idle scenario); otherwise group `idle` with `default` and throw an unexpected-state error rather than returning `null` or displaying an empty state. For shared entity tables, pass successful data through to the table and let it distinguish an empty source collection from search results with no matches; keep resource-specific empty states with their owning feature. Empty states are shown only after a successful response confirms there is no content. Do not introduce a universal render-prop query component that hides these decisions or TanStack Query's cache semantics.

Use `tabular-nums` for user-visible numeric values that users compare or scan: counts, indices, player numbers, durations, percentages, limits, result statistics, and numeric form inputs/counters. Apply `tabular-nums` only to the numeric glyphs (and mathematical separators such as `/` or `.`): wrap those characters in a dedicated span when they appear alongside labels or units. Keep words, unit suffixes, and other prose outside the span. Dates, opaque identifiers, and arbitrary text do not need tabular numeral styling.

Keep wrappers only when they provide a stable semantic contract or meaningful adaptation (for example, a feature-configured table or a route fallback adapter). A centered page is a presentation variant of `Page`, not a separate wrapper. Remove wrappers that only forward props or split a single component's conditional content without adding a reusable responsibility. Prefer composing sections and states directly when there is only one consumer and no meaningful boundary. Name components after the specific UI role they actually render. Use `SectionOf...` for components that render a genuine `Section`; otherwise prefer a descriptive head noun such as `OverviewOf...`, `CollectionOf...`, or `ViewOf...` followed by the appropriate prepositional relationship. Do not introduce a combined variant workspace API/domain model or a collection wrapper; the development scenario catalogue is a separate tooling concept. Avoid generic `ContentOf...` names when the composed content has a more specific role. A detail-page component should own its complete page composition when it owns the screen; do not pass a page's only route-specific section through `children` merely to keep it outside the page component.

Create/edit pages therefore compose an explicit `Page` around a feature form:

```tsx
<Page breadcrumbs={breadcrumbs} title="Edit project">
  <FormOfProject ... />
</Page>
```

The shared form infrastructure follows the same separation:

- `useFormOfEntity` creates a TanStack Form instance and connects validation, submission, optional server-field errors, and success behavior. Each feature supplies `getNameOfRecord` so the shared submission flow can display a useful label even when an entity has no required `name` field (for example, an unnamed variant).
- `form.FormOfEntity` adapts TanStack Form state (including dirty/submitting state) and renders the native HTML `<form>`, fields, Cancel/submit actions, and accessible submission status. It deliberately does not render a `Page`, heading, or breadcrumbs.
- `LayoutOfFormOfEntity` is the presentation boundary for that form. The route definition owns the `Page` composition; small page-local components remain private declarations in the route module.
- Feature forms compose semantic `FieldSet`/`FieldLegend` groups. The shared form layout provides the one outer `FieldGroup`; feature forms should not add redundant nested groups.
- Shared field components standardize labels, control state, validation messages, and accessibility.
- A route owns parameter extraction, search state, query loading, relationship validation, and navigation. Its page component owns the screen composition, `Page` layout, page-level actions, and breadcrumbs. Keep route-specific subcomponents in the same file as unexported declarations when they are only used there; colocate a separate `-` module only for a substantial or independently meaningful implementation.

The shared `Page` also establishes the `page` container (`@container/page`). Page-owned and route-level responsive styles must reference that named container explicitly (for example, `@md/page:`); do not use viewport breakpoint variants such as `sm:`/`md:` or unscoped container variants for page content. The application shell and components exclusively responsible for the header/sidebar may use their own viewport behavior, and the shadcn components under `shared/components/ui/` retain their upstream responsive implementation.

Prefer `flex-wrap`, flexible bases, and intrinsic grid sizing when content can simply reflow. Reserve `@…/page` queries for meaningful presentation changes whose behavior genuinely depends on the available page width, such as switching a data table between desktop rows and mobile cards or selecting a compact breadcrumb presentation.

Use the shared `Page` as every screen's main layout. Its `width` variant (`limited` or `full`) controls the content column, and its `contentLayout` variant (`standard` or `centered`) controls the main content arrangement. No separate frontend-layer inspection or refactoring-plan document is included in this repository snapshot; current ownership and composition conventions are recorded here. Use `<Page contentLayout="centered">` for full-page feedback states; do not introduce a forwarding wrapper for this presentation. The centered layout retains its current `@2xl/page:pb-13` spacing compensation pending a separate review of viewport-centering strategy. `Section` is used only for a genuine semantic/content section within a page. A simple page does not need an arbitrary `Section` wrapper: its own `Page` heading, breadcrumbs, and content already provide the structure. Do not introduce another page-layout system. Route-level loading, not-found, and error adapters compose feedback states directly inside `Page`.

#### Route and data-loading policy

The application Router uses `defaultPreload: "intent"` for every route and `defaultPreloadStaleTime: 0` because TanStack Query is the single owner of backend-data freshness. Keep intent preloading globally; opt a route out only if its loader initiates expensive work that should not start on hover or focus.

Choose the loading owner from the role the data plays in the screen:

- **Required to identify or validate the URL:** load it in the matched route or parent route with `loadEntityWithDevelopmentState`. This blocks the route transition, classifies missing entities as Router not-found states, and primes the query cache. Child pages read the cached entity with `useSuspenseQuery`.
- **Required before a page can be rendered:** load it with `loadQueryWithDevelopmentState` in the route loader and return the result as loader data. Simulation agent discovery is an example because the creation form cannot be meaningfully rendered without the player count and compatible agents.
- **Shown in a page section but not required for the page shell:** start it with `startQueryWithDevelopmentState` in the route loader without awaiting the query result. The loader returns immediately after starting the request; the page/section observes the same query with `useQuery` and owns its skeleton, empty, and retryable error feedback. The simulation queue route, project collection, project prototypes, variant simulations, and simulation summary/trial history use this pattern.
- **Conditional or later content:** start it in the owning component with `useQuery`, usually with `enabled` or another explicit condition. The prototype variants tab is an example: do not fetch tab content before it is selected. For sections that are visible immediately but not required for the page shell, the route can start the same query non-blockingly so the request begins during navigation without delaying rendering.

For the prototype variant workspace and manual creation route, preserve these concrete boundaries:

| Query identifier | Consumer | Loading responsibility |
| --- | --- | --- |
| `prototypes:detail` | Prototype parent route | Blocking resource identity and basic prototype details |
| `variants:list` | Variants workspace tab | Independent collection query; loading, empty, and error states belong to the tab |
| `variants:prototype-configuration` | Workspace and variant details attribution labels | Independent read-only reference query; it is not creation input |
| `variants:creation-requirements` | `/projects/$idOfProject/prototypes/$idOfPrototype/variants/create` | The only blocking variant-specific read for the creation page |

These independent read boundaries and query-key conventions are part of the current architecture. Keep them separate when changing the API or workspace.

A route loader should not await a secondary collection merely to populate the query cache. Doing so delays the `Page` chrome and turns a section-level failure into a route transition failure. Conversely, avoid moving URL-defining entity loads into ordinary `useQuery` calls after the page has rendered: parent loaders should establish the resource hierarchy before child screens render. `useSuspenseQuery` is appropriate when data is fundamental and guaranteed by a matched loader, or when a deliberate local Suspense boundary is the desired loading behavior. TanStack Query's Suspense hooks do not throw a refetch error when cached data exists, so call `throwIfQueryHasError` after all hooks in a component to forward a settled error to the Router error boundary. For independently recoverable sections, prefer `useQuery` plus `stateOfQuery` so failures remain local to that section.

The router's default pending component is the feedback surface for blocking route loaders. Local query skeletons are for non-blocking page sections. Do not stack a route-level spinner and a second page-level spinner for the same request. An initial query failure uses retryable loading-error feedback. A failed background refresh keeps the last successful data visible and adds a `DataRefreshWarning` with Retry and expandable technical details. Confirmed not-found responses remain authoritative and must not be hidden by cached data. Empty states are shown only after a successful response confirms there is no content.

#### Collection and table composition

The shared collection table has two application-facing layers over the TanStack Table engine:

- `DataTableOfRecords<TData>` is the generic record-table composition. It accepts a record type, column definitions, a stable `getRowId`, loading/skeleton configuration, search and filter controls, sorting, pagination, responsive presentation, and optional toolbar/results/empty-state renderers. Use it for tabular records that are not Volvelle entities, such as simulation trial history.
- `DataTableOfEntities<TData>` is the convenience layer for entity collections. It adds entity-aware search labeling and empty-search feedback, requires the entity collection's search controls, and uses the mobile-card row presentation. It delegates the actual table behavior and layout to `DataTableOfRecords`.

Page-specific column definitions, filters, mobile rows, and table compositions belong beside the route/page that renders them. Keep them private in the page module when they have one consumer. If a table presentation is genuinely shared by several routes in the same resource subtree, place it under their nearest common route's `-shared/` directory. Generic table mechanics remain in `shared/components/collections/data-table/`; feature data-access and domain models do not own route-specific table UI. Use the generic record table rather than making a non-entity record pretend to have an entity name, notes, or a mobile resource-card representation.

Use a semantic description list (`<dl>` with `<dt>` terms and `<dd>` values) for descriptive name/value information such as resource details, configuration fields, and aggregate metrics. `ListOfDescriptionEntries` provides the shared semantics and typography; the consumer defines its own grid columns and responsive layout. Use a real table when the data represents repeated records with comparable fields, such as player assignments, player results, or trial history. Do not model a record collection as a description list.

#### Feedback and query states

Feedback states are content components, not page components. `Feedback` is the shared vertical presentation for successful empty states, warnings, and errors. Its CVA-backed `tone` (`primary`, `muted`, `warning`, or `destructive`; default `muted`) expresses the semantic state, while its `border` (`none`, `simple`, or `dashed`; default `none`) controls the container treatment. The independent boolean `assertive` property controls whether the message is announced through an assertive alert; it defaults to `false` and is never inferred from `tone`. Consumers explicitly choose the tone, border, and announcement behavior. Use assertive announcements for failures triggered by the current user interaction, not for feedback already present when a page or section is rendered. Optional children render below the message so recovery actions and diagnostic details remain in the same vertical flow. `StateOfPendingContent` is deliberately separate: it renders only a centered spinner and label with a polite status announcement.

A full-page not-found or error state must not leave the user stranded. Entity-specific not-found and loading-error states receive an explicit `ReturnToParentAction` link from the owning route boundary; loading errors retain Retry as well. The destination is supplied by the route, not inferred from an entity name: Project detail states return to the projects collection; prototype detail states return to the project; variant detail states return to the prototype's variants tab; simulation detail and creation states return to the variant; and edit-route errors return to the edited entity's detail page. The global not-found and unexpected-error states return to `/`. These state-only pages use a return action rather than adding a breadcrumb hierarchy to an otherwise empty page. Section-level query errors do not add a parent-navigation action when the page's normal navigation and surrounding content remain visible.

Use `Feedback` with the `muted` tone for successful empty results and unavailable content that has a distinct explanation; use `primary` for first-record creation prompts. Use `StateOfDataLoadingError` when a query has no usable data, and use `Feedback` with the `destructive` tone for actionable inline failures such as form submission, lifecycle actions, deletion, or workspace mutations. Use `warning` when stale data remains visible after a failed background refresh. Keep failure feedback beside the controls or content needed for recovery. Persist domain failures as normal resource content rather than transient notifications. Notification helpers in `shared/components/feedback/notifications/` are reserved for transient confirmations and non-critical post-success navigation feedback; actionable errors must not be communicated only through a toast.

#### Error reporting and diagnostics

User feedback and developer diagnostics are separate responsibilities. Feedback components explain what happened and provide recovery actions; `shared/diagnostics/report-error.ts` emits controlled developer diagnostics. Do not add ad hoc `console.error` calls. Report technical failures at the first boundary that has enough context, and rely on the reporter's cause-chain-aware deduplication when the same underlying failure is later wrapped or displayed by query, alert, or route feedback.

Expected domain rejections (validation, duplicate names, not-found, incompatible configuration, and other explicitly classified business outcomes) do not produce console errors. Operational backend error codes, transport/IPC failures, malformed command responses, API response-schema mismatches, and unexpected route/action exceptions are reported once with safe context such as feature, command identifier, operation, resource, and boundary. Unknown backend error codes default to reportable until they are explicitly classified as expected domain outcomes. Abort errors are not reported.

`ErrorFromCommandTransport`, `ErrorFromCommandApi`, `ErrorForInvalidCommandResponse`, and `ErrorForInvalidApiResponse` preserve their underlying cause or validation information. `ErrorDetails` presents sanitized, copyable diagnostic details without stack traces or rejected response payload values. The full Error object and cause chain remain available in the browser console. Never include request/form values, complete response bodies, or other potentially sensitive user data in reporter context. `Feedback` and the state components (`StateOfDataLoadingError`, `DataRefreshWarning`, and `StateOfUnexpectedError`) use the shared reporting hook; do not add a second logger at their callers.

`DialogForResourceDeletion` stays open after a failed deletion and shows its error in the dialog so the user can inspect details and retry. On success it closes, displays success feedback, and then runs the caller's navigation callback. A navigation failure after a successful delete is reported separately; it does not imply that deletion failed.

Use `stateOfQuery` from `shared/query/state-of-query.ts` to distinguish initial loading, initial failure, successful data, stale data after a failed refresh, and idle/disabled queries. Keep stale data visible with a refresh warning and Retry action. A resource-specific not-found classifier may override stale data because a confirmed deletion is authoritative. Keep these decisions in the owning page or section rather than hiding them in a universal query renderer.

`loadEntityOfRoute` loads and returns the typed entity data while preserving feature-specific load-error and Router not-found classification. Parent/child route loaders should validate relationships against that returned data rather than immediately querying the same cache entry again. Variant child routes use `useVariantRouteContext` to compose the shared project and prototype context needed for page breadcrumbs and navigation; variant data, creation requirements, and prototype configuration are separate reads.

Prototype domain definitions, API access, and response schemas stay inside `features/prototypes/`. Prototype-specific UI such as `.lud` file selection, asynchronous reading, clear/error state, prototype tabs, source download, and the overview/variants content belongs beside the prototype routes. `usePrototypeTabPreference` is route-local because it coordinates the prototype detail screen: URL search is authoritative, and local storage is only the initial fallback when the URL has no tab.

Variant activation domain calculations and persistence-facing behavior stay inside `features/variants/`; route-specific draft state and the `ProviderOfVariantWorkspaceState` live beside the prototype variants workspace in `routes/projects/$idOfProject/prototypes/$idOfPrototype/-variants/`. The provider is mounted by the prototype parent route above its tab content, so staged activation and the selected included/Manage view survive the prototype Overview/variants content unmounting. The route-local workspace owns its panel, table, columns, filters, mutation feedback, and sticky actions. A failed save leaves the staged activation map intact, while a successful save installs the returned variant-list state as the new baseline.

Simulation creation loads compatible agents in the TanStack Router route loader through `loadQueryWithDevelopmentState` and returns the discovery result as loader data. The initial discovery response is deliberately limited to player count and compatible registered-agent names; the richer Ludii discovery record stays in Rust for create-time validation and execution-snapshot construction. The route's pending UI owns loading, and its error boundary handles discovery failures. The route-local creation page renders `StateOfUnavailableAgents` when discovery succeeds but finds no compatible agents, and composes the loaded player count/agent names with the create mutation and navigation. The shared `FormOfSimulation` lives under the simulations route's `-shared/` directory and is used by both creation and editing, following the same create/edit form pattern as Projects, Prototypes, and Variants. Its create mode owns player assignments, agent configuration inspection, trial count, and turn limits; its edit mode exposes only the required simulation name and notes, because the execution snapshot is immutable. The create-mode `useAgentConfigurationsForAssignments` hook derives distinct, sorted agent names from the current player assignments and inspects only those names; no configuration inspection runs before an agent is selected. TanStack Query caches each Variant/selected-agent combination. The edit mode does not load agent configurations. Create/edit forms do not add a second header-level submit action; the shared form layout owns the actions at the bottom of the field group.

### Simulation UI surfaces

- The global simulation queue page (`/simulations/`) has a compact Usage section for system CPU utilization, system memory usage, and active trial-slot leases versus effective global trial-slot capacity. CPU and memory arrive through the periodic `machine-resource-usage` Tauri event; queue status refreshes every two seconds to keep slot occupancy current. The same queue-status projection (active Simulation ID, queued count, and live trial-slot occupancy/capacity) remains separate from the ordered queue records, so status and a fallback queue count are available even when loading the detailed waiting list fails.
- The simulation-queue route and collection routes start their first visible queries from Router loaders without awaiting the results. The root Overview route is data-independent and has no loader. The project-list page renders its `Page` shell immediately while its table loads independently. Project, prototype, variant, and simulation detail routes wait for their primary resource data before rendering the page; their attached collections and independently useful sections start in parallel and render their own skeletons, retryable failures, and empty states. Simulation summary/results and trial history do not block simulation detail.
- Query state distinguishes an initial failure from a failed background refresh. When no successful value exists, the affected resource or section renders a retryable loading-error state. When cached data exists, it remains visible and a `DataRefreshWarning` offers an explicit retry; this also applies to primary resource and ancestor queries on detail, edit, and creation routes. A confirmed not-found response remains authoritative and must not be hidden by stale cached data.
- Feedback is scoped to the failed operation or data dependency. Primary resource failures may replace the resource page, independent section failures replace only their section, lifecycle/form/deletion failures remain next to the controls needed to recover, and persisted domain failures remain part of the resource's content. Toasts are reserved for transient confirmations and non-critical navigation feedback, not as the only record of an actionable failure.
- `Feedback` is the shared vertical feedback surface. Destructive feedback uses an assertive announcement by default; callers may disable it when a separate polite status announcement already communicates the state. Technical details and their interactive disclosure control sit outside the live region. Loading and refresh messages use polite status announcements; pending content exposes `aria-busy` separately so the live announcement is not suppressed.
- Project details compose the project description list with the prototype list. Prototype details show only basic prototype information. The variant workspace independently loads the variant list and a read-only prototype configuration reference (Options/Items and Origin definitions). Creation requirements remain a separate read used by the Create variant route; they include the Default game origin only to derive initial selections. Other origin definitions remain attribution rules, not selectable presets. The variants collection path redirects to prototype details because the variants workspace is part of that page. Likewise, the simulations collection path redirects to variant details because simulations are presented within their owning variant. Initial automatic base-variant generation runs during prototype creation: successful base configurations are persisted as variants, while failed attempts are written to structured logs. A prototype and its inspection remain valid even when none of its base configurations compile; the variants tab still offers manual variant creation. In the workspace, the included table may be empty because every variant is hidden; that is a user-controlled view state, not a separate API or domain concept. A table with data but no filter matches uses filter-specific empty feedback. Variant details show configuration and simulations belonging to that variant in the shared DataTable system.
- Simulation details use the simulation name as the page title and expose Edit plus Delete only for terminal simulations. The detail composition contains Status and lifecycle actions, resource notes/creation time, trial progress, Configuration, Player assignments, Results, and trial history.
- Descriptive name/value data uses `ListOfDescriptionEntries` (`<dl>`, `<dt>`, `<dd>`). Trial progress status counts and configuration properties use that pattern. Aggregate result metrics use a description list; the per-player results are a table. Player assignments are one table row per Ludii player position, so their height does not grow as a vertical stack when games have many players.
- Trial history uses `DataTableOfRecords<TrialInSimulationHistory>`, not `DataTableOfEntities`: trials are records, not named resource entities. The table supports text search across trial number/status/winner/duration/details, a status filter, trial-number sorting (descending initially), client-side pagination (20 rows per page), filtered-result counts, a horizontal-scroll layout, and a table skeleton during loading. An initial query failure replaces only the trial-history section with retryable feedback; a failed background refresh preserves cached records and shows a refresh warning. The current trial query loads the trial history as a whole; pagination is client-side, not server-side.
- Simulation editing exposes only name and notes. Individual Simulation deletion is limited to terminal states and removes its trial history. Deleting a Project or Variant coordinates internal queued cancellation and cooperative pause/drain of active execution before removing nested simulation history.
- The simulation queue route reads queue status, ordered waiting simulations, active simulation details, and active progress through separate TanStack Query projections. Its route-local sections use the shared `stateOfQuery` helper and switch-based rendering directly, rather than maintaining a queue-specific view-model hook. Separate projections preserve independent loading, initial-error, and background-refresh states; `useSimulationDetails` remains beside the simulation detail sections and owns summary/trial queries and lifecycle mutations. Event invalidation refreshes summary and trial history as trial results and terminal transitions commit; the same query options also reconcile on window focus and reconnect.
- The Rust backend emits the scoped global Tauri event `simulation-data-changed` after committed Simulation-related mutations, carrying optional Simulation/Variant identifiers and invalidation scopes; the payload is a hint, and query commands remain authoritative. A single app-level frontend listener batches same-turn events and invalidates only affected TanStack Query prefixes: queue/status, Simulation detail and its Variant list, trial history, and summary. The listener awaits registration and releases the unlisten function on unmount, including when registration resolves after unmount. Runtime Simulation queries reconcile on focus/reconnect; the global queue-status query additionally refreshes every two seconds so the Usage section can display current trial-slot occupancy. The backend also retains the payload-free `database-changed` event for non-simulation data flows. A native filesystem watcher monitors the database directory and directly watches the main SQLite file and existing WAL/SHM/journal sidecars. It re-arms file watches after sidecar creation or replacement, then compares `PRAGMA data_version` on a dedicated SQLite connection; it coalesces filesystem notifications, emits a broad scoped invalidation for a commit from another SQLite connection, wakes the local FIFO scheduler to re-read SQLite, and wakes lifecycle teardown waiters to re-read persisted status.

### Settings UI surfaces

- The Settings route keeps Appearance and adds a Performance section. Performance separates execution configuration from machine information: users can choose all available trial slots or a positive custom global trial-slot limit; processor model, architecture, physical/logical cores, process-available parallelism, total/available RAM, and operating-system version are read-only. Machine information (including available RAM) uses the capability snapshot captured at application startup; the Usage section reports live memory measurements. Memory is displayed consistently in GiB (1 GiB = 1,073,741,824 bytes). CPU and RAM utilization, JVM memory, thread scheduling, and CPU affinity are not configurable controls.
- Machine preferences are persisted locally through `tauri-plugin-store`, not SQLite. The machine commands expose the stored trial-slot preference, the application-start machine-capabilities snapshot, active global trial-slot capacity for the current session, and the effective capacity that will apply after restart. Saving a custom preference validates it against the startup available-parallelism snapshot and does not resize the running topology. The UI explicitly communicates the restart requirement. The runtime `CapabilitiesOfMachine` type is kept internal; `CapabilitiesOfMachineForSettings` is the Specta-safe command projection. Counts cross the API as `u32`, while 64-bit memory byte totals cross both command and event boundaries as decimal strings to preserve exact byte values. Both Settings and Usage format those strings with the same integer-arithmetic conversion to GiB.
- The frontend machine data-access adapter calls the generated Specta `commands` functions and validates their responses against Zod schemas typed with the generated serialized contracts. Direct-response commands are wrapped in the validated executor's standard success result; typed-result commands retain their generated error contract. This keeps Settings queries fully typed rather than passing untyped `invoke<unknown>` results into TanStack Query.

## 5. Simulation scheduling and execution

### 5.1 Two scheduling levels

The application has two distinct scheduling levels:

1. **Simulation queue:** a persistent FIFO queue. Exactly one simulation may own the global execution lease at a time. Trials from different simulations do not overlap.
2. **Trial dispatcher:** while a simulation owns the lease, the dispatcher sends its pending trials to available logical trial slots across reusable JVM shards. Multiple trials from that simulation may be in flight concurrently.

```mermaid
flowchart TD
    CREATE[Create simulation] --> QUEUE[Persistent FIFO queue]
    QUEUE --> SCHED[Global simulation scheduler]
    SCHED --> LEASE[Acquire exclusive execution lease]
    LEASE --> ACTIVE[One active simulation]
    ACTIVE --> DISPATCH[Parallel trial dispatcher]
    DISPATCH --> POOL[Reusable bounded JVM shard pool]
    POOL --> SHARD1[JVM shard 1]
    POOL --> SHARD2[JVM shard 2]
    SHARD1 --> SLOT1[Trial slot 1]
    SHARD1 --> SLOT2[Trial slot 2: allowlisted only]
    SHARD2 --> SLOT3[Exclusive Trial slot]
    SLOT1 --> RESULTS[Persist results and replenish free slots]
    SLOT2 --> RESULTS
    SLOT3 --> RESULTS
    RESULTS --> DONE{Simulation resolved?}
    DONE -->|No| DISPATCH
    DONE -->|Yes| RELEASE[Release execution lease]
    RELEASE --> QUEUE
```

A newly created simulation is queued automatically. The scheduler activates the oldest eligible queued simulation when the execution lease is available. There is no manual Start action.

### 5.2 Concurrency and parallelism

- **Concurrent trials** are multiple trial executions in flight at the same time whose lifetimes overlap.
- **Parallel trials** are trials physically executing at the same time on available CPU resources. They may run in separate JVM processes or, for an allowlisted workload, in separate execution threads within one JVM.
- **Process capacity** is the maximum number of supervised JVM worker shards admitted by the process/memory budget.
- **Trial-slot capacity** is the application-wide ceiling on simultaneously leased Trials, subject to the local slots available on the shard and the workload's shared/exclusive classification.
- A **shared lease** consumes one global slot and one local shard slot; multiple shared leases can use one JVM only for the exact Kotlin/Rust-certified allowlist.
- An **isolated lease** marks an otherwise-idle JVM shard exclusive for one trial. An unverified workload can run in parallel with other shards but never overlaps another trial in its own shard.
- **Simulation queue** serializes simulations. Only one simulation may own the execution lease.

Focused tests prove logical slot overlap and coordinator persistence ordering; they do not alone prove simultaneous CPU execution or useful throughput. The 2026-12-13 repeated process-per-worker saturation campaign measured the historical process-per-trial topology at 1/2/4 JVMs. Those reports are retained as reference evidence only; they do not validate same-JVM sharing or the current process/slot topology. The Phase 5 architecture-freeze marker records all focused gates as passed. Phase 6 production-path testing and performance campaigns are now in progress; production multi-slot defaults remain disabled until certification is complete.

### 5.3 Reusable JVM shard pool and logical trial slots

Rust currently owns one application-wide pool of supervised JVM workers, a global trial-slot semaphore, a per-process trial-slot semaphore, and the shared JVM memory-admission controller. A JVM process permit represents process lifetime and its heap-plus-native memory reservation; it is not a trial lease. A trial-slot lease represents one in-flight RPC request and is released only after its result has been persisted. The pool can supervise several JVMs, but the preferred scaling experiment is to admit multiple certified Trials to one JVM first; additional JVM shards are retained for isolation, failure containment, or a measured resource/throughput advantage, not as the default architectural goal.

At startup, Volvelle detects process-available parallelism with `std::thread::available_parallelism()` (falling back to one when the platform cannot report it), creates the JVM memory plan, loads the machine-local trial-slot preference from Tauri Store, and reads `VOLVELLE_EXPERIMENTAL_TRIAL_SLOTS` (one local slot by default, two for the experimental topology). It reserves one process from the total memory-admitted JVM count for the lazy inspection/compilation sidecar. Given `S` requested global trial slots, `Pmax` simulation processes left by memory admission, and `N` slots per process, Rust resolves:

```text
process_capacity = min(S, Pmax)
execution_slot_capacity = min(S, process_capacity * N)
```

The process count may therefore be greater than `ceil(execution_slot_capacity / N)` because it deliberately leaves enough process permits for non-shareable workloads to use one isolated JVM each. The user preference controls the global trial-slot ceiling; the JVM process count is controlled independently by memory admission. The effective trial-slot capacity can be zero when no worker JVM is admissible.

| Property | Behavior |
| --- | --- |
| User preference | Maximum global concurrently leased trial slots (`all_available` or `limited`) |
| JVM process capacity | Requested slots clamped by JVM process/memory admission, after the sidecar reserve |
| Slots per JVM | 1 by default; 2 only with `VOLVELLE_EXPERIMENTAL_TRIAL_SLOTS=2` |
| Shared workload | Exact source/selection/assignment allowlist; consumes one local and one global slot per trial |
| Other workloads | Valid workloads remain supported through exclusive process leases, one active trial per JVM shard |
| Worker startup | Lazy; every JVM spawn reserves against the shared admission controller |
| Worker lifetime | Reused until unhealthy, retired, or application shutdown |

The two-slot eligibility predicate is intentionally duplicated at the Rust dispatch and Kotlin service boundary. Rust uses it to select shared versus isolated leases; Kotlin independently validates the request and compiled game before it executes a request concurrently. The currently reviewed case is the exact Tic-Tac-Toe source fingerprint, no Option–Item selections, and exactly two Random assignments mapped to players 1 and 2. The Kotlin worker opts into per-trial seeded Context copies for that allowlisted path. This is not a general Ludii thread-safety certification. Other agents/games continue normally but receive an exclusive local process lease.

Each JVM shard owns one bidirectional Content-Length JSON-RPC connection. Rust clones the LSP peer to issue multiple requests concurrently; request identifiers correlate responses even when Trials complete out of order. The Kotlin worker's coroutine service applies its own bounded slot admission and exclusive-request gate as defense in depth. There is one `Peer` and stdout/event reader per process, not one process/connection per trial.

The `trialSlots` value in `machine-settings.json` is the canonical persisted preference key. Settings/Usage and the Tauri contracts use trial-slot terminology consistently. The settings fields are `activeTrialSlotCapacity` and `trialSlotCapacityAfterRestart`; queue fields are `countOfLeasedTrialSlots` and `trialSlotCapacity`. These values count logical trial slots, not JVM processes. Process counts remain internal Rust supervision/resource-admission quantities.

Available parallelism is an operating-system/runtime estimate and is not necessarily the physical core count. Preferences are stored in `machine-settings.json` through the Tauri Store plugin under the application data directory; they are not stored in SQLite. Changes are persisted immediately but affect the running topology after application restart. If the Store cannot be opened or its preference value is invalid, startup falls back to `all_available` rather than failing. The preference does not cap CPU utilization, JVM-internal threads, or CPU affinity. Every sidecar and worker JVM receives an explicit `-Xmx` from `VOLVELLE_JVM_MAX_HEAP_MIB` and reserves the estimated heap-plus-native memory cost through the same Rust admission controller. This budget is an admission estimate, not an OS-enforced RSS limit; see [Machine resources and performance settings](machine-resources-and-performance.md).

A JVM transport failure retires the complete shard. All active request leases on that process resolve through their own RPC futures and are persisted as failed; unrelated shards are not terminated. Trial requests are not automatically retried. The process's memory reservation remains retained until the final outstanding lease reference is dropped, even after the shard is removed from the reusable pool.

The `infrastructure::machine_resources` module provides read-only machine capability detection and system-wide resource sampling. Hardware facts include CPU model, physical and logical processor counts, available parallelism, memory capacity/availability, OS version, and architecture. The detected capability snapshot is managed in Tauri state for Settings reads, supplies the total-memory baseline to the live monitor, and is used to create the startup JVM memory plan; it is not persisted. The `infrastructure::jvm_memory` module uses finite cgroup v2/v1 limits on Linux when available, otherwise host available/physical memory, and uses a one-process fallback when no reliable limit is found. It reserves the configured `-Xmx` plus estimated native/JVM overhead and an OS/application reserve before each JVM spawn. The estimate and source assumptions are emitted in backend diagnostics, and the same atomic admission controller is shared by the inspection sidecar and simulation shards. This does not enforce actual RSS or dynamically rebalance the pool. Memory byte counts in both the Settings command and `machine-resource-usage` event cross the frontend boundary as exact decimal strings; the frontend uses one integer-arithmetic formatter to display GiB (1 GiB = 1,073,741,824 bytes). Live measurements report system-wide CPU utilization and memory usage. These measurements are observational and are not persisted in SQLite. A Rust background task primes the CPU counters, then publishes `machine-resource-usage` every two seconds. CPU utilization is derived from successive samples; the first sample is used only to establish the baseline and is not published.

### 5.4 Trial dispatch and persistence

The dispatcher fills every available worker slot with a pending trial from the active simulation. Whenever a worker finishes, its result is persisted and another pending trial is dispatched if the simulation still accepts work.

Trial claiming is atomic:

1. Verify that the simulation owns the execution lease and accepts dispatch.
2. Select one pending trial in stable trial-number order.
3. Mark it running and associate it with the assigned worker.
4. Commit the claim before sending the RPC request.
5. Execute the trial outside the database transaction.
6. Persist the result/failure and update progress before dropping the trial-slot lease; only then return the global and process-local permits and replenish capacity.

Multiple trials in one simulation may be `running` simultaneously. A trial must never be claimed by two workers. Aggregation uses stable trial identity/number, not execution or completion order. A simulation completes only when all requested trials have resolved successfully as `completed` or `truncated`.

## 6. Lifecycle, recovery, and shutdown

Simulation states:

`queued`, `running`, `pausing`, `paused`, `completed`, `cancelled`, `failed`.

Trial states:

`pending`, `running`, `completed`, `truncated`, `cancelled`, `failed`, `skipped`.

| Operation | Behavior |
| --- | --- |
| Create | Persist the immutable execution snapshot and pending trials, then enqueue automatically at the FIFO tail. |
| Pause | Persist `pausing`, stop dispatching new trials, drain all already in-flight trial RPCs, persist their results, transition to `paused`, release the lease, and let the next queued simulation run. |
| Resume | Change `paused -> queued`; the SQL trigger appends it to the FIFO tail. It dispatches Trials only when it reaches the head and acquires the global Simulation lease. |
| Cancel | Available to the user only from `paused`; preserve completed results, skip remaining pending trials with `simulationCancelled`, and transition to `cancelled`. |
| Complete | Transition to `completed` only when every requested trial is completed/truncated and none is unresolved. |
| Fail | Stop new dispatch after a trial failure, drain other in-flight trials, preserve successful results, skip pending trials, transition to `failed`, and release the lease. |
| Delete | Delete only `completed`, `cancelled`, or `failed` simulations after any worker-control entry has been released; trial history cascades with it. |

`pausing` is a durable transitional state, not a user-selectable action. It keeps the Pause control disabled while already-running trials drain. The worker pool can execute several Trials concurrently across JVM shards and, for allowlisted workloads, within one JVM shard, so Pause is acknowledged only after **all** in-flight Trials have returned and their results have committed. If every requested trial resolves while Pause is draining, `completed` wins. If an in-flight trial fails, the Simulation becomes `failed` after the other in-flight trials are drained. If one JVM shard fails, every active request on that shard resolves as failed; other shards continue draining independently.

Project and Variant deletion use an internal coordinator teardown operation rather than broadening the user-facing Cancel command: queued work is cancelled without starting; active work is paused cooperatively and then cancelled once paused; paused work is cancelled immediately. Parent rows are not deleted until all corresponding worker-control entries have been released.

The initial failure policy is fail-fast for dispatch, not destructive cancellation of already-running trials. One failed trial stops new dispatch while other active trials are allowed to finish. A failed JVM process is retired and replaced; the pool and simulation are not automatically failed if the affected trial can be recorded and the remaining active trials resolved.

Interrupted trials are not automatically retried. On abrupt startup recovery, persisted `running` trials are marked failed and the corresponding `running` or `pausing` Simulation becomes `failed`; this does not pretend an unfinished trial was paused. `queued` and `paused` Simulations remain persisted. Orderly shutdown requests Pause for active execution, drains and persists its results, leaves the Simulation `paused`, preserves queued work, and only then shuts down reusable JVM shards. A paused Simulation is resumed only by an explicit user action.

## 7. Seeds, randomness, and repeated configurations

When a Simulation is persisted, Rust generates a fresh signed 64-bit game seed for every trial directly from the operating system's cryptographically secure random source. Seed generation is independent per trial: no Simulation master seed, trial-number derivation, hash, worker identity, shard ID, process ID, dispatch order, completion order, or clock value is used as the seed source. The seed is stored in `trials_of_simulation.seed_of_game` before dispatch. SQLite requires a seed on every trial, enforces uniqueness within one Simulation, and prevents the seed from changing after insertion. Different Simulations may reuse the same numeric seed.

The coordinator sends the exact persisted trial seed to the Kotlin worker. The worker applies it to the initial Ludii `Context` RNG through the supported API and records the applied value in its event trace. This is a per-trial game-RNG input, not an application-wide deterministic-replay feature. Some Ludii agents, including the built-in `Random` agent, use independent randomness that Volvelle cannot control through the public APIs in use; distinct trial seeds therefore do not guarantee repeatable agent decisions or identical outcomes.

The Phase 6 harness also generates fresh per-trial seeds from the OS CSPRNG. For a fair topology comparison, it persists the seed plan in the campaign manifest and reuses the same warm-up seeds and corresponding measured-trial seeds across topologies within each workload/mode/repetition group. Saturation points with different work sizes use prefixes of the same measured seed list. Resuming a campaign reuses its persisted plan; a newly created Simulation or campaign receives fresh seeds. This pairing controls one benchmark input and does not claim deterministic game or agent replay.

A repeated creation with identical visible settings creates a new Simulation ID and a new set of per-trial seeds. Do not deduplicate Simulations by configuration fingerprint or seed. Request idempotency for transport retries is separate from intentional repeated creation.

## 8. Player assignments and Ludii integration

The simulation configuration assigns one selected registered agent to each Ludii player position. The same registered algorithm may be assigned to multiple players, but each player/trial receives an independent agent instance. Assignments remain fixed across trials; Volvelle does not rotate player assignments or override Ludii's starting mover/turn progression.

A game may itself change player-to-agent mappings during play (for example, through a swap action). Preserve Ludii behavior and record mappings at initialization and completion; player identity and agent identity must not be conflated when attributing outcomes. A per-move mapping timeline is not currently stored.

### 8.1 Sidecar discovery and selected-agent inspection

The sidecar is a separate, lazy-started JVM process. Its production JSON-RPC operations include:

- `game.inspect`
- `game.compile`
- `ludii.listAgentsForGame`
- `ludii.inspectAgents`

Agent handling is deliberately split into two operations:

1. `ludii.listAgentsForGame` materializes/loads the variant's game snapshot and obtains compatible registered names from Ludii's `AIRegistry.generateValidAgentNames(game)`. The Kotlin request carries structured Option–Item selections; Kotlin resolves them at the Ludii boundary. The result includes the configured game's name, player count, compatibility flags, randomness assessment, and registered agent names. These are runtime discovery details, not persisted game metadata, and the response is cached in a bounded sidecar cache keyed by source and canonicalized Option–Item selections. The Rust caller passes the immutable Option–Item name pairs from the Variant snapshot.
2. `ludii.inspectAgents` instantiates only the selected registered names through `AIRegistry.fromRegistry(name)` to inspect defaults and internal diagnostics. Successful results are cached by registered name.

Simulation creation repeats compatibility validation against the current game snapshot before persisting assignments. It stores the four inspected execution defaults (seconds/move, iterations/move, search depth, and leniency) beside each assignment in the immutable configuration snapshot. Explicit user overrides remain separate and continue to be the values passed as overrides to the trial worker. The details page resolves each column from the explicit override first, otherwise from the captured defaults, and displays the resulting value as ordinary cell text without distinguishing its source. It never re-reads defaults from the current registry for an existing Simulation. Every assignment has a required captured-defaults object, while each default value may be null when Ludii reports no value; the cell uses the same em-dash placeholder as other unavailable table values. Do not replace the game-filtered registry with classpath scanning, and do not exclude otherwise compatible agents because their complete random behavior cannot be classified. The frontend uses stable registered names as option labels; inspected friendly names/metadata do not change the selected value.

The Rust commands that perform synchronous JSON-RPC waits run through Tauri's blocking pool. The sidecar's stdout response reader must remain schedulable on the async runtime; blocking that runtime thread while waiting for the response can make the first request time out even when Ludii work itself finishes quickly.

### 8.2 Trial worker

The simulation worker is a separate JVM application. It exposes `simulation.executeTrial`, receives one trial request, materializes/loads the source and structured Option–Item selections, creates fresh game/context/agent state, executes the trial, and returns one structured result. Rust observes child-process events for local liveness checks; no health-check RPC is exposed. The worker does not own the queue, lifecycle, persistence, or aggregation. The logical Trial row does not store a JVM identity. Each physical execution is recorded in `trial_attempts`, which stores a process-instance UUID and local slot index; multiple active Attempts may share one process UUID. Trial responses expose no worker/process ID. Consumers needing physical execution attribution query the Attempt identified by the claim result; database uniqueness applies to one active Attempt per logical trial, never one active trial per JVM.

The worker enforces the requested maximum-turns-per-player limit in its execution loop. It supplies the configured per-agent timing/iteration/depth/leniency values through the Ludii APIs used by the executor. A turn-cap hit produces a `truncated` trial with no winner/ranking for that unfinished trial.

Within the service module, `ExecutorOfLudiiTrial` is the orchestration façade for one trial. `ValidatorOfLudiiTrialRequest` checks runtime versions and request bounds before agent construction. `FactoryOfLudiiTrialAgents` creates the per-assignment adapters, tracks decision/time metrics, and closes initialized delegates in reverse order while preserving cleanup failures as suppressed exceptions. `ExecutorOfLudiiTrialPlayback` owns Ludii model-step progression and per-player turn-limit accounting. `MapperOfLudiiTrialResult` translates the final Ludii state and collected metrics into completed/truncated transport outcomes. These collaborators remain internal to the service module; they do not change the worker RPC or move queue, lifecycle, or persistence ownership into Kotlin.

Both Kotlin applications use LSP4J JSON-RPC with Content-Length framing. Each process has an independent peer. The simulation worker multiplexes requests up to its configured trial-slot capacity; same-JVM execution is restricted by the adapter-side workload allowlist. Rust remains responsible for application-level scheduling across JVM shards.

LSP4J's default Gson configuration serializes Kotlin enums as integer ordinals. The shared launcher must override that adapter for protocol enums and emit the explicit string values expected by Rust Serde (for example, `defaultGame`, `ruleset`, `fixed`, and `variation`). Test this through LSP4J's `MessageJsonHandler` Gson builder, not a standalone `Gson`, because standalone Gson does not reproduce LSP4J's enum adapter.

Kotlin transport DTOs declare required, non-null JSON fields with `@RequiredJsonFields`; the production launcher installs `RequiredJsonFieldsTypeAdapterFactory` on the `MessageJsonHandler` Gson builder before decoding RPC payloads. Nullable fields are left outside the required-field declaration only when the corresponding Rust contract uses an `Option`. The custom trial-outcome adapter reuses the same configured Gson instance for nested result values, retaining required-field validation and strict string-enum decoding. Keep these annotations aligned with the actual Kotlin and Rust DTO types, and test omissions through the production Gson configuration.

The finite cross-language enums are Origin kind, Origin selection mode, and trial termination reason. Pin every serialized string spelling in bidirectional tests on both sides. Trial outcome statuses (`completed`, `truncated`, and `failed`) are a separate tagged union and retain their `status` discriminator and status-specific required fields.

Each JVM entry point captures stdout for JSON-RPC and redirects `System.out` to stderr before constructing any Ludii-backed services. Preserve this ordering: a library initialized before redirection could retain the original stdout stream and corrupt Content-Length response frames with diagnostic output.

The launcher requires Java 25 or newer and packages the Ludii 1.3.14 JAR with each independent runtime distribution. The JAR itself is an external local dependency and must not be edited.

### 8.3 Ludii behavior verified against 1.3.14

The following findings come from runtime probes and inspection of the matching Ludii source archive. They describe tested fixtures, not guarantees for every game or agent.

| Game | Tested behavior | Finding |
| --- | --- | --- |
| Tic-Tac-Toe | Alternating, deterministic | Same-seed controlled-agent and uniform-fallback traces replayed. |
| Gavalata | Stochastic, four players | Same-seed traces replayed; the tested different seed changed the trace. |
| Minesweeper | Randomized setup | Context seeding reproduced the initial state hash. |
| Rock-Paper-Scissors | Simultaneous decisions | Both active players received decisions in one step. |
| Broken Line | Player swap | Mapping changed from `1→1, 2→2` to `1→2, 2→1`. |

Different seeds can legitimately produce the same outcome. A differing trace in one experiment is evidence, not a guarantee.

`State.playerToAgent(playerId)` maps a player position to the agent slot currently controlling it. Ludii rankings are indexed by player ID (index zero is unused); rank `1.0` is best and shared ranks can be fractional. Map player outcomes to agent identities using the recorded initialization/completion mappings.

`Move.toString()` is human-readable, not a structured trial format. `Move.toTrialFormat(null)` round-tripped through `Move(String)` for the tested fixtures. Validate serialized moves with the exact Ludii version used to write and read them.

`Model.interruptAIs()` signals active agents through `wantsInterrupt` and waits for their threads to finish, but cannot forcibly stop an agent that ignores the signal. Ludii exposes `unpauseAgents()` but no matching public `pauseAgents()` API. Volvelle therefore pauses only between trials: it stops dispatching new trials, drains every in-flight RPC, persists the results, and then releases the Simulation lease. The public lifecycle has no forceful-cancellation path; reusable JVM workers remain alive across pause/resume and are shut down only after graceful application shutdown has drained active work.

Diagnostic probes live in `:diagnostics` and are not included in the production sidecar or worker distributions. Production game/agent adapters live in `:service`.

## 9. Established decisions and known follow-up

The following decisions are established and should not be reopened without new requirements:

- **Prototype source immutability:** a prototype's Ludii description never changes. Inspected Options, Items, and Origin definitions are immutable for that prototype's lifetime. A different description is represented by a new prototype, not a source revision or replacement operation.
- **Randomness:** Volvelle does not guarantee deterministic replay. The game-context seed and internal randomness assessments remain useful metadata, but agent randomness may be independent and uncontrolled.
- **Rust–Kotlin JSON-RPC contracts:** Rust and Kotlin remain co-developed and packaged together. Each side keeps its own serialization and contract tests; no separate shared JSON-fixture system is planned.
- **Architecture boundaries:** document ownership and dependency direction and enforce them through review. No automated architecture-boundary verification script is planned.
- **Execution settings:** the global trial-slot ceiling remains application-level configuration, not per-simulation execution data. Users configure the machine-wide trial-slot preference in Settings; per-simulation slot settings are not exposed.
- **Manual variant activation:** New variants default to Included in the workspace. Users may choose Hidden before creating the variant; this default does not change the activation state of existing variants.

The coordinated simulation creation, lifecycle, resource-cleanup, notification, and effective player-assignment defaults implementations are present in the repository. The remaining work described here is validation, not an unimplemented migration: run the complete toolchain checks and exercise packaged multi-window/two-process behavior using the procedure in the [Development guide](development.md#packaged-simulation-acceptance).

## 10. Verification strategy and remaining validation

The repository contains tests at the boundaries that own each behavior:

- **Frontend:** focused tests for form schemas, API response validation, query/cache behavior, simulation status rules, resource loading, and critical submission/deletion flows. The suite intentionally does not attempt to test every presentational component or routine rendering detail.
- **Rust:** domain rules, SQLite constraints/migrations, FIFO activation, exclusive Simulation lease acquisition, atomic trial claims, JVM process supervision, global and per-shard trial-slot acquisition/reuse/retirement, lifecycle transitions, concurrent dispatch, cancellation races, recovery, and shutdown.
- **Kotlin:** Ludii source inspection/compilation, game-filtered agent discovery, selected-agent inspection, trial execution, JSON-RPC contracts, and real worker-process behavior.

Concurrency and parallel execution have different proof requirements. A deterministic Rust fake-worker test blocks two trial requests concurrently, observes two `running` rows, releases results, and verifies that a freed logical slot receives the next trial. The Phase 3 coordinator test additionally proves that two allowlisted Trials are leased to one JVM shard and persist before those slots are reused. Kotlin tests cover local shared/exclusive admission, request-ID correlation for out-of-order RPC responses, and concurrent requests through one real worker process. Performance and speedup still require the Phase 6 campaign; concurrency tests are not performance evidence.

Run the complete local checks from the [development guide](development.md) before merging or packaging. The repository includes focused coverage for persistent FIFO order, single-lease acquisition, idle scheduler wakeup, trial dispatch and pause draining, resume-to-tail, paused-only cancellation, shutdown/recovery, watcher coalescing/data-version detection, frontend listener cleanup/scoped invalidation, and Kotlin agent cleanup/worker reuse. These tests establish intended boundary behavior only when the suites are executed successfully. Also run the packaged acceptance procedure in the development guide: verify updates across windows and two app processes sharing one supported local database, confirm orderly shutdown leaves no child JVM, and measure idle IPC/database activity rather than inferring runtime behavior from source alone.

## 11. Known limitations and deferred capabilities

The following are not current product guarantees or implemented features:

1. **Agent parameters:** the worker currently supports its explicit execution-limit/leniency fields, but does not expose arbitrary typed parameters from every Ludii agent.
2. **Companion source assets:** prototypes preserve the `.lud` source text; a general manifest/materialization model for companion image/data assets is not implemented.
3. **Per-move mapping history:** player-to-agent mappings are recorded at initialization and completion, not after every move.
4. **Partial trial traces:** abrupt process termination may leave a failed trial without a partial move trace; cooperative checkpoints are not generally available. Normal Pause drains complete trial RPCs and does not interrupt an active trial.
5. **Variant-list scaling:** large variant lists do not yet have a separately designed resource ceiling/pagination contract.
6. **Deeper randomness diagnostics:** internal seedability assessments are best-effort observations, not an exhaustive proof of all random sources or deterministic replay.
7. **Performance/resource policy:** a five-repetition saturation baseline covers nine workloads at 1/2/4 JVMs on one host. Explicit heap settings and Rust-owned aggregate JVM memory admission are now implemented, but the supplied baseline predates the heap cap and does not validate it. Fixed-work measurements, capped-heap GC/RSS/failure/tail-latency benchmarks, memory-admission stress tests, JFR/NMT/allocation diagnostics, additional host profiles, and shared-JVM measurements remain outstanding. The global trial-slot ceiling is still a CPU-parallelism preference clamped by a startup JVM process-memory estimate and the configured slots per shard, not a benchmark-derived optimum or an OS-enforced memory limit. Same-JVM sharing remains limited to the narrow experimental allowlist. End-to-end stage instrumentation and a narrower Kotlin–Ludii adapter are not implemented in this snapshot.
8. **Simulation notifications:** Rust publishes scoped `simulation-data-changed` invalidations after commits and watches SQLite sidecar activity to detect commits made through other SQLite connections. Each frontend WebView subscribes once at app level, invalidates scoped query prefixes, and reconciles Simulation queries on focus/reconnect; simulation queries do not use recurring refetch intervals except for the global queue-status query, which refreshes every two seconds to keep trial-slot occupancy current for the Usage section. Automated tests cover listener cleanup, scoped invalidation, filesystem-event coalescing, and `data_version` change detection. Packaged multi-window/two-process acceptance and an idle IPC/database activity measurement remain outstanding; see the procedure in the Development guide. Native watcher behavior is intended for supported local filesystems, not arbitrary network filesystems.
9. **Kotlin execution adapter:** agent default-limit reflection still occurs during action selection, and the Ludii `startNewStep(...)` call remains a direct positional invocation. These are current implementation details; isolating them further may be useful if future Ludii adapter requirements justify it.
10. **Performance settings UI and API:** machine-local trial-slot preference persistence, startup application, memory-clamped trial-slot capacity (including zero), the trial-slot Usage presentation, system resource events, and the Settings Performance section are implemented. Rust exposes the machine settings commands through Specta, and the frontend validates their responses through its machine data-access layer. Effective heap and admission assumptions are reported through backend diagnostics. Regenerate the machine TypeScript bindings with the documented exporter after Rust contract changes; per-simulation worker settings are not planned.

## 12. Code map

The map below lists directories and files that exist in this source snapshot. Some optional feature folders (`model/`, `forms/`, `views/`, `hooks/`, or `state/`) exist only where the feature has that responsibility; they are not required scaffolding for every feature.

```text
client/src/routes/                              File-based TanStack routes and route-owned page composition
client/src/routes/**/route.tsx                  Route/layout definitions
client/src/routes/**/index.tsx                  Index-page definitions
client/src/routes/**/-*/                       Colocated route-private components, hooks, and helpers
client/src/app/composition/                     Development scenario registry and cross-route composition
client/src/app/query/                            Application QueryClient configuration
client/src/app/router/                           Router configuration and fallback adapters
client/src/features/{machine,projects,prototypes,simulations,variants}/ Feature-owned domain/data-access code
client/src/features/*/data-access/              Tauri adapters, queries, mutations, and response schemas
client/src/features/*/development/              Feature-owned development fixtures
client/src/features/*/forms/schemas/             Feature form schemas where present
client/src/features/{simulations,variants}/model/ Framework-independent domain definitions where present
client/src/features/simulations/views/            Reusable simulation views
client/src/shared/api/                            Tauri command execution, generated bindings, and validation
client/src/shared/api/generated/{machine,projects,prototypes,simulations,variants}/ Specta-generated command bindings
client/src/shared/components/                     Reusable collections, feedback, layout, navigation, resources, and UI primitives
client/src/shared/development/                    Development scenario runtime and validation
client/src/shared/forms/                          Shared form fields, controls, layout, and schemas
client/src/shared/{diagnostics,hooks,lib,mutation,providers,query,router}/ Shared application infrastructure
client/src/test/                                  Frontend test setup and shared test helpers
client/src/routeTree.gen.ts                       TanStack Router generated route tree
client/src-tauri/src/app/                          Rust/Tauri setup, state, and database watcher
client/src-tauri/src/features/{machine,projects,prototypes,simulations,variants}/ Rust feature commands, domain types, operations, validation, and persistence
client/src-tauri/src/features/simulations/coordinator/ Simulation scheduler, dispatch, lifecycle, and tests
client/src-tauri/src/features/simulations/operations/ Simulation operation façade and responsibility modules
client/src-tauri/src/features/simulations/persistence/ Simulation SQL mapping and persistence responsibilities
client/src-tauri/src/infrastructure/               SQLite, machine capabilities/settings, resource monitoring, and logging
client/src-tauri/src/integrations/                 Kotlin process supervision and JSON-RPC adapters
client/src-tauri/src/shared/                       Shared Rust domain and messaging helpers
client/src-tauri/migrations/                       Append-only SQLx migrations for the relational model
client/src-tauri/tests/                            Rust integration tests for schema and domain workflows
ludii-service/modules/transport/                   Production JSON-RPC interfaces and DTO contracts
ludii-service/modules/service/                     Ludii adapters, agent services, and trial executors
ludii-service/modules/sidecar/                     Long-lived sidecar application entry point
ludii-service/modules/simulation-worker/           Reusable one-trial JVM worker entry point
ludii-service/modules/diagnostics/                 Diagnostic probes and integration tests, not production runtime code
docs/                                               Architecture, development, machine-resource, persistence, and execution-redesign documentation
```

The build-time Ludii dependency directory `ludii-service/modules/service/libs/` is not included in the source archive. Restore `Ludii-1.3.14.jar` there before building the Kotlin service; the matching source JAR is optional reference material. Runtime JVM distributions and staged Tauri resources under `client/src-tauri/resources/ludii-service/` are generated by `client/prepare-ludii-service.sh` and are not checked-in source directories.
