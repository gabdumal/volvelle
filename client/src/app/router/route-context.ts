import type { QueryClient } from "@tanstack/react-query";

interface RouteContextOfApplication {
  queryClient: QueryClient;
}

declare module "@tanstack/react-router" {
  interface StaticDataRouteOption {
    breadcrumb?: string | ((loaderData: unknown) => string | null);
  }
}

export type { RouteContextOfApplication };
