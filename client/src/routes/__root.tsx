import { createRootRouteWithContext } from "@tanstack/react-router";

import type { RouteContextOfApplication } from "@/app/router/route-context";

import { AppLayout } from "@/shared/components/navigation/app-layout";

const Route = createRootRouteWithContext<RouteContextOfApplication>()({
  component: AppLayout,
});

export { Route };
