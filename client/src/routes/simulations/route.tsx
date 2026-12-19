import { Outlet, createFileRoute } from "@tanstack/react-router";

import { queriesOfSimulation } from "@/features/simulations/data-access/queries-of-simulation";

const Route = createFileRoute("/simulations")({
  component: Outlet,
  loader: async ({ context }) => {
    await Promise.all([
      context.queryClient.query(queriesOfSimulation.queueStatus()),
      context.queryClient.query(queriesOfSimulation.queue()),
    ]);
  },
});

export { Route };
