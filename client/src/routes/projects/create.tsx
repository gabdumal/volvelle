import { createFileRoute } from "@tanstack/react-router";

import { createAncestorsOfProject } from "@/app/composition/ancestors-of-resource-hierarchy";
import { PageForProjectCreation } from "@/features/projects/pages/page-for-project-creation";
import { loaderForStateOfDevelopmentRoute } from "@/shared/router/state-of-development-route";

const ComponentForRouteToCreateProject = () => (
  <PageForProjectCreation ancestors={createAncestorsOfProject()} />
);

const Route = createFileRoute("/projects/create")({
  component: ComponentForRouteToCreateProject,
  loader: loaderForStateOfDevelopmentRoute("/projects/create"),
});

export { Route };
