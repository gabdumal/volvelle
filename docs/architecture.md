# Architecture

This document is the authoritative description of Volvelle's domain, ownership boundaries, persistence invariants, frontend composition, and execution architecture. It describes the runtime topology and behavior implemented in the source tree. Benchmark prerequisites and evidence requirements are maintained in [Testing and performance](testing-and-performance.md).

## 1. Runtime architecture and ownership

### Approved architecture decision

Volvelle runs **one supervised Ludii JVM per desktop application process**. That runtime serves game inspection, compilation, agent discovery/inspection, and Trial execution through one JSON-RPC endpoint and one connection.

Exactly one Simulation owns the global execution lease at a time. Its Trials use a bounded number of logical slots inside the same JVM. Workloads that have not passed same-JVM concurrency certification run exclusively in that JVM with one Trial active; they do not cause another JVM to start.

Inspection, compilation, and agent-registry operations use an exclusive Kotlin runtime lease: stop new Trial admission, drain active Trials, perform the operation, then reopen Trial admission. The gate must prevent starvation of waiting exclusive operations. Rust owns one global logical Trial-slot allocator; every lease pins the same runtime-generation request handle. Trial slots may overlap only when the workload has passed the required Ludii and application-level isolation tests.

The single JVM is the failure boundary. If it exits or its RPC stream becomes unusable, all in-flight attempts belonging to that runtime generation are resolved as failed/indeterminate and persisted. Volvelle does not automatically retry a Trial. A later operation may start a new runtime generation.

The Rust supervisor is lazy and shared by game inspection, compilation, agent discovery, and Trial execution. It starts one runtime child and one JSON-RPC peer, captures a generation ID for every Trial lease, and does not start a replacement generation until the retired child has terminated. A transport failure retires that generation as a whole; later operations may start a new generation without redirecting already-issued leases. The Kotlin runtime accepts the resource-admitted positive slot count supplied by Rust. The global slot pool is resolved from the saved preference, effective CPU capacity, memory admission, and Kotlin's signed capacity representation; the Simulation dispatcher further clamps each Simulation to the exact verified workload profile's concurrency limit. All eight catalogue profiles retain the approved production correctness ceiling of eight, based on the previously passing exact-profile production-executor coverage for one-, four-, and eight-Trial overlap, independent mutable state, cancellation isolation, simultaneous failure, and shutdown. The generic 4/8/12/16 certification suite now covers every profile, with 12 and 16 treated as test-only candidate capacities; those higher limits remain unapproved until the expanded Kotlin and Rust suites have run successfully and the catalogue ceiling is explicitly promoted. This is correctness admission only. The global resource policy has no fixed four- or eight-slot machine ceiling: it derives the memory-supported limit from the shared JVM baseline and the marginal budget for additional Trials, then intersects it with effective CPU capacity, the saved preference, the exact workload correctness ceiling, and Kotlin's signed capacity representation. Until Milestone C certification is executed and reviewed, the exact workload catalogue still limits each verified Simulation to eight concurrent Trials. The two UCT/UCT profiles can recognize deeper search budgets only through exact `approvedUctSearchProfiles` entries in the canonical catalogue; those allowlists remain empty until production Simulation settings are supplied and reviewed. Rust and Kotlin both enforce the same allowlist, and it does not raise the eight-Trial correctness ceiling. Without an operator-reviewed `VOLVELLE_TRIAL_SLOT_MEMORY_MIB`, every additional slot is conservatively budgeted at one complete JVM envelope; an explicit value substitutes the reviewed marginal budget for normal fixed-work/calibration runs. Unknown, unverified, or mismatched profiles are exclusive. The benchmark driver uses its configured positive Trial-slot ladder and filters every point against the exact profile's `maximumConcurrentTrials` ceiling.

At runtime, Rust further selects a per-Simulation operating target beneath those immutable ceilings. The target starts at one and rises one slot at a time only after measurement windows of at least 20 seconds contain eight or more successfully executed and durably persisted Trials plus host CPU samples. Sparse windows remain open until the sample gate is met rather than being discarded, allowing slower UCT workloads to be measured. The controller uses host-wide CPU utilization as a shared-resource signal and successful, persisted runtime execution durations; throughput is measured over the complete window, p95 latency uses nearest-rank selection, and Simulation-queue and Tokio blocking-pool wait plus persistence time are excluded from execution latency. Two healthy windows at or below 65% average CPU permit a one-slot probe; the probe is kept only when marginal throughput improves by at least 5%, p95 latency regresses by no more than 20%, and CPU remains below 85%. Two actionable windows at or above 95% CPU, or at or above 85% with a p95 regression greater than 20%, lower the target. A 60-second cooldown follows a rejected probe or saturation downshift. A separate memory ceiling remains authoritative; any memory-ceiling change clears the current measurement window and performance baseline, and cancels a provisional probe even when the new ceiling still permits its candidate target. The controller never preempts active Trials. Thresholds are conservative initial safeguards pending validation against production-representative saturation results.

The backend-validation matrix keeps fixed-work controls at eligible 1/2/4/8 points and adds a separate sustained UCT/UCT saturation mode. Saturation requires a fingerprinted external production search-budget profile whose ID and exact settings are registered in each UCT/UCT profile's `approvedUctSearchProfiles` catalogue allowlist, a preloaded Trial backlog, a steady-state measurement window, finite cgroup memory containment, and explicit RSS/CPU-throttling abort thresholds. These allowlists remain empty until actual production settings are supplied and reviewed. Saturation deliberately ignores the older `VOLVELLE_TRIAL_SLOT_MEMORY_MIB` calibration because it was measured against shorter search budgets; it uses the conservative full-runtime-per-slot envelope. The Rust driver stops admission at the measurement boundary and drains active Trials; throughput counts slot releases inside the measured interval, not during drain. The candidate ladder is 1/2/4/8/12/16, but 12/16 remain blocked until Milestone C correctness evidence is recorded; this benchmark candidate never raises the production workload ceiling by itself.

Application, transport, persistence, and benchmark campaign/result artifacts use the active-development **v1** label. `schemaVersion: 1` is descriptive metadata, not a compatibility gate; validators check the fields and invariants required by the current implementation without accepting or rejecting artifacts based on a version label. Development databases and campaign artifacts are disposable when their shape changes. Do not introduce version-specific DTOs or schema-compatibility paths solely for disposable development data.

### Target component flow

```mermaid
flowchart TD
    UI[React and TypeScript] --> APP[Rust and Tauri]
    APP <--> DB[(SQLite)]
    APP <--> SUP[One lazy runtime supervisor]
    SUP <--> RPC[One Content-Length JSON-RPC connection]
    RPC <--> JVM[One Kotlin Ludii runtime]
    JVM --> GATE[Runtime admission gate]
    GATE -->|exclusive lease| INSPECT[Inspect / compile / agent discovery]
    GATE -->|bounded leases| SLOTS[Trial slots 1..N]
    SLOTS --> T1[Independent Game / Context / Trial / AI]
    SLOTS --> T2[Independent Game / Context / Trial / AI]
    SLOTS --> TN[Independent Game / Context / Trial / AI]
    T1 --> STORE[Persist outcome before slot release]
    T2 --> STORE
    TN --> STORE
```

### Current source status

The Kotlin composition root lives in `:runtime`: one process entry point exposes game inspection/compilation, agent discovery, and Trial execution through the same JSON-RPC service and shares one runtime-owned loader/cache. The Kotlin admission gate bounds Trial slots and gives queued inspection/compile/agent operations exclusive access without starvation. Rust routes inspection and Trial execution through one lazy supervisor, one child process generation, one RPC peer, and one global Trial-slot allocator. Persistence, event traces, campaign manifests, validators, and reports use `runtimeInstanceId` plus `slotIndex`.

| Layer | Owns | Current source location / target |
| --- | --- | --- |
| React and TypeScript | Routes, forms, rendering, UI state, query cache | `client/src/` |
| Rust and Tauri | Domain rules, commands, SQLite, FIFO, Trial claims, persistence, runtime supervision and resource admission | `client/src-tauri/src/`; one lazy runtime supervisor and global Trial-slot allocator |
| SQLite | Durable entities, immutable Simulation configuration, logical Trials, physical Attempts, FIFO queue and execution lease | `client/src-tauri/migrations/` |
| Kotlin runtime | Ludii loading/inspection/compilation, agent discovery, bounded Trial execution, runtime gate and resource lifecycle | `ludii-service/modules/runtime/` with shared adapters in `modules/service/` and RPC contracts in `modules/transport/` |
| Kotlin service | Ludii adapters and per-Trial orchestration | `ludii-service/modules/service/` |
| Kotlin test fixtures | Shared Ludii game resources for service and diagnostics tests; excluded from production distributions | `ludii-service/modules/test-fixtures/src/main/resources/games/` |
| Kotlin transport | JSON-RPC interfaces and DTOs | `ludii-service/modules/transport/` |
| Ludii | Game rules, initialization, player/turn progression, registered agents and Trial mechanics | Unmodified external `Ludii-1.3.14.jar` |

Rust remains authoritative for Volvelle state and workflow. Kotlin adapts Ludii; it does not own the Simulation queue, durable persistence, or application-level scheduling. Do not modify Ludii source, bytecode, or its distributed JAR.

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
- A **trial** is the independently executable unit. Trials have stable identities/numbers and can finish in any order. Every trial receives a fresh signed 64-bit game seed directly from the operating-system CSPRNG; the seed is persisted before dispatch, immutable, and unique among the Trials belonging to the same Simulation. Separate Simulations may independently use the same 64-bit value. Exactly one logical Trial-slot lease owns a running Trial at a time. Multiple leases may refer to the one runtime only when the workload is admitted by both the Rust scheduler and Kotlin runtime gate.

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

The persistence transaction contains no runtime execution and remains short; cooperative runtime teardown happens before it begins. The same internal process is used for Variant deletion.

## 3. API operations and response boundaries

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

## 4. Persistence and database invariants

SQLite runs in WAL mode with an eight-connection SQLx pool and a five-second busy timeout. WAL supports concurrent readers, while SQLite intentionally serializes writers. Volvelle therefore persists only meaningful domain boundaries: Simulation lifecycle changes, atomic trial claims plus Attempt creation, and trial result plus Attempt completion. No transaction is held across JSON-RPC, coroutine waits, Ludii execution, or move playback. Intermediate moves, AI decisions, search trees, slot occupancy, process handles, and live telemetry remain in Rust/Kotlin memory; large diagnostic outputs belong in files with a durable catalog only when that feature is introduced.

`trials_of_simulation` is the logical work ledger. `trial_attempts` is the physical execution ledger. A runtime-generation UUID and slot index are attributes of an Attempt, not of the logical Trial and not live database-managed leases. One runtime generation may have several running Attempts, but one logical Trial may have at most one running Attempt. Startup recovery closes active Attempts as `interrupted` while marking the logical trial failed. Trial responses contain no process identity; callers that need execution attribution query Attempt history.

Rust owns validation and uniqueness. Names are normalized to Unicode NFD, full case-folded, and normalized again for canonical uniqueness keys. SQLite foreign keys and indexes enforce ownership and uniqueness. Triggers prevent updates and direct deletion of immutable prototype source, Options and Items, Origin definitions, Origin allowed-Item rows, Variant selections, and Variant–Origin attributions; they also enforce complete inspection/selection boundaries, simulation execution configuration, queue/lease consistency, and trial lifecycle constraints. Prototype inspection rows are inserted only through the atomic prototype-creation persistence operation; no separate completion marker or post-creation insertion workflow exists. Variant–origin associations are reconciled from the immutable definitions during every create-or-reuse operation.

The current SQLx schema is created directly by `001_initial_schema.sql`; it records the runtime-generation identity in `runtime_instance_id` and the logical slot index in `slot_index` on `trial_attempts`. The logical Trial row has no process/slot columns. Reset the local development database whenever the SQL schema changes. A partial unique index allows at most one active Attempt per logical Trial. Trial rows and responses contain no runtime identity. A claim returns the exact Attempt ID, and every terminal update targets that Attempt ID in the same transaction as the logical Trial update. SQLite WAL and short claim/result transactions allow concurrent readers and bounded serialized writes; live execution state remains in Rust/Kotlin memory.

The current schema retains normalized Options, Items, Origin definitions, Variants, selections, and Origin associations. Inspection data is reconstructed from normalized relationships; Variant configuration is represented by selected Option–Item pairs, and default selections are derived from the Default game Origin. Before public release, `001_initial_schema.sql` is the canonical schema and should be updated directly as the domain changes. Local databases are disposable and should be reset when the schema changes. After public release, provide a versioned upgrade path when user data needs to survive schema changes.

Important database guarantees:

- At most one simulation owns the global execution lease.
- A simulation keeps the lease while active work is being resolved, including transitional states.
- A paused, queued, or terminal simulation does not own the lease.
- Queue order is persisted and survives application restart.
- Multiple trials of the active simulation may be `running` concurrently.
- A trial number is unique within its simulation. Runtime-generation and slot attribution are stored on `trial_attempts`; several active Attempts may share one runtime generation while occupying distinct slots.
- Simulation execution configuration is immutable after creation.
- Simulation deletion requires a terminal status; trial history is deleted only as part of its parent simulation's deletion.
- Project deletion cannot bypass simulation lifecycle coordination: descendant simulations must be terminal and have released worker controls before their rows are deleted.
- Project deletion rechecks descendant simulation states under an immediate SQLite write transaction before removing terminal simulation history and the project hierarchy.

Project, Prototype, and Variant persistence use SQLx runtime query APIs with parameter binding. Their query behavior is verified by integration tests against temporary databases initialized through the canonical migration path in `connect_database`; this exercises the actual SQLite columns, unique indexes, foreign keys, and triggers rather than a parallel test schema. Row reconstitution rejects malformed identifiers, non-normalized names/source filenames, and canonical-name keys that do not match the stored name. Duplicate-name errors are reserved for the relevant canonical-name unique indexes; Variant fingerprint collisions use their dedicated domain error, and unrelated unique violations, such as primary-key collisions, remain storage failures.

Use short, atomic write transactions for lease changes, trial claims, finalization, prototype-plus-materialization insertion, and deletion. Never hold a SQLite transaction while the Kotlin runtime executes a Trial.

## 5. Application routes and frontend composition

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

### Frontend boundaries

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

Use the shared `Page` as every screen's main layout. Its `width` variant (`limited` or `full`) controls the content column, and its `contentLayout` variant (`standard` or `centered`) controls the main content arrangement. Use `<Page contentLayout="centered">` for full-page feedback states; do not introduce a forwarding wrapper for this presentation. The centered layout uses its `@2xl/page:pb-13` spacing compensation. `Section` is used only for a genuine semantic/content section within a page. A simple page does not need an arbitrary `Section` wrapper: its own `Page` heading, breadcrumbs, and content already provide the structure. Do not introduce another page-layout system. Route-level loading, not-found, and error adapters compose feedback states directly inside `Page`.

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

- The Settings route keeps Appearance and adds a Performance section. Performance separates execution configuration from machine information: users can choose all available trial slots or a positive custom global trial-slot limit; processor model, architecture, physical/logical cores, effective CPU capacity (online processors, affinity, and finite cgroup quota), total/available RAM, and operating-system version are read-only. Machine information (including available RAM) uses the capability snapshot captured at application startup; the Usage section reports live memory measurements. Memory is displayed consistently in GiB (1 GiB = 1,073,741,824 bytes). CPU and RAM utilization, JVM memory, thread scheduling, and CPU affinity are not configurable controls.
- Machine preferences are persisted locally through `tauri-plugin-store`, not SQLite. The machine commands expose the stored trial-slot preference, the application-start machine-capabilities snapshot, active global trial-slot capacity for the current session, and the effective capacity that will apply after restart. Saving a custom preference validates it against the startup effective-CPU-capacity snapshot and does not resize the running runtime. The UI explicitly communicates the restart requirement. The runtime `CapabilitiesOfMachine` type is kept internal; `CapabilitiesOfMachineForSettings` is the Specta-safe command projection. Counts cross the API as `u32`, while 64-bit memory byte totals cross both command and event boundaries as decimal strings to preserve exact byte values. Both Settings and Usage format those strings with the same integer-arithmetic conversion to GiB.
- The frontend machine data-access adapter calls the generated Specta `commands` functions and validates their responses against Zod schemas typed with the generated serialized contracts. Direct-response commands are wrapped in the validated executor's standard success result; typed-result commands retain their generated error contract. This keeps Settings queries fully typed rather than passing untyped `invoke<unknown>` results into TanStack Query.

## 6. Simulation scheduling and lifecycle

There are two scheduling levels:

1. **Simulation FIFO:** a persistent FIFO queue. Exactly one Simulation owns the global execution lease.
2. **Trial dispatcher:** while that Simulation owns the lease, Rust claims pending Trials and dispatches them up to the effective global slot ceiling in the single Ludii runtime.

The runtime also exposes an exclusive operation lease for inspection, compilation, and agent discovery. An exclusive operation first closes Trial admission, waits for all active Trial leases to drain, performs its Ludii operation, then releases the gate. Waiting exclusive operations must not starve behind new Trial requests.

```mermaid
flowchart TD
    CREATE[Create Simulation] --> FIFO[Persistent FIFO]
    FIFO --> LEASE[Acquire one Simulation lease]
    LEASE --> ACTIVE[One active Simulation]
    ACTIVE --> DISPATCH[Dispatch up to N Trial slots]
    DISPATCH --> JVM[One Ludii JVM]
    JVM --> RESULT[Persist Trial result before slot release]
    RESULT --> DONE{All Trials resolved?}
    DONE -->|No| DISPATCH
    DONE -->|Yes| RELEASE[Release Simulation lease]
    RELEASE --> FIFO
```

A Trial slot is released only after its terminal outcome has been persisted. Trial claiming is atomic: verify the Simulation lease and dispatch state, select the next pending Trial in stable trial-number order, mark it running and create its Attempt, commit, then send the RPC request. Execution occurs outside a SQLite transaction. Completion/failure is persisted before the slot is made available again.

Simulation states are `queued`, `running`, `pausing`, `paused`, `completed`, `cancelled`, and `failed`. Trial states are `pending`, `running`, `completed`, `truncated`, `cancelled`, `failed`, and `skipped`.

| Operation | Contract |
| --- | --- |
| Create | Persist the immutable execution snapshot and pending Trials, then append to the FIFO tail. |
| Pause | Stop new dispatch, drain all in-flight Trial requests, persist outcomes, transition to `paused`, and release the Simulation lease. |
| Resume | Change `paused` to `queued`; the Simulation returns at the FIFO tail. |
| Cancel | User cancellation is available from `paused`; preserve completed results and skip remaining pending Trials. |
| Complete | Complete only when all requested Trials are `completed` or `truncated`. |
| Fail | Stop dispatch, drain other active Trials, preserve successful results, skip pending Trials, transition to `failed`. |
| Delete | Delete only terminal Simulations after the runtime control entry is released; Trial history cascades. |
| Runtime failure | Fail all in-flight attempts from that runtime generation, persist outcomes, retire the JVM, and do not automatically retry Trials. |
| Shutdown | Stop admission, drain or resolve active work, persist it, leave the Simulation paused when appropriate, then stop the JVM. |

A workload receives additional slots only up to the limit recorded for its exact game source, Option–Item selections, agent assignments/configuration, and Ludii version after its mutable state ownership and execution isolation have been tested. The canonical catalogue declares an approved eight-Trial ceiling for every profile and a separate test-only candidate ceiling of sixteen. The real-executor acceptance suite exercises generic 4/8/12/16 overlap, with isolation, failure, cancellation, executor cleanup, shutdown, and exact-release checks; the candidate ceiling is not production-approved until that suite runs successfully and the catalogue is explicitly promoted. Rust matches the complete profile before applying its approved ceiling; an unknown, unverified, or mismatched workload remains exclusive in the same JVM. The campaign runner also verifies that the Kotlin runtime JARs embed the same catalogue as the canonical source, preventing a stale distribution from applying a different concurrency allowlist. A verified concurrency ceiling is not a statement that eight slots are memory-safe or faster. The benchmark campaign uses a configurable positive slot ladder and filters points against these profile-specific ceilings.

## 7. Trial seeds and randomness

When a Simulation is persisted, Rust generates a fresh signed 64-bit game seed for every Trial directly from the operating system's cryptographically secure random source. The seed is independent per Trial; it is not derived from a Simulation master seed, Trial number, hash, process, runtime generation, slot, thread, coroutine, dispatch order, or clock.

The seed is stored in `trials_of_simulation.seed_of_game` before dispatch. SQLite requires a seed on every Trial, enforces uniqueness within one Simulation, and prevents changes after insertion. Different Simulations may reuse the same numeric seed. The Kotlin runtime applies the exact persisted seed to the initial Ludii Context RNG and records that applied value in its event trace.

This controls the root Context RNG, not every source of randomness in every Ludii agent. The built-in Random agent uses `ThreadLocalRandom`; its decisions are not reproducible from the Volvelle Trial seed. Volvelle does not promise deterministic replay or identical outcomes across runs.

For fixed-work experiments, the harness creates a fresh random per-Trial seed plan and pairs that plan across slot counts within each workload/repetition. The plan is persisted for safe resume. A new campaign receives new seeds. Paired benchmark inputs do not imply deterministic agent decisions.

## 8. Ludii 1.3.14 integration and concurrency boundary

Use the unmodified Ludii 1.3.14 artifact. All integration behavior belongs in Volvelle's Kotlin adapter around public Ludii APIs.

- **Per-Trial object ownership:** every active Trial owns its own `Game`, `Context`, `Trial`, RNG state, agent instances, search state, and result. Never share a mutable `Game` or agent instance between active Trials.
- **Context RNG copies:** the audited Ludii `Context` copy constructor may use a process-wide static RNG. The adapter must use the supported seeded-copy path where required and test that Context copies created for concurrent Trials do not share mutable RNG state.
- **Random agent:** Ludii's built-in Random agent uses `ThreadLocalRandom`; Volvelle's game seed does not seed that source. Record this limitation rather than claiming deterministic agent output.
- **UCT/MCTS:** Ludii MCTS owns mutable search state and an executor; its default thread count is one but it supports nested parallelism. Start Connect Four UCT with one search thread per Trial so the Volvelle Trial-slot count is the only initial parallelism dimension. Increase nested agent threads only after separate measurement and oversubscription tests.
- **AI registry:** the registry is static. Volvelle may read it and construct fresh agents, but must not mutate/register agents while Trials execute.
- **Game loading:** `Game.start()` stores state on a Game instance. Load/compile a distinct Game for each Trial. Serialize only the narrow loader operation if the Ludii loader's static path is not concurrency-safe; do not serialize the entire Trial unnecessarily.
- **Cancellation:** Ludii model/agent calls are synchronous. Coroutine cancellation cannot preempt a blocked call. Observe cancellation at safe adapter checkpoints; a call that does not return requires retiring the single runtime, which affects all in-flight Trials.

The single runtime gate protects loader/global Ludii operations from Trial execution when required. Runtime tests must cover inspection before Trials, Trials before later inspection, and exclusive-operation starvation prevention.

## 9. Machine settings and resource ownership

The user-facing machine preference remains a global Trial-slot preference (`all_available` or a positive `limited` count), persisted in Tauri Store rather than SQLite. Hardware facts and the memory-admission plan are startup snapshots; live CPU/memory/slot usage belongs in the Usage view. Every byte quantity crossing the Tauri boundary is an exact decimal string and is formatted in GiB without converting through JavaScript `number`.

The canonical resource contract is `scripts/backend-validation/resource-policy.json`; Rust embeds it and Python loads it. Its `capacityModel` defines the capacity operation as the minimum of CPU capacity, memory capacity, the exact workload correctness ceiling, the saved operator preference, and the runtime representation limit. Its memory formula is `1 + floor((usable memory - shared runtime baseline) / marginal additional-slot cost)`. The shared baseline is the configured JVM heap plus native/JVM overhead; the envelope policy defines that overhead as the greater of half the heap or its configured minimum, and the OS/application reserve as the greater of five percent of effective memory or its configured minimum. Without an operator-reviewed campaign calibration, each additional Trial is budgeted as one complete runtime envelope. An explicit `VOLVELLE_TRIAL_SLOT_MEMORY_MIB` substitutes the marginal per-slot budget from an operator-reviewed workload-class calibration; the current 214 MiB evidence remains marked `ready_for_operator_review_not_automatically_approved` and is not automatically enabled. The global allocator ceiling has no fixed four/eight-slot policy cap: CPU capacity is the strictest of process-available parallelism, online logical CPUs, process affinity, and any finite cgroup CPU quota. Physical-core topology is recorded when available, but it is not substituted for logical parallelism; memory capacity uses the stricter host/cgroup memory limit and available headroom; the result is also bounded by saved preference and Kotlin's signed capacity representation. Finite CPU quotas are floored to whole Trial slots, with one throttled slot retained for a positive sub-core quota. Linux probing reads cgroup v1/v2 memory and CPU limits through the process hierarchy and records affinity, swap, memory PSI, memory high/max/fail/OOM counters, and CPU throttling counters. These diagnostics and the calculated limiting constraint are written to startup logs. Calibration evidence also produces separate Random-only and UCT-containing candidate memory capacities for diagnostics; the candidates do not automatically override the conservative global budget, and the 214 MiB UCT-containing evidence still requires operator review. Unreadable finite cgroup memory data fails closed to the policy's conservative one-slot fallback rather than substituting looser host headroom. The currently verified workload profiles independently cap each Simulation at eight until Milestone C certifies higher concurrency. Live pressure samples already include memory consumed by the running JVM, so adaptive admission preserves the remaining OS/application reserve and applies the marginal budget only to new Trial slots rather than counting the baseline JVM envelope twice. Pressure can temporarily reduce new admission; it never preempts in-flight Trials.

The Settings Performance section exposes the memory-limit source, heap-configuration source, estimated heap and native overhead, total runtime envelope, per-additional-slot budget, memory-supported slot count, and system/application reserve. These are application admission estimates, not OS-enforced RSS limits; cgroups remain the kernel containment boundary. The JVM heap must not be set equal to the cgroup hard limit. Machine-settings implementation details, cgroup sampling, campaign resource attribution, and the recommended 24 GiB / 8-vCPU benchmark environment are documented in [Testing and performance](testing-and-performance.md).

## 10. Runtime and benchmark acceptance

The implemented execution topology is one Kotlin runtime composition root and one distribution. It serves inspection, compilation, agent discovery, and Trial execution through one JSON-RPC endpoint. Rust owns one lazy runtime supervisor, one child process generation at a time, one RPC peer, one runtime-generation identity, and one bounded Trial-slot allocator.

The persistence and lifecycle contracts include persistence-before-slot-release, immutable per-Trial seeds, out-of-order RPC correlation, pause/drain, crash handling, no automatic Trial retry, and v1 application contracts. The workload catalogue and benchmark artifacts use one runtime process per point and vary only the logical Trial-slot count.

The reviewed Connect Four workload uses the supplied Ludii description with the explicit `Modelisation/1D` Option–Item selection. The two-dimensional item is not part of the benchmark workload contract. The implementation uses the exact registered Ludii names `Random` and `UCT`, with inspected defaults and explicit UCT limits pinned in the canonical benchmark workload catalogue. The source fixture and Ludii 1.3.14 JAR are fingerprinted; all Connect Four execution and agent-registry acceptance paths must use `Modelisation/1D`.

Before running a performance campaign, all frontend, Rust, Kotlin, runtime-integration, and packaged-acceptance checks must pass; every workload profile must be reviewed and marked `verified`; and the machine must satisfy the configured memory, CPU, RSS, and throttling policies. The benchmark runner previews the configured positive 1/2/4/8 slot ladder for all eight verified profiles. Before any real campaign point launches, it checks that the runtime classpath's embedded workload catalogue matches the canonical source and records the catalogue/JAR fingerprints. Run and review the paired 1/2/4 fixed-work memory calibration described in [Testing and performance](testing-and-performance.md). Only set the campaign-derived `VOLVELLE_TRIAL_SLOT_MEMORY_MIB` value after operator review; without it, each additional slot is charged the conservative full-runtime envelope. Neither mode applies a fixed global four/eight-slot ceiling: the resource formula decides the memory cap, while the verified workload catalogue currently keeps each profile at eight. This is benchmark eligibility, not performance approval. The recommended measurement host has a 24 GiB cgroup memory limit and eight available logical CPUs; select the JVM heap and abort thresholds from measured Connect Four UCT working-set evidence.
