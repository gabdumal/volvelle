import { createFileRoute } from "@tanstack/react-router";

import { PageForSettings } from "@/features/settings/page-for-settings";
import { loaderForDevelopmentRouteState } from "@/shared/router/development-route-state";

const Route = createFileRoute("/settings")({
  component: PageForSettings,
  loader: loaderForDevelopmentRouteState("/settings"),
});

export { Route };
