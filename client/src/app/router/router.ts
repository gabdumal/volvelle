import { createRouter } from "@tanstack/react-router";

import { queryClient } from "@/app/query/query-client";
import { ErrorRoute } from "@/app/router/components/error-route";
import { NotFoundRoute } from "@/app/router/components/not-found-route";
import { PendingRoute } from "@/app/router/components/pending-route";
import { routeTree } from "@/routeTree.gen";

const router = createRouter({
  context: { queryClient },
  defaultErrorComponent: ErrorRoute,
  defaultNotFoundComponent: NotFoundRoute,
  defaultPendingComponent: PendingRoute,
  defaultPreload: "intent",
  defaultPreloadStaleTime: 0,
  defaultViewTransition: {
    // Search/hash updates should not supersede the page transition that brought us here.
    types: ({ pathChanged }) => (pathChanged ? [] : false),
  },
  notFoundMode: "fuzzy",
  routeTree,
  scrollRestoration: true,
});

declare module "@tanstack/react-router" {
  interface Register {
    router: typeof router;
  }
}

export { router };
