import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";

import { queriesOfProject } from "@/features/projects/api/project.queries";
import { PageForProjectDetail } from "@/features/projects/page-for-project-detail";
import { Route as ProjectRoute } from "@/routes/projects/$idOfProject/route";

const ProjectDetailRouteComponent = () => {
  const { idOfProject } = ProjectRoute.useParams();
  const { data: project } = useSuspenseQuery(queriesOfProject.detail(idOfProject));

  return <PageForProjectDetail project={project} />;
};

const Route = createFileRoute("/projects/$idOfProject/")({
  component: ProjectDetailRouteComponent,
});

export { Route };
