# Resource lifecycle conventions

These conventions are the shared contract for list and detail resources. Feature folders provide entity-specific API behavior; shared modules coordinate route loading, cache consistency, and feedback.

## Ownership

- **Generated command types** describe the compile-time IPC contract. They do not validate runtime values.
- **Feature API modules** unwrap command results, classify feature-specific command errors, and validate every returned DTO with a runtime schema.
- **Feature query definitions** own query keys and query functions. Pages and routes reuse the same query options.
- **TanStack Router** coordinates critical route data, pending route UI, and resource not-found navigation.
- **TanStack Query** is the single source of truth for resource data. Route loaders seed the Query cache; page components observe that cache with `useSuspenseQuery`.
- **Shared feedback components/hooks** own consistent loading errors and retry behavior.
- **Feature mutation hooks** own API mutations. Shared cache helpers keep detail/list cache updates consistent.

## List route

1. Validate URL search parameters in the route.
2. Use `startQueryOfRoute` in the loader for list data when the ListPage must render its own skeleton without replacing the page shell.
3. Render the shared `ListPage`, which observes the same query using `useSuspenseQuery` inside its local Suspense boundary.
4. A successful empty array renders the empty-list state; a non-empty array with no local filter matches renders the no-results state.
5. A failed query is retained in the Query cache and thrown by the Suspense observer into the route error component.
6. The route error component uses `EntityRouteErrorPage`, which supplies the shared asynchronous retry action and entity-specific retry toast.

## Detail route

1. Use `loadEntityOfRoute` in the parent resource route loader.
2. It executes the shared Query options, classifies the feature's not-found errors, and throws TanStack Router's `notFound` control-flow error for known missing resources. The shared loader uses `staleTime: Infinity`, not `"static"`: the application relies on mutation invalidation, and Query documents that `"static"` blocks invalidation-driven refetching while `Infinity` still permits explicit invalidation.
3. Unexpected failures propagate to the route error component and use the shared `PageForUnknownError`, which presents a user-facing `EmptyForUnknownError` rather than exposing TanStack Router's diagnostic ErrorComponent UI.
4. The child Detail/Edit route reads the same query using `useSuspenseQuery`; it must not treat Router loader data as a second resource cache.
5. Configure an entity-specific `notFoundComponent` on the resource route. The application router uses fuzzy not-found handling so the closest resource route can provide contextual recovery UI; unmatched paths still use the application fallback.

## Retry contract

- The shared error page invokes an asynchronous retry action.
- On error-page mount, `useRetryOfEntityRoute` resets TanStack Query's error-reset boundary, as recommended for Suspense query integration.
- A user retry removes the failed exact query, fetches it through the same Query options, and invalidates the Router only after data is available. The Router then invalidates only the resource route whose error boundary is being retried, consumes the seeded Query cache, and resets that route error boundary. This avoids re-running unrelated active route loaders.
- If the retry still fails, the error page stays visible and a shared entity-specific error toast explains that the resource could not be reloaded.
- If retry discovers that the resource no longer exists, Router invalidation reruns the entity loader so the normal `notFound` classification and page are used. TanStack Router not-found control-flow errors are recognized separately and are not reported as retry failures.

## Error classification

`classifyErrorOfEntityLoad` is the shared decision point for resource errors. It checks known not-found errors first, then recognized resource-load errors, and otherwise returns `unexpected`. The same classification is used by the route loader and the entity route error component so a not-found response cannot accidentally become a generic loading page. Feature definitions provide only the error predicates and entity names.

The command adapter wraps only rejected IPC calls as `CommandTransportError`. It validates the common shape of typed command errors before converting them to feature API errors; malformed command-error payloads become `InvalidCommandErrorResponse`. Typed command-result errors are converted outside the transport catch, and runtime DTO schema failures remain `InvalidApiResponseError`. This prevents programming mistakes in error mapping from being mislabeled as transport outages.

## Runtime response validation

Generated TypeScript DTOs are not runtime checks. Every feature API method returning entity data must validate the unwrapped IPC response before it enters the Query cache or mutation success handlers. Invalid responses throw `InvalidApiResponseError` and follow the normal resource-load error path.

## Create, update, and delete cache contract

- Create/update set the returned entity into its detail query and invalidate its collection query.
- Delete removes the exact detail query and invalidates its collection query.
- Feature mutation hooks use `synchronizeEntityInQueryCache` or `removeEntityFromQueryCache` to apply these rules consistently.
- Form submission owns field-level server errors and create/update messages. Its success callback should perform navigation only; cache synchronization belongs to the mutation hook.
- Delete confirmation owns delete failure/success messages and handles navigation failure separately from deletion failure.

## Adding another entity

For each new resource:

1. Add generated command bindings and generated entity names/rules.
2. Add feature Zod schemas for detail DTOs and list DTOs, checked with `satisfies` against generated types.
3. Validate every API response with `validateApiResponse`.
4. Export a feature `DEFINITION_OF_ENTITY` containing `names` and `isNotFoundError`.
5. Create query options with stable feature-owned query keys.
6. Use `startQueryOfRoute` for a list with a local content skeleton, and `loadEntityOfRoute` for critical detail data.
7. Use `EntityRouteErrorPage` for route errors and `PageForEntityIsNotFound` for contextual not-found UI.
8. Use the shared cache mutation helpers in create/update/delete mutation hooks.
9. Reuse the generic ListPage, DetailPage, and EntityForm abstractions rather than duplicating page-state handling.

## State coverage

| State                               | Owner                                        | Expected handling                                                        |
| ----------------------------------- | -------------------------------------------- | ------------------------------------------------------------------------ |
| List pending                        | ListPage Suspense                            | List skeleton inside the page shell                                      |
| Detail pending                      | Router loader                                | Detail skeleton                                                          |
| Successful empty collection         | ListPage                                     | Empty-list component                                                     |
| Successful search with zero matches | ListPage                                     | No-results component                                                     |
| Known missing entity                | Router `notFound`                            | Entity-specific not-found page                                           |
| Recognized resource load failure    | Router error boundary                        | Entity-specific loading-error page                                       |
| Unexpected load failure             | Router error boundary                        | Generic `PageForUnknownError` with `EmptyForUnknownError`                |
| Retry in progress                   | React transition                             | Retry button remains pending                                             |
| Retry fails                         | Shared retry hook                            | Loading-error page remains and an error toast appears                    |
| Invalid IPC response                | Feature API validation                       | Normal loading-error path; malformed data never enters Query cache       |
| Malformed typed command error       | Shared command adapter                       | Explicit `InvalidCommandErrorResponse`; no unsafe error-field access     |
| Create/update failure               | Shared entity form                           | Field-level errors or operation error toast                              |
| Create/update success               | Feature mutation hook + shared form          | Cache synchronized, then navigation and success feedback                 |
| Delete failure                      | Shared delete dialog                         | Confirmation stays open and error toast appears                          |
| Delete success                      | Feature mutation hook + shared delete dialog | Detail cache removed, list invalidated, then success feedback/navigation |

## Development route-state overrides

Route pending inspection is configured in the ignored `src/app/development/route-state-overrides.local.ts` file. Copy `route-state-overrides.local.example.ts` to that filename and set any canonical route IDs to `"pending"`, `"not-found"`, `"error"`, or `null` for normal behavior. The example is an exhaustive `Record<RouteIdOfDevelopmentRoute, DevelopmentRouteState | null>`, so every distinct navigable URL path is represented and checked against the generated route tree.

Route IDs that differ only by a trailing slash are one route-state identity. `normalizeRouteIdOfNavigableRoute` removes a trailing slash from every generated navigable route ID, except the root route `/`, which remains `/`. Consequently, `/projects` and `/projects/` share the single `/projects` configuration entry; `/projects/$idOfProject` and `/projects/$idOfProject/` share the single `/projects/$idOfProject` entry. The same normalization applies to any future route IDs with a trailing-slash alias. Do not add duplicate slash variants to the local configuration.

The development override is applied in route `loader` functions, not `beforeLoad`, so `"pending"` exercises the route-loading pending branch and the route's configured `pendingComponent`, while `"not-found"` exercises the route's native not-found handling. The Projects layout route does not own a state gate: the Projects index loader owns the `/projects` URL state. The Project detail resource route owns `/projects/$idOfProject` and its `SkeletonOfPageToDetailEntity`; the detail index child does not install a second gate. This avoids making layout loaders hold descendant pages and avoids competing pending components for the same URL.

Routes without an explicit pending component use `defaultPendingComponent` (`PageForPending`). Routes with an explicit pending component, such as Project detail, use their specialized feedback.

The gate skips speculative preloads (`preload: true`) so merely hovering over a sidebar link cannot leave a route preloaded in an unresolved state. A foreground navigation configured as `"pending"` waits until Router aborts that loader invocation. The loader then exits without starting any further query work. This makes the pending state cancellable by navigating elsewhere.

Routes without other loading work use `loaderForDevelopmentRouteState(routeId)`. Routes with existing loader work call `applyDevelopmentRouteStateForNavigation` at the beginning of their loader and return early when the pending gate is released by cancellation.

The development route-state override also supports `"not-found"`. The route loader throws TanStack Router's `notFound({ routeId })` control-flow error, targeting the actual registered route ID. The nearest matching `notFoundComponent` (for example, the Project detail route's `PageForProjectIsNotFound`) or the router-wide default handles the result. This is not a manually rendered placeholder and does not invoke the feature API. Speculative preloads skip all development overrides.

A route configured as `"not-found"` is not rendered as a fake 404 page. Its foreground loader throws TanStack Router's native `notFound({ routeId })` error, targeting that registered route. Router then selects the route's own `notFoundComponent` or the nearest applicable parent/default not-found component. This allows Projects detail to exercise `PageForProjectIsNotFound` using the same lifecycle as a genuinely missing Project. Speculative preloads skip the override.

The development route-state override also supports `"error"`. The route loader throws a regular `Error` containing the canonical route ID. This intentionally exercises the route's unexpected-error branch: entity route error components classify it as `unexpected` and render TanStack Router's error component; routes without a custom error component use the configured Router fallback. It is deliberately not classified as a known resource load error or not-found error. Use this state to inspect generic error-boundary behavior.

### Development route state: `not-loaded`

The `not-loaded` override throws a `CommandTransportError`, which is classified by entity definitions as a recognized resource loading failure. For Projects, use `/projects/$idOfProject` to exercise the detail resource loader and `/projects/$idOfProject/edit` to exercise the Edit child loader. Both render the entity-specific not-loaded feedback; the Edit route has its own error boundary so retry invalidates the route whose loader failed.

### Development override: `not-loaded`

`not-loaded` simulates a recognized resource-loading failure by throwing `CommandTransportError`. Project error classification recognizes that type as `load-error`, which renders `PageForEntityIsNotLoaded`. Configure `/projects/$idOfProject` to test the detail resource loader, or `/projects/$idOfProject/edit` to test the edit route loader. The edit route has a local entity error boundary so retry invalidates the route that owns the simulated failure.

## Development query-state overrides

Query pending inspection is configured separately from route state in `src/app/development/query-state-overrides.local.ts`. The exhaustive `QueryStateOverrides` record currently exposes `projects:list` and `projects:detail`. Set either entry to `"pending"` to hold that shared query before its feature API method is called, or `null` for normal behavior. These identifiers describe feature resources rather than URLs: `projects:list` affects all consumers of the Projects collection query, while `projects:detail` affects the detail query for every Project ID.

The override is applied in the feature-owned query functions, so it is shared by route loaders and Suspense observers using the same query options. The Projects list starts its query without awaiting it in the route loader, so `projects:list: "pending"` leaves the list content in its local Suspense fallback. The Project detail parent loader awaits its detail query, so `projects:detail: "pending"` keeps the route in its Router pending state; it also prevents the Edit child from loading because Detail and Edit share the same parent detail resource query.

Query-state overrides are development-only. They do not reset or replace cached data: the application uses `staleTime: Infinity`, so a query with successful cached data may not execute its query function again. Clear the relevant Query cache or restart the application with a fresh cache before inspecting a pending override. The route-state and query-state configurations are independent; use route-state overrides to inspect route lifecycle states and query-state overrides to prevent a particular shared resource fetch.
