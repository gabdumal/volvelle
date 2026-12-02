import { createFileRoute } from "@tanstack/react-router";

import { PageForSimulationQueue } from "@/features/simulations/page-for-simulation-queue";
import { loaderForStateOfDevelopmentRoute } from "@/shared/router/state-of-development-route";

const Route = createFileRoute("/")({
  component: PageForSimulationQueue,
  loader: loaderForStateOfDevelopmentRoute("/"),
});

export { Route };
