import { createFileRoute } from "@tanstack/react-router";

import { PageForSettings } from "@/features/settings/page-for-settings";
import { beforeLoadForDevelopmentRouteState } from "@/shared/router/development-route-state";

const Route = createFileRoute("/settings")({
  beforeLoad: beforeLoadForDevelopmentRouteState("/settings"),
  component: PageForSettings,
});

export { Route };
