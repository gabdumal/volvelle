import { useQueryClient } from "@tanstack/react-query";
import { Outlet, createFileRoute, useParams } from "@tanstack/react-router";

import { SkeletonOfDetailOfEntity } from "@/entities/components/skeleton-of-detail-of-entity";
import { DEFINITION_OF_PROJECT } from "@/entities/entity-registry";
import { loadEntityOfRoute } from "@/entities/load-entity-of-route";
import { isNotFoundErrorOfProject } from "@/features/projects/api/project.api";
import { queriesOfProject } from "@/features/projects/api/project.queries";
import { EmptyForProjectIsNotLoaded } from "@/features/projects/components/empty-for-project-is-not-loaded";
import { NotFoundPageOfProject } from "@/features/projects/pages/not-found-page-of-project";
import { isProject } from "@/features/projects/project.adapter";
import { CenteredPage } from "@/shared/components/layout/centered-page";
import { useRetryOfEntityRoute } from "@/shared/hooks/use-retry-of-entity-route";

const getBreadcrumbOfProject = (loaderData: unknown): string | null =>
  isProject(loaderData) ? loaderData.name : null;

const RouteErrorComponentOfProject = () => {
  const { idOfProject } = useParams({ from: "/projects/$idOfProject" });
  const queryClient = useQueryClient();
  const queryOptions = queriesOfProject.detail(idOfProject);
  const retryQuery = async (): Promise<void> => {
    queryClient.removeQueries({ exact: true, queryKey: queryOptions.queryKey });
    await queryClient.query(queryOptions);
  };
  const handleRetry = useRetryOfEntityRoute(DEFINITION_OF_PROJECT, retryQuery);

  return (
    <CenteredPage>
      <EmptyForProjectIsNotLoaded onRetry={handleRetry} />
    </CenteredPage>
  );
};

const Route = createFileRoute("/projects/$idOfProject")({
  component: Outlet,
  errorComponent: RouteErrorComponentOfProject,
  loader: async ({ context, params }) =>
    await loadEntityOfRoute({
      definition: DEFINITION_OF_PROJECT,
      isEntity: isProject,
      isNotFoundError: isNotFoundErrorOfProject,
      load: async () =>
        await context.queryClient.query(queriesOfProject.detail(params.idOfProject)),
      routeId: "/projects/$idOfProject",
    }),
  notFoundComponent: NotFoundPageOfProject,
  pendingComponent: SkeletonOfDetailOfEntity,
  staticData: { breadcrumb: getBreadcrumbOfProject },
});

export { Route };
