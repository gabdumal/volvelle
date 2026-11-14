import { createBrowserRouter } from "react-router";

import { Dashboard } from "@/features/dashboard";
import { NotFoundPage } from "@/features/not-found";
import { CreateProject } from "@/features/projects/create";
import { EditProject } from "@/features/projects/edit";
import { ListProjects } from "@/features/projects/list";
import { presentationOfProject } from "@/features/projects/presentation/presentation";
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
              breadcrumb: `New ${presentationOfProject.entity.name.singular}`,
            },
            path: "new",
          },
          {
            Component: EditProject,
            handle: {
              breadcrumb: `Edit ${capitalizeFirst(presentationOfProject.entity.name.singular)}`,
            },
            path: ":idOfProject/edit",
          },
          {
            Component: ViewProject,
            handle: {
              breadcrumb: capitalizeFirst(
                presentationOfProject.entity.name.singular,
              ),
            },
            path: ":idOfProject",
          },
        ],
        handle: {
          breadcrumb: capitalizeFirst(presentationOfProject.entity.name.plural),
        },
        path: `/${presentationOfProject.routeName}`,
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
