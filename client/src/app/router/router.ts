import { createRouter } from "@tanstack/react-router";

import { queryClient } from "@/app/query/query-client";
import { routeTree } from "@/routeTree.gen";
import { PageForUnknownError } from "@/shared/components/feedback/error/page-for-unknown-error";
import { PageForPending } from "@/shared/components/feedback/loading/page-for-pending";
import { PageForNotFound } from "@/shared/components/feedback/not-found/page-for-not-found";

const router = createRouter({
  context: { queryClient },
  defaultErrorComponent: PageForUnknownError,
  defaultNotFoundComponent: PageForNotFound,
  defaultPendingComponent: PageForPending,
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
