import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";

import { createAncestorsOfPrototype } from "@/app/composition/ancestors-of-resource-hierarchy";
import { queriesOfProject } from "@/features/projects/data-access/queries-of-project";
import { PageForPrototypeCreation } from "@/features/prototypes/pages/page-for-prototype-creation";
import { Route as RouteOfProject } from "@/routes/projects/$idOfProject/route";
import { loaderForStateOfDevelopmentRoute } from "@/shared/router/state-of-development-route";

const ComponentForRouteToCreatePrototype = () => {
  const { idOfProject } = RouteOfProject.useParams();
  const { data: project } = useSuspenseQuery(queriesOfProject.detail(idOfProject));
  return (
    <PageForPrototypeCreation
      ancestors={createAncestorsOfPrototype(project)}
      idOfProject={idOfProject}
    />
  );
};

const Route = createFileRoute("/projects/$idOfProject/prototypes/create")({
  component: ComponentForRouteToCreatePrototype,
  loader: loaderForStateOfDevelopmentRoute("/projects/$idOfProject/prototypes/create"),
});

export { Route };
