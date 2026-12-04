import { createFileRoute } from "@tanstack/react-router";

import { PageForSettings } from "@/features/settings/pages/page-for-settings";
import { loaderForStateOfDevelopmentRoute } from "@/shared/router/state-of-development-route";

const Route = createFileRoute("/settings")({
  component: PageForSettings,
  loader: loaderForStateOfDevelopmentRoute("/settings"),
});

export { Route };
