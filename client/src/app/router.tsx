import { createBrowserRouter } from "react-router";

import { Dashboard } from "@/features/dashboard";
import { NotFoundPage } from "@/features/not-found";
import { CreateProject } from "@/features/projects/create";
import { definitionsOfProject } from "@/features/projects/lib/definitions";
import { ListProjects } from "@/features/projects/list";
import { ViewProject } from "@/features/projects/view";
import { Settings } from "@/features/settings";
import { ApplicationLayout } from "@/layouts/application-layout";
import { capitalizeFirst } from "@/lib/capitalize";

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
              breadcrumb: `New ${definitionsOfProject.entityNameInSingular}`,
            },
            path: "new",
          },
          {
            Component: ViewProject,
            handle: {
              breadcrumb: capitalizeFirst(
                definitionsOfProject.entityNameInSingular,
              ),
            },
            path: ":projectId",
          },
        ],
        handle: {
          breadcrumb: capitalizeFirst(definitionsOfProject.entityNameInPlural),
        },
        path: `/${definitionsOfProject.routeName}`,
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
