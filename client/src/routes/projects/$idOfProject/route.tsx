import { useQueryClient, useQueryErrorResetBoundary } from "@tanstack/react-query";
import {
  type ErrorComponentProps,
  Outlet,
  createFileRoute,
  notFound,
  useParams,
} from "@tanstack/react-router";

import { isNotFoundErrorOfProject } from "@/features/projects/api/project.api";
import { queriesOfProject } from "@/features/projects/api/project.queries";
import { NAMES_OF_PROJECT } from "@/shared/api/generated/projects/names";
import { SkeletonOfDetailPage } from "@/shared/components/details/detail-page";
import { NotFoundPage } from "@/shared/components/feedback/not-found-page";
import { PageForEntityIsNotLoaded } from "@/shared/components/feedback/page-for-entity-is-not-loaded";

const ProjectRouteErrorComponent = ({ reset }: ErrorComponentProps) => {
  const { reset: resetQueryErrorBoundary } = useQueryErrorResetBoundary();
  const queryClient = useQueryClient();
  const { idOfProject } = useParams({ from: "/projects/$idOfProject" });
  const queryOptions = queriesOfProject.detail(idOfProject);

  const handleRetry = (): void => {
    resetQueryErrorBoundary();
    queryClient.removeQueries({ exact: true, queryKey: queryOptions.queryKey });
    reset();
  };

  return (
    <PageForEntityIsNotLoaded nameOfEntity={NAMES_OF_PROJECT.singular} onRetry={handleRetry} />
  );
};

const Route = createFileRoute("/projects/$idOfProject")({
  component: Outlet,
  errorComponent: ProjectRouteErrorComponent,
  loader: async ({ context, params }) => {
    try {
      await context.queryClient.query({
        ...queriesOfProject.detail(params.idOfProject),
        staleTime: "static",
      });

      return null;
    } catch (error) {
      if (isNotFoundErrorOfProject(error)) {
        throw notFound({ routeId: "/projects/$idOfProject" });
      }

      throw error;
    }
  },
  notFoundComponent: NotFoundPage,
  pendingComponent: SkeletonOfDetailPage,
});

export { Route };
