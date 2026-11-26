import { createFileRoute } from "@tanstack/react-router";

import { PageToCreatePrototype } from "@/features/prototypes/page-to-create-prototype";
import { loaderForDevelopmentRouteState } from "@/shared/router/development-route-state";

const Route = createFileRoute("/projects/$idOfProject/prototypes/create")({
  component: PageToCreatePrototype,
  loader: loaderForDevelopmentRouteState("/projects/$idOfProject/prototypes/create"),
});

export { Route };
