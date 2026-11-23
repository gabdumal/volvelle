import { noop } from "@tanstack/react-query";
import { createBrowserRouter } from "react-router";

import { queryClient } from "@/app/query-client";
import { presentationOfProject } from "@/features/projects/presentation/presentation-of-project";
import { ApplicationLayout } from "@/layouts/application-layout";
import { capitalizeFirst } from "@/lib/capitalize";
import { emptyText } from "@/lib/definitions";

const router = createBrowserRouter([
  {
    Component: ApplicationLayout,
    children: [
      {
        index: true,
        lazy: async () => {
          const { OverviewPage } = await import("@/features/overview-page");
          return { Component: OverviewPage };
        },
      },
      {
        children: [
          {
            index: true,
            lazy: async () => {
              const { ListPageOfProject } =
                await import("@/features/projects/pages/list-page-of-project");
              return { Component: ListPageOfProject };
            },
            loader: async () => {
              const { queriesOfProject } =
                await import("@/features/projects/api/queries-of-project");
              // Warm the query cache without blocking route navigation.
              queryClient.query(queriesOfProject.list()).catch(noop);
              return null;
            },
          },
          {
            handle: {
              breadcrumb: `Create ${presentationOfProject.entity.name.singular}`,
            },
            lazy: async () => {
              const { CreatePageOfProject } =
                await import("@/features/projects/pages/create-page-of-project");
              return { Component: CreatePageOfProject };
            },
            path: "new",
          },
          {
            children: [
              {
                index: true,
                lazy: async () => {
                  const { DetailPageOfProject } =
                    await import("@/features/projects/pages/detail-page-of-project");
                  return { Component: DetailPageOfProject };
                },
              },
              {
                handle: {
                  breadcrumb: `Edit ${capitalizeFirst(presentationOfProject.entity.name.singular)}`,
                },
                lazy: async () => {
                  const { EditPageOfProject } =
                    await import("@/features/projects/pages/edit-page-of-project");
                  return { Component: EditPageOfProject };
                },
                path: "edit",
              },
            ],
            handle: {
              breadcrumb: capitalizeFirst(presentationOfProject.entity.name.singular),
            },
            lazy: async () => {
              const { RouteBoundaryOfProject } =
                await import("@/features/projects/components/route-boundary-of-project");
              return { Component: RouteBoundaryOfProject };
            },
            loader: async ({ params }) => {
              const { idOfProject } = params;

              if (typeof idOfProject === "string" && idOfProject.length > emptyText) {
                const { queriesOfProject } =
                  await import("@/features/projects/api/queries-of-project");
                // Warm the query cache without blocking route navigation.
                queryClient.query(queriesOfProject.detail(idOfProject)).catch(noop);
              }

              return null;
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
        handle: {
          breadcrumb: "Settings",
        },
        lazy: async () => {
          const { SettingsPage } = await import("@/features/settings-page");
          return { Component: SettingsPage };
        },
        path: "/settings",
      },
      {
        handle: {
          breadcrumb: "Not found",
        },
        lazy: async () => {
          const { NotFoundPage } = await import("@/features/not-found-page");
          return { Component: NotFoundPage };
        },
        path: "*",
      },
    ],
    path: "/",
  },
]);

export { router };
