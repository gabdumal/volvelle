import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";

import { queriesOfProject } from "@/features/projects/api/project.queries";
import { PageToDetailProject } from "@/features/projects/page-to-detail-project";
import { Route as ProjectRoute } from "@/routes/projects/$idOfProject/route";

const ComponentForRouteToDetailProject = () => {
  const { idOfProject } = ProjectRoute.useParams();
  const { data: project } = useSuspenseQuery(queriesOfProject.detail(idOfProject));

  return <PageToDetailProject project={project} />;
};

const Route = createFileRoute("/projects/$idOfProject/")({
  component: ComponentForRouteToDetailProject,
});

export { Route };
