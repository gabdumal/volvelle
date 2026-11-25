import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";

import { queriesOfProject } from "@/features/projects/api/project.queries";
import { PageForProjectEditing } from "@/features/projects/page-for-project-editing";
import { Route as ProjectRoute } from "@/routes/projects/$idOfProject/route";

const ProjectEditRouteComponent = () => {
  const { idOfProject } = ProjectRoute.useParams();
  const { data: project } = useSuspenseQuery(queriesOfProject.detail(idOfProject));

  return <PageForProjectEditing project={project} />;
};

const Route = createFileRoute("/projects/$idOfProject/edit")({
  component: ProjectEditRouteComponent,
});

export { Route };
