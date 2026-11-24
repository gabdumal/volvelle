import { Outlet, createRootRouteWithContext } from "@tanstack/react-router";

import type { RouteContextOfApplication } from "@/app/router/route-context";

const Route = createRootRouteWithContext<RouteContextOfApplication>()({
  component: () => <Outlet />,
});

export { Route };
