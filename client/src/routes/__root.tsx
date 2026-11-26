import { createRootRouteWithContext } from "@tanstack/react-router";

import type { RouteContextOfApplication } from "@/app/router/route-context";

import { AppLayout } from "@/shared/components/navigation/app-layout";

const Route = createRootRouteWithContext<RouteContextOfApplication>()({
  component: AppLayout,
  staticData: {
    sidebarNavigation: [
      {
        activeMatch: "exact",
        icon: "dashboard",
        id: "overview",
        label: "Overview",
        section: "workspace",
        to: "/",
      },
      {
        activeMatch: "subtree",
        icon: "folder",
        id: "projects",
        label: "Projects",
        section: "workspace",
        to: "/projects",
      },
      {
        activeMatch: "exact",
        icon: "settings",
        id: "settings",
        label: "Settings",
        section: "footer",
        to: "/settings",
      },
    ],
  },
});

export { Route };
