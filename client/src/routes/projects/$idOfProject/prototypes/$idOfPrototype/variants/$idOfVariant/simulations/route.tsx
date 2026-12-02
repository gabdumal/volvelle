import { Outlet, createFileRoute } from "@tanstack/react-router";

import { loaderForStateOfDevelopmentRoute } from "@/shared/router/state-of-development-route";

const ID_OF_ROUTE_FOR_SIMULATIONS_OF_VARIANT =
  "/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant/simulations" as const;

const Route = createFileRoute(ID_OF_ROUTE_FOR_SIMULATIONS_OF_VARIANT)({
  component: Outlet,
  loader: loaderForStateOfDevelopmentRoute(ID_OF_ROUTE_FOR_SIMULATIONS_OF_VARIANT),
});

export { Route };
