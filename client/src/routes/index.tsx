import { createFileRoute } from "@tanstack/react-router";

import { queriesOfSimulation } from "@/features/simulations/data-access/queries-of-simulation";
import { PageForSimulationQueue } from "@/features/simulations/pages/page-for-simulation-queue";
import { startQueryWithDevelopmentState } from "@/shared/router/loading-of-entity-with-development-state";

const Route = createFileRoute("/")({
  component: PageForSimulationQueue,
  loader: async ({ abortController, context, preload }) => {
    // Render the page shell immediately; the queue sections observe these queries and
    // render their own loading, stale-data, and error states as the results arrive.
    await Promise.all([
      startQueryWithDevelopmentState({
        abortController,
        idOfRoute: "/",
        optionsOfQuery: queriesOfSimulation.queueStatus(),
        preload,
        queryClient: context.queryClient,
      }),
      startQueryWithDevelopmentState({
        abortController,
        idOfRoute: "/",
        optionsOfQuery: queriesOfSimulation.queue(),
        preload,
        queryClient: context.queryClient,
      }),
    ]);
    return null;
  },
});

export { Route };
