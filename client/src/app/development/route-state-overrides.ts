import type {
  DevelopmentRouteState,
  RouteIdOfDevelopmentRoute,
  RouteStateOverrides,
} from "@/app/development/route-state-overrides.types";

const loadLocalRouteStateOverrides = (): RouteStateOverrides => {
  if (!import.meta.env.DEV) {
    return {};
  }

  const localConfigurationModules = import.meta.glob<RouteStateOverrides>(
    "./route-state-overrides.local.ts",
    { eager: true, import: "default" },
  );

  return localConfigurationModules["./route-state-overrides.local.ts"] ?? {};
};

const ROUTE_STATE_OVERRIDES = loadLocalRouteStateOverrides();

const getRouteStateOverride = (routeId: RouteIdOfDevelopmentRoute): DevelopmentRouteState | null =>
  ROUTE_STATE_OVERRIDES[routeId] ?? null;

export { getRouteStateOverride };
