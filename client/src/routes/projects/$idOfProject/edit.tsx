import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";

import { queriesOfProject } from "@/features/projects/api/project.queries";
import { PageToEditProject } from "@/features/projects/page-to-edit-project";
import { Route as ProjectRoute } from "@/routes/projects/$idOfProject/route";
import { beforeLoadForDevelopmentRouteState } from "@/shared/router/development-route-state";

const ComponentForRouteToEditProject = () => {
  const { idOfProject } = ProjectRoute.useParams();
  const { data: project } = useSuspenseQuery(queriesOfProject.detail(idOfProject));

  return <PageToEditProject project={project} />;
};

const Route = createFileRoute("/projects/$idOfProject/edit")({
  beforeLoad: beforeLoadForDevelopmentRouteState("/projects/$idOfProject/edit"),
  component: ComponentForRouteToEditProject,
});

export { Route };
