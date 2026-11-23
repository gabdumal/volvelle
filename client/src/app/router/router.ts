import { queryClient } from "@app/query/query-client";
import { NotFoundPage } from "@shared/components/feedback/not-found-page";
import { createRouter } from "@tanstack/react-router";

import { routeTree } from "@/routeTree.gen";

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
