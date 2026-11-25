import { createFileRoute } from "@tanstack/react-router";

import { PageForOverview } from "@/features/overview/page-for-overview";
import { beforeLoadForDevelopmentRouteState } from "@/shared/router/development-route-state";

const Route = createFileRoute("/")({
  beforeLoad: beforeLoadForDevelopmentRouteState("/"),
  component: PageForOverview,
});

export { Route };
