import { createRootRouteWithContext } from "@tanstack/react-router";

import type { RouteContextOfApplication } from "@/app/router/context-of-route";

import { LayoutOfApp } from "@/shared/components/navigation/layout-of-app";

const Route = createRootRouteWithContext<RouteContextOfApplication>()({
  component: LayoutOfApp,
});

export { Route };
