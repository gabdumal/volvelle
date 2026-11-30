import { createFileRoute } from "@tanstack/react-router";

import { PageForPrototypeCreation } from "@/features/prototypes/page-for-prototype-creation";
import { Route as RouteOfProject } from "@/routes/projects/$idOfProject/route";
import { loaderForStateOfDevelopmentRoute } from "@/shared/router/state-of-development-route";

const ComponentForRouteToCreatePrototype = () => {
  const { idOfProject } = RouteOfProject.useParams();
  return <PageForPrototypeCreation idOfProject={idOfProject} />;
};

const Route = createFileRoute("/projects/$idOfProject/prototypes/create")({
  component: ComponentForRouteToCreatePrototype,
  loader: loaderForStateOfDevelopmentRoute("/projects/$idOfProject/prototypes/create"),
});

export { Route };
