import { createFileRoute } from "@tanstack/react-router";

import { PageForOverview } from "@/features/overview/page-for-overview";
import { loaderForDevelopmentRouteState } from "@/shared/router/development-route-state";

const Route = createFileRoute("/")({
  component: PageForOverview,
  loader: loaderForDevelopmentRouteState("/"),
});

export { Route };
