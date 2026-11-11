import { createBrowserRouter } from "react-router";

import { Dashboard } from "@/features/dashboard";
import { NotFoundPage } from "@/features/not-found";
import { CreateProject } from "@/features/projects/create";
import { ListProjects } from "@/features/projects/list";
import { Settings } from "@/features/settings";
import { ApplicationLayout } from "@/layouts/application-layout";

const router = createBrowserRouter([
  {
    children: [
      {
        Component: Dashboard,
        handle: {
          breadcrumb: "Overview",
        },
        index: true,
      },
      {
        children: [
          {
            Component: ListProjects,
            index: true,
          },
          {
            Component: CreateProject,
            handle: {
              breadcrumb: "New project",
            },
            path: "new",
          },
        ],
        handle: {
          breadcrumb: "Projects",
        },
        path: "/projects",
      },
      {
        Component: Settings,
        handle: {
          breadcrumb: "Settings",
        },
        path: "/settings",
      },
      {
        Component: NotFoundPage,
        handle: {
          breadcrumb: "Not found",
        },
        path: "*",
      },
    ],
    Component: ApplicationLayout,
    path: "/",
  },
]);

export { router };
