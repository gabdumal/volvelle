import type { RegisteredRouter, RouteIds } from "@tanstack/react-router";

type RouteIdOfApplication = RouteIds<RegisteredRouter["routeTree"]>;

type RouteIdOfNavigableRoute = Exclude<RouteIdOfApplication, "__root__">;

type RouteIdWithoutTrailingSlash<TRouteId extends string> = TRouteId extends "/"
  ? "/"
  : TRouteId extends `${infer RouteId}/`
    ? RouteId
    : TRouteId;

type RouteIdOfNavigableRouteWithoutTrailingSlash =
  RouteIdWithoutTrailingSlash<RouteIdOfNavigableRoute>;

const normalizeRouteIdOfNavigableRoute = (routeId: RouteIdOfNavigableRoute): string => {
  if (routeId === "/") {
    return routeId;
  }

  if (routeId.endsWith("/")) {
    // oxlint-disable-next-line no-magic-numbers
    return routeId.slice(0, -1);
  }

  return routeId;
};

export { normalizeRouteIdOfNavigableRoute };
export type {
  RouteIdOfApplication,
  RouteIdOfNavigableRoute,
  RouteIdOfNavigableRouteWithoutTrailingSlash,
};
