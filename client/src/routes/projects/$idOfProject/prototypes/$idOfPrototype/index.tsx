import { createFileRoute } from "@tanstack/react-router";

import { PageForPrototypeDetails } from "@/features/prototypes/page-for-prototype-details";
import { Route as RouteOfPrototype } from "@/routes/projects/$idOfProject/prototypes/$idOfPrototype/route";

const ComponentForRouteToDetailPrototype = () => {
  const { idOfProject, idOfPrototype } = RouteOfPrototype.useParams();
  const { tab } = RouteOfPrototype.useSearch();

  return (
    <PageForPrototypeDetails idOfProject={idOfProject} idOfPrototype={idOfPrototype} tab={tab} />
  );
};

const Route = createFileRoute("/projects/$idOfProject/prototypes/$idOfPrototype/")({
  component: ComponentForRouteToDetailPrototype,
});

export { Route };
