import type {
  IdOfDevelopmentRoute,
  StateOfDevelopmentRoute,
} from "@/shared/development/registry-of-development-routes";

type OverridesOfRouteState = Record<IdOfDevelopmentRoute, StateOfDevelopmentRoute | null>;

export type { StateOfDevelopmentRoute, IdOfDevelopmentRoute, OverridesOfRouteState };
