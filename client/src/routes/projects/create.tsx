import { createFileRoute } from "@tanstack/react-router";

import { PageToCreateProject } from "@/features/projects/page-to-create-project";
import { loaderForDevelopmentRouteState } from "@/shared/router/development-route-state";

const Route = createFileRoute("/projects/create")({
  component: PageToCreateProject,
  loader: loaderForDevelopmentRouteState("/projects/create"),
});

export { Route };
