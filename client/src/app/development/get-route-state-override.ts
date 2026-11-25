import type {
  DevelopmentRouteState,
  RouteStateOverrides,
} from "@/app/development/route-state-overrides.types";

import {
  type RouteIdOfNavigableRoute,
  normalizeRouteIdOfNavigableRoute,
} from "@/shared/router/route-id";

const loadLocalRouteStateOverrides = (): RouteStateOverrides | null => {
  if (!import.meta.env.DEV) {
    return null;
  }

  const localConfigurationModules = import.meta.glob<RouteStateOverrides>(
    "./route-state-overrides.local.ts",
    { eager: true, import: "default" },
  );

  return localConfigurationModules["./route-state-overrides.local.ts"] ?? null;
};

const isRouteIdConfigured = (
  routeStateOverrides: RouteStateOverrides,
  routeId: string,
): routeId is keyof RouteStateOverrides => Object.hasOwn(routeStateOverrides, routeId);

const ROUTE_STATE_OVERRIDES = loadLocalRouteStateOverrides();

const getRouteStateOverride = (routeId: RouteIdOfNavigableRoute): DevelopmentRouteState | null => {
  const routeStateOverrides = ROUTE_STATE_OVERRIDES;

  if (routeStateOverrides === null) {
    return null;
  }

  const normalizedRouteId = normalizeRouteIdOfNavigableRoute(routeId);

  if (!isRouteIdConfigured(routeStateOverrides, normalizedRouteId)) {
    throw new Error(`Missing route-state configuration for "${normalizedRouteId}".`);
  }

  return routeStateOverrides[normalizedRouteId];
};

export { getRouteStateOverride };
