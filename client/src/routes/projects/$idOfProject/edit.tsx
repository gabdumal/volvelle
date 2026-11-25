import { createFileRoute } from "@tanstack/react-router";

import { PageForProjectEditing } from "@/features/projects/page-for-project-editing";
import { Route as ProjectRoute } from "@/routes/projects/$idOfProject/route";

const ProjectEditRouteComponent = () => {
  const project = ProjectRoute.useLoaderData();

  return <PageForProjectEditing project={project} />;
};

const Route = createFileRoute("/projects/$idOfProject/edit")({
  component: ProjectEditRouteComponent,
});

export { Route };
