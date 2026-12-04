import type {
  OverridesOfRouteState,
  StateOfDevelopmentRoute,
} from "@/shared/development/types-of-route-state-overrides";

import {
  type IdOfNavigableRoute,
  normalizeIdOfNavigableRoute,
} from "@/shared/router/ids-of-routes";

const loadLocalOverridesOfRouteState = (): OverridesOfRouteState | null => {
  if (!import.meta.env.DEV) {
    return null;
  }

  const localConfigurationModules = import.meta.glob<OverridesOfRouteState>(
    "./overrides-of-route-state.local.ts",
    { eager: true, import: "default" },
  );

  return localConfigurationModules["./overrides-of-route-state.local.ts"] ?? null;
};

const isIdOfRouteConfigured = (
  overridesOfRouteState: OverridesOfRouteState,
  idOfRoute: string,
): idOfRoute is keyof OverridesOfRouteState => Object.hasOwn(overridesOfRouteState, idOfRoute);

const OVERRIDES_OF_ROUTE_STATE = loadLocalOverridesOfRouteState();

const getOverrideOfRouteState = (idOfRoute: IdOfNavigableRoute): StateOfDevelopmentRoute | null => {
  const overridesOfRouteState = OVERRIDES_OF_ROUTE_STATE;

  if (overridesOfRouteState === null) {
    return null;
  }

  const normalizedIdOfRoute = normalizeIdOfNavigableRoute(idOfRoute);

  if (!isIdOfRouteConfigured(overridesOfRouteState, normalizedIdOfRoute)) {
    throw new Error(`Missing route-state configuration for "${normalizedIdOfRoute}".`);
  }

  return overridesOfRouteState[normalizedIdOfRoute];
};

export { getOverrideOfRouteState };
