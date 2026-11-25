import type { RouteIdOfNavigableRoute } from "@/shared/router/route-id";

type DevelopmentRouteState = "pending";
type RouteIdOfDevelopmentRoute = RouteIdOfNavigableRoute;
type RouteStateOverrides = Partial<Record<RouteIdOfDevelopmentRoute, DevelopmentRouteState>>;

export type { DevelopmentRouteState, RouteIdOfDevelopmentRoute, RouteStateOverrides };
