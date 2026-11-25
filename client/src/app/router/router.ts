import { createRouter } from "@tanstack/react-router";

import { queryClient } from "@/app/query/query-client";
import { routeTree } from "@/routeTree.gen";
import { NotFoundPage } from "@/shared/components/feedback/not-found-page";
import { PageForPending } from "@/shared/components/feedback/page-for-pending";
import { PageForUnknownError } from "@/shared/components/feedback/page-for-unknown-error";

const router = createRouter({
  context: { queryClient },
  defaultErrorComponent: PageForUnknownError,
  defaultNotFoundComponent: NotFoundPage,
  defaultPendingComponent: PageForPending,
  defaultPreload: "intent",
  defaultPreloadStaleTime: 0,
  defaultViewTransition: true,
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
