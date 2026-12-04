import { createFileRoute } from "@tanstack/react-router";

import { PageForProjectCreation } from "@/features/projects/pages/page-for-project-creation";
import { loaderForStateOfDevelopmentRoute } from "@/shared/router/state-of-development-route";

const Route = createFileRoute("/projects/create")({
  component: PageForProjectCreation,
  loader: loaderForStateOfDevelopmentRoute("/projects/create"),
});

export { Route };
