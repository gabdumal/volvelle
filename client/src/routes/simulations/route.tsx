import { Outlet, createFileRoute } from "@tanstack/react-router";

import { queriesOfSimulation } from "@/features/simulations/data-access/queries-of-simulation";
import { startQueryOfRoute } from "@/shared/router/loading-of-resource";

const Route = createFileRoute("/simulations")({
  component: Outlet,
  loader: ({ context }) => {
    // The parent route owns queue data loading so the index route remains a focused page view.
    startQueryOfRoute({
      optionsOfQuery: queriesOfSimulation.queueStatus(),
      queryClient: context.queryClient,
    });
    startQueryOfRoute({
      optionsOfQuery: queriesOfSimulation.queue(),
      queryClient: context.queryClient,
    });
    return null;
  },
});

export { Route };
