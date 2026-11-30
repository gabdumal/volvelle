import type { RegisteredRouter, RouteIds } from "@tanstack/react-router";

type IdOfRouteOfApplication = RouteIds<RegisteredRouter["routeTree"]>;

type IdOfNavigableRoute = Exclude<IdOfRouteOfApplication, "__root__">;

type IdOfRouteWithoutTrailingSlash<TIdOfRoute extends string> = TIdOfRoute extends "/"
  ? "/"
  : TIdOfRoute extends `${infer IdOfRoute}/`
    ? IdOfRoute
    : TIdOfRoute;

type IdOfNavigableRouteWithoutTrailingSlash = IdOfRouteWithoutTrailingSlash<IdOfNavigableRoute>;

const normalizeIdOfNavigableRoute = (idOfRoute: IdOfNavigableRoute): string => {
  if (idOfRoute === "/") {
    return idOfRoute;
  }

  if (idOfRoute.endsWith("/")) {
    // oxlint-disable-next-line no-magic-numbers
    return idOfRoute.slice(0, -1);
  }

  return idOfRoute;
};

export { normalizeIdOfNavigableRoute };
export type { IdOfRouteOfApplication, IdOfNavigableRoute, IdOfNavigableRouteWithoutTrailingSlash };
