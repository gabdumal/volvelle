import { Outlet, createFileRoute } from "@tanstack/react-router";

import { queriesOfSimulation } from "@/features/simulations/data-access/queries-of-simulation";
import { startQueryWithDevelopmentState } from "@/shared/router/loading-of-entity-with-development-state";

const Route = createFileRoute("/simulations")({
  component: Outlet,
  loader: async ({ abortController, context, preload }) => {
    // The parent route owns queue data loading so the index route remains a focused page view.
    await Promise.all([
      startQueryWithDevelopmentState({
        abortController,
        idOfRoute: "/simulations",
        optionsOfQuery: queriesOfSimulation.queueStatus(),
        preload,
        queryClient: context.queryClient,
      }),
      startQueryWithDevelopmentState({
        abortController,
        idOfRoute: "/simulations",
        optionsOfQuery: queriesOfSimulation.queue(),
        preload,
        queryClient: context.queryClient,
      }),
    ]);
    return null;
  },
});

export { Route };
