import { createFileRoute } from "@tanstack/react-router";

import { PageForOverview } from "@/features/overview/page-for-overview";
import { loaderForStateOfDevelopmentRoute } from "@/shared/router/state-of-development-route";

const Route = createFileRoute("/")({
  component: PageForOverview,
  loader: loaderForStateOfDevelopmentRoute("/"),
});

export { Route };
