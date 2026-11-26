# Resource lifecycle

Feature modules own entity-specific APIs, query keys, validation, and error classification. Shared modules coordinate routing, cache behavior, forms, and feedback.

## Ownership

- Generated command types describe the IPC contract; feature APIs validate every runtime response before it reaches the Query cache.
- Feature query definitions own stable query keys and query functions. Routes and pages reuse the same query options.
- Router loaders coordinate critical data, pending UI, and not-found navigation. Query is the source of truth for resource data.
- Feature mutation hooks own writes; shared cache helpers apply the matching cache policy.

## List resources

1. Validate search parameters in the route.
2. Start list loading with `startQueryOfRoute` when the page shell should remain visible while its content loads.
3. Render `PageToListEntities`, which observes the same query with `useSuspenseQuery` inside a local Suspense boundary.
4. An empty array shows the empty-list state; a non-empty list with no filter matches shows the no-results state.
5. A query failure reaches the route error boundary, which should use `PageForErrorOnRouteOfEntity`.

## Detail resources

1. Load critical data in the parent resource route with `loadEntityOfRoute`. It uses the shared query options and `staleTime: Infinity`.
2. Feature definitions provide entity names and error predicates. Known not-found errors become Router `notFound` control flow; recognized load errors use entity-specific load feedback; unexpected errors use `PageForUnknownError`.
3. The child detail/edit page observes the same query with `useSuspenseQuery`; do not keep a second resource copy in Router loader data.
4. Configure an entity-specific `notFoundComponent` on the resource route when contextual recovery is available.

## Mutations and cache

- When create/update returns the full detail DTO, use `synchronizeEntityInQueryCache` to seed the exact detail query and invalidate the collection query.
- When a mutation returns only a summary DTO, use `invalidateEntityInQueryCache`. Do not write a summary into a detail cache. Prototype create/update return summaries; the detail DTO also contains source content.
- Delete removes the exact detail query and invalidates the collection query with `removeEntityFromQueryCache`.
- Form success callbacks should navigate; mutation hooks own cache synchronization. The shared form handles field errors and operation feedback.

## Retry and errors

`classifyErrorOfEntityLoad` checks not-found predicates first, then recognized load-error predicates, and otherwise returns `unexpected`. Route loaders and route error components use this same classification.

`useRetryOfEntityRoute` removes and reloads the failed exact query, then invalidates only the route that owns the failure. If the resource is now missing, the normal not-found path is used. Retry failures keep the error page visible and show a toast.

The command adapter distinguishes rejected IPC calls, typed command errors, malformed command-error payloads, and invalid API responses. Runtime DTO validation failures use `InvalidApiResponseError`; malformed typed errors use `InvalidCommandErrorResponse`.

## Development overrides

Route states are configured in `src/app/development/route-state-overrides.local.ts`. Use `pending`, `not-loaded`, `not-found`, or `error`; `null` keeps normal behavior. Route IDs are canonicalized without a trailing slash. Overrides apply to foreground loaders, not speculative preloads. A pending route waits for Router cancellation; `not-found` uses native Router control flow; `not-loaded` throws a recognized `CommandTransportError`; `error` throws an unexpected `Error`.

Query states are configured separately in `src/app/development/query-state-overrides.local.ts`. A `pending` resource state leaves its query unresolved before the feature API call. This affects every consumer of that query, not a specific route. With `staleTime: Infinity`, previously cached successful data may prevent the query function from running; use a fresh Query cache when testing.

## Adding a feature

1. Generate its IPC commands, DTOs, rules, names, and error codes from Rust.
2. Add a feature API with runtime schemas, reuse `SCHEMA_OF_ENTITY_ID`, and define feature-specific error predicates.
3. Define feature-owned query keys/options and development query IDs. Include parent IDs in keys for nested resources.
4. Add a feature definition, routes, and navigation using the shared resource lifecycle.
5. Reuse `PageToListEntities`, `PageToDetailEntity`, `PageToFillFormForEntity`, and `useFormForEntity` where their behavior fits. Keep entity-specific fields, validation, and navigation in the feature.
6. Select the cache helper based on the mutation response shape.
