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
3. Unexpected failures propagate to the route error component.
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
| Unexpected load failure             | Router error boundary                        | Entity-specific loading-error page                                       |
| Retry in progress                   | React transition                             | Retry button remains pending                                             |
| Retry fails                         | Shared retry hook                            | Loading-error page remains and an error toast appears                    |
| Invalid IPC response                | Feature API validation                       | Normal loading-error path; malformed data never enters Query cache       |
| Malformed typed command error       | Shared command adapter                       | Explicit `InvalidCommandErrorResponse`; no unsafe error-field access     |
| Create/update failure               | Shared entity form                           | Field-level errors or operation error toast                              |
| Create/update success               | Feature mutation hook + shared form          | Cache synchronized, then navigation and success feedback                 |
| Delete failure                      | Shared delete dialog                         | Confirmation stays open and error toast appears                          |
| Delete success                      | Feature mutation hook + shared delete dialog | Detail cache removed, list invalidated, then success feedback/navigation |

## Development route pending overrides

Route pending inspection is configured in the ignored `src/app/development/route-state-overrides.local.ts` file. Copy `route-state-overrides.local.example.ts` to that filename and set one or more generated route IDs to `"pending"`. The `satisfies RouteStateOverrides` constraint catches route IDs that do not exist in the generated route tree.

Each route uses `beforeLoadForDevelopmentRouteState` in `beforeLoad`. TanStack Router runs the matched route `beforeLoad` chain serially before it starts the matched loaders, so a configured route holds the navigation before any loader in that matched route tree starts. In development, a configured foreground navigation waits until its Router `abortController.signal` is aborted. This holds the actual route pending lifecycle without starting the destination loaders. Speculative preloads (`preload: true`) bypass the override so hovering a sidebar link cannot leave a shared preload operation stuck. Since `defaultPreloadStaleTime` is zero, a subsequent foreground navigation runs its own beforeLoad check.

The local override is DEV-only and should be ignored by Git using `/src/app/development/route-state-overrides.local.ts`. Production builds never activate it. The former `VITE_DEV_QUERY_STATE` mechanism and its `import.meta.env` typing have been removed; Query-specific scenario simulation is intentionally outside this route-pending-only scope. `.env.development.local` is not needed by this mechanism and should be removed from the project if present.

### Configure local route pending states

1. Copy `src/app/development/route-state-overrides.local.example.ts` to `src/app/development/route-state-overrides.local.ts`.
2. Set any number of navigable route IDs to `"pending"`. The type `RouteStateOverrides` derives its keys from the generated TanStack Router route tree and excludes `__root__`.
3. Restart Vite after creating the local file.
4. Navigate to a configured route. Its `beforeLoad` waits on the Router-provided abort signal before its route loader can run. The pending state is released when Router cancels the outdated navigation, for example when navigating elsewhere.

Speculative intent preloads (`preload: true`) bypass the pending gate, so hovering/focusing a sidebar link does not leave a preload stuck. The foreground navigation still executes its own `beforeLoad` check. The route's explicit `pendingComponent`, when present, takes precedence over `defaultPendingComponent`; otherwise the global `PageForPending` is used.

At the project root, merge these entries into the existing `.gitignore` (do not replace the file, since it may already contain other project-specific ignores):

```gitignore
/src/app/development/route-state-overrides.local.ts
/.env.development.local
```

The uploaded source snapshot did not contain `.env.development.local`; if it exists in the project root, remove it with `rm -f .env.development.local`.
