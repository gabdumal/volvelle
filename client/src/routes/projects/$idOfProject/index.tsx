import { createFileRoute } from "@tanstack/react-router";

import { PageForProjectDetail } from "@/features/projects/page-for-project-detail";
import { Route as ProjectRoute } from "@/routes/projects/$idOfProject/route";

const ProjectDetailRouteComponent = () => {
  const project = ProjectRoute.useLoaderData();

  return <PageForProjectDetail project={project} />;
};

const Route = createFileRoute("/projects/$idOfProject/")({
  component: ProjectDetailRouteComponent,
});

export { Route };
