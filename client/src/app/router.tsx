import { noop } from "@tanstack/react-query";
import { createBrowserRouter } from "react-router";

import { queryClient } from "@/app/query-client";
import { presentationOfProject } from "@/features/projects/presentation/presentation-of-project";
import { ApplicationLayout } from "@/layouts/application-layout";
import { capitalizeFirst } from "@/lib/capitalize";
import { emptyText } from "@/lib/definitions";

const router = createBrowserRouter([
  {
    children: [
      {
        index: true,
        lazy: async () => {
          const { Dashboard } = await import("@/features/dashboard");
          return { Component: Dashboard };
        },
      },
      {
        children: [
          {
            index: true,
            loader: async () => {
              const { queriesOfProject } =
                await import("@/features/projects/api/queries-of-project");
              // Warm the query cache without blocking route navigation.
              // eslint-disable-next-line no-void
              void queryClient.query(queriesOfProject.list()).catch(noop);
              return null;
            },
            lazy: async () => {
              const { ListPageOfProject } =
                await import("@/features/projects/pages/list-page-of-project");
              return { Component: ListPageOfProject };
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
              breadcrumb: capitalizeFirst(
                presentationOfProject.entity.name.singular,
              ),
            },
            loader: async ({ params }) => {
              const idOfProject = params.idOfProject;

              if (
                typeof idOfProject === "string" &&
                idOfProject.length > emptyText
              ) {
                const { queriesOfProject } =
                  await import("@/features/projects/api/queries-of-project");
                // Warm the query cache without blocking route navigation.
                // eslint-disable-next-line no-void
                void queryClient
                  .query(queriesOfProject.detail(idOfProject))
                  .catch(noop);
              }

              return null;
            },
            lazy: async () => {
              const { RouteBoundaryOfProject } =
                await import("@/features/projects/components/route-boundary-of-project");
              return { Component: RouteBoundaryOfProject };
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
          const { Settings } = await import("@/features/settings");
          return { Component: Settings };
        },
        path: "/settings",
      },
      {
        handle: {
          breadcrumb: "Not found",
        },
        lazy: async () => {
          const { NotFoundPage } = await import("@/features/not-found");
          return { Component: NotFoundPage };
        },
        path: "*",
      },
    ],
    Component: ApplicationLayout,
    path: "/",
  },
]);

export { router };
