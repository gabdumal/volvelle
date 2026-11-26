import { createRouter } from "@tanstack/react-router";

import { queryClient } from "@/app/query/query-client";
import { routeTree } from "@/routeTree.gen";
import { PageForUnknownError } from "@/shared/components/feedback/error/page-for-unknown-error";
import { PageForPending } from "@/shared/components/feedback/loading/page-for-pending";
import { NotFoundPage } from "@/shared/components/feedback/not-found/not-found-page";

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
