import { type PropsWithChildren, createContext, useContext } from "react";

import type { RouteRegistry } from "@/app/router/route-registry";

interface PropsOfProviderOfRouteRegistry extends PropsWithChildren {
  registry: RouteRegistry;
}

const routeRegistryContext = createContext<RouteRegistry | null>(null);

const ProviderOfRouteRegistry = ({ children, registry }: PropsOfProviderOfRouteRegistry) => (
  <routeRegistryContext.Provider value={registry}>{children}</routeRegistryContext.Provider>
);

const useRouteRegistry = (): RouteRegistry => {
  const registry = useContext(routeRegistryContext);

  if (registry === null) {
    throw new Error("The route registry is unavailable outside the application layout.");
  }

  return registry;
};

export { ProviderOfRouteRegistry, useRouteRegistry };
export type { PropsOfProviderOfRouteRegistry };
