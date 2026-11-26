# Resource and page architecture

Feature modules own entity-specific APIs, query keys, validation, mutations, and error classification. Shared modules coordinate routing, cache behavior, page composition, collections, forms, and feedback.

## Application navigation

- The global sidebar contains only application destinations: Overview, Projects, and Settings. Individual resource records never become sidebar entries.
- `HistoryNavigator` uses router/browser history and remains separate from parent navigation.
- Resource ancestry is rendered through `ResourceBreadcrumbs`. Desktop breadcrumbs collapse intermediate ancestors into a Base UI Dropdown Menu; mobile shows a compact link to the immediate parent resource.
- Resource tabs belong to the resource layout. They do not contribute entries to the global sidebar.

## Page composition

- `Page` is the shared route-page layout. It owns the page heading, optional breadcrumb, optional subtitle, optional page actions, and width behavior.
- Feature page components compose their own content inside `Page`; there are no generic `PageToListEntities` or `PageToDetailEntity` wrappers.
- `HeadingSection` clamps long headings to two lines and uses Base UI `Collapsible` to reveal the complete title.
- `Section` is used for meaningful content groups within a resource page.
- `EmptyCollection` represents a collection with no records. `EmptySearchResults` represents a populated collection with no matches. These are distinct from the page layout.

## Collections and tables

- `DataTable` is the shared TanStack Table v9 collection renderer. Feature-specific table modules own their columns and row presentations.
- `data-table-features.ts` explicitly registers sorting, filtering, visibility, pagination, row-model factories, and only the sort/filter functions used by current columns. This follows the Shadcn Base UI Data Table v9 setup.
- Desktop renders a semantic Shadcn Base UI table. Narrow layouts render feature-specific compact resource rows from the same TanStack row model. The table's sorting, filtering, and pagination state is shared by both presentations.
- `Item` is for simple standalone resource rows, not a replacement for the collection table abstraction.
- Project and Prototype summaries do not currently contain creation/update timestamps or Prototype counts, so their tables must not fabricate those values.

## Project collection and detail

1. The Projects route validates `searchTerm` in the URL and starts the Projects query.
2. `PageToListProjects` composes the page heading, New Project action, and `ProjectsTable`.
3. `ProjectsTable` uses the shared DataTable with feature-owned Project columns and a compact mobile row.
4. An empty Projects response renders `EmptyCollection`; a search with no matches renders `EmptySearchResults`.
5. The Project resource route loads the Project. Its detail page displays Project notes and the Prototypes collection directly, with a New Prototype action.
6. The Project detail index route has its own error boundary for the Prototypes collection query so failures are reported as Prototype-list failures rather than Project-detail failures.

## Prototype resource

1. Prototype commands are generated from the backend IPC contract. The feature API validates responses before they reach the Query cache.
2. Prototype query keys include both the Project ID and Prototype ID for detail queries, and the Project ID for list queries.
3. The Project route owns the Prototype collection. There is no separate top-level Prototypes navigation or collection route in this design.
4. The Prototype detail route loads the Prototype and owns Overview / Variants tabs. Variant generation and Variant pages remain future scope.
5. `?tab=` is authoritative when it contains a supported value. When absent, `volvelle:prototype:last-tab` in local storage provides the initial tab; if there is no saved preference, Overview is used. The chosen initial tab is written into the URL with `replace`.
6. Changing tabs updates `?tab=` with `replace` and saves the shared Prototype tab preference. The preference is shared across all Prototypes, not scoped to a resource ID.
7. Prototype creation invalidates the owning Project's Prototype-list query. Since create returns a summary DTO rather than source content, it does not seed the detail query cache.

## Mutations and cache

- When create/update returns the full detail DTO, use `synchronizeEntityInQueryCache` to seed the exact detail query and invalidate the collection query.
- When a mutation returns only a summary DTO, use `invalidateEntityInQueryCache` or invalidate only the owning collection query. Do not write a summary into a detail cache.
- Delete removes the exact detail query and invalidates the collection query with `removeEntityFromQueryCache`.
- Form success callbacks navigate; mutation hooks own cache synchronization. Shared forms handle field errors and operation feedback.

## Retry and errors

`classifyErrorOfEntityLoad` checks not-found predicates first, then recognized load-error predicates, and otherwise returns `unexpected`. Route loaders and route error components use this same classification.

`useRetryOfRouteOfEntity` removes and reloads the failed exact query, then invalidates only the route that owns the failure. If the resource is now missing, the normal not-found path is used. Retry failures keep the error page visible and show a toast.

The command adapter distinguishes rejected IPC calls, typed command errors, malformed command-error payloads, and invalid API responses. Runtime DTO validation failures use `InvalidApiResponseError`; malformed typed errors use `InvalidCommandErrorResponse`.

## Development feedback overrides

The local development override mechanism remains part of the application. Route states are configured in `src/app/development/route-state-overrides.local.ts`. Use `pending`, `not-loaded`, `not-found`, or `error`; `null` keeps normal behavior. Route IDs are canonicalized without a trailing slash. Overrides apply to foreground loaders, not speculative preloads. A pending route waits for Router cancellation; `not-found` uses native Router control flow; `not-loaded` throws a recognized `CommandTransportError`; `error` throws an unexpected `Error`.

Query states are configured separately in `src/app/development/query-state-overrides.local.ts`. A `pending` resource state leaves its query unresolved before the feature API call. This affects every consumer of that query, not a specific route. With `staleTime: Infinity`, previously cached successful data may prevent the query function from running; use a fresh Query cache when testing.

The current overrides cover Project and Prototype details, edit routes, and collections. Keep the override mechanism development-only and exercise the actual shared feedback components through the real route/query lifecycle.

## Adding a feature

1. Generate its IPC commands, DTOs, rules, names, and error codes from Rust.
2. Add a feature API with runtime schemas, reuse `SCHEMA_OF_ENTITY_ID`, and define feature-specific error predicates.
3. Define feature-owned query keys/options and development query IDs. Include parent IDs in keys for nested resources.
4. Add the resource route/layout and use `ResourceBreadcrumbs` for parent navigation.
5. Use `Page` directly and compose feature-owned content. Do not add generic page wrappers for each entity.
6. For structured collections, define feature-specific TanStack Table columns and compact mobile rows, then compose them with the shared `DataTable`.
7. Use the cache helper that matches the mutation response shape.

## Prototype update and deletion

Prototype detail pages expose Edit and Delete actions. Editing changes the prototype name and notes; the Ludii description remains unchanged because the generated `UpdateRequestOfPrototype` contract does not include source content. Deletion requires confirmation and returns the user to the containing Project. Prototype update invalidates the detail and list queries; deletion removes the detail query and invalidates the containing Project's prototype list.
