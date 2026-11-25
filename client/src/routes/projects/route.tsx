import { Outlet, createFileRoute } from "@tanstack/react-router";

import { beforeLoadForDevelopmentRouteState } from "@/shared/router/development-route-state";

const Route = createFileRoute("/projects")({
  beforeLoad: beforeLoadForDevelopmentRouteState("/projects"),
  component: Outlet,
});

export { Route };
