import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";

import { queriesOfProject } from "@/features/projects/api/queries-of-project";
import { BreadcrumbsOfPrototype } from "@/features/prototypes/navigation/breadcrumbs-of-prototype";
import { PageForPrototypeCreation } from "@/features/prototypes/pages/page-for-prototype-creation";
import { Route as RouteOfProject } from "@/routes/projects/$idOfProject/route";
import { loaderForStateOfDevelopmentRoute } from "@/shared/router/state-of-development-route";

const ComponentForRouteToCreatePrototype = () => {
  const { idOfProject } = RouteOfProject.useParams();
  const { data: project } = useSuspenseQuery(queriesOfProject.detail(idOfProject));
  return (
    <PageForPrototypeCreation
      breadcrumbs={<BreadcrumbsOfPrototype current="Create prototype" project={project} />}
      idOfProject={idOfProject}
    />
  );
};

const Route = createFileRoute("/projects/$idOfProject/prototypes/create")({
  component: ComponentForRouteToCreatePrototype,
  loader: loaderForStateOfDevelopmentRoute("/projects/$idOfProject/prototypes/create"),
});

export { Route };
