import { createRouter } from "@tanstack/react-router";

import { queryClient } from "@/app/query/query-client";
import { routeTree } from "@/routeTree.gen";
import { NotFoundPage } from "@/shared/components/feedback/not-found-page";

const router = createRouter({
  context: { queryClient },
  defaultNotFoundComponent: NotFoundPage,
  defaultPreload: "intent",
  defaultPreloadStaleTime: 0,
  defaultViewTransition: true,
  notFoundMode: "root",
  routeTree,
  scrollRestoration: true,
});

declare module "@tanstack/react-router" {
  interface Register {
    router: typeof router;
  }
}

export { router };
