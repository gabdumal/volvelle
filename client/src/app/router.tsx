import { createBrowserRouter } from "react-router";

import { Dashboard } from "@/features/dashboard";
import { NotFoundPage } from "@/features/not-found";
import { CollectionPageOfProject } from "@/features/projects/collection-page-of-project";
import { CreatePageOfProject } from "@/features/projects/create-page-of-project";
import { DetailPageOfProject } from "@/features/projects/detail-page-of-project";
import { EditPageOfProject } from "@/features/projects/edit-page-of-project";
import { presentationOfProject } from "@/features/projects/presentation/presentation-of-project";
import { ProjectRouteBoundary } from "@/features/projects/project-route-boundary";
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
            Component: CollectionPageOfProject,
            index: true,
          },
          {
            Component: CreatePageOfProject,
            handle: {
              breadcrumb: `Create ${presentationOfProject.entity.name.singular}`,
            },
            path: "new",
          },
          {
            children: [
              {
                Component: DetailPageOfProject,
                index: true,
              },
              {
                Component: EditPageOfProject,
                handle: {
                  breadcrumb: `Edit ${capitalizeFirst(presentationOfProject.entity.name.singular)}`,
                },
                path: "edit",
              },
            ],
            Component: ProjectRouteBoundary,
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
