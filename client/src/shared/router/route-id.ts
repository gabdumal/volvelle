import type { RegisteredRouter, RouteIds } from "@tanstack/react-router";

type RouteIdOfApplication = RouteIds<RegisteredRouter["routeTree"]>;
type RouteIdOfNavigableRoute = Exclude<RouteIdOfApplication, "__root__">;

export type { RouteIdOfApplication, RouteIdOfNavigableRoute };
