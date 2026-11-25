import type { RouteIdOfNavigableRouteWithoutTrailingSlash } from "@/shared/router/route-id";

type DevelopmentRouteState = "pending" | "not-found";
type RouteIdOfDevelopmentRoute = RouteIdOfNavigableRouteWithoutTrailingSlash;
type RouteStateOverrides = Record<RouteIdOfDevelopmentRoute, DevelopmentRouteState | null>;

export type { DevelopmentRouteState, RouteIdOfDevelopmentRoute, RouteStateOverrides };
