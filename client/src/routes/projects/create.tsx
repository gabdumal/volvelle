import { createFileRoute } from "@tanstack/react-router";

import { PageToCreateProject } from "@/features/projects/page-to-create-project";
import { beforeLoadForDevelopmentRouteState } from "@/shared/router/development-route-state";

const Route = createFileRoute("/projects/create")({
  beforeLoad: beforeLoadForDevelopmentRouteState("/projects/create"),
  component: PageToCreateProject,
});

export { Route };
