import type { IdOfNavigableRouteWithoutTrailingSlash } from "@/shared/router/ids-of-routes";

type StateOfDevelopmentRoute = "pending" | "not-loaded" | "not-found" | "error";
type IdOfDevelopmentRoute = IdOfNavigableRouteWithoutTrailingSlash;
type OverridesOfRouteState = Record<IdOfDevelopmentRoute, StateOfDevelopmentRoute | null>;

export type { StateOfDevelopmentRoute, IdOfDevelopmentRoute, OverridesOfRouteState };
