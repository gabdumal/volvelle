import type { RouteIdOfNavigableRouteWithoutTrailingSlash } from "@/shared/router/route-id";

type DevelopmentRouteState = "pending" | "not-loaded" | "not-found" | "error";
type RouteIdOfDevelopmentRoute = RouteIdOfNavigableRouteWithoutTrailingSlash;
type RouteStateOverrides = Record<RouteIdOfDevelopmentRoute, DevelopmentRouteState | null>;

export type { DevelopmentRouteState, RouteIdOfDevelopmentRoute, RouteStateOverrides };
