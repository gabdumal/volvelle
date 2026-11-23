import { Outlet, createFileRoute, notFound } from "@tanstack/react-router";

import { getNameOfEntity } from "@/entities/definition-of-entity";
import { DEFINITION_OF_PROJECT } from "@/entities/entity-registry";
import { isNotFoundErrorOfProject } from "@/features/projects/api/project.api";
import { queriesOfProject } from "@/features/projects/api/project.queries";
import { EmptyForProjectIsNotLoaded } from "@/features/projects/components/empty-for-project-is-not-loaded";
import { SkeletonOfDetailOfProject } from "@/features/projects/components/skeleton-of-detail-of-project";
import { NotFoundPageOfProject } from "@/features/projects/pages/not-found-page-of-project";
import { isProject } from "@/features/projects/project.adapter";
import { useRetryOfEntityRoute } from "@/shared/hooks/use-retry-of-entity-route";

const getBreadcrumbOfProject = (context: unknown): string | null => {
  if (typeof context !== "object" || context === null || !("project" in context)) {
    return null;
  }

  const project: unknown = context.project;

  if (!isProject(project)) {
    return null;
  }

  return project.name;
};

const RouteErrorComponentOfProject = () => {
  const handleRetry = useRetryOfEntityRoute(DEFINITION_OF_PROJECT);

  return <EmptyForProjectIsNotLoaded onRetry={handleRetry} />;
};

const Route = createFileRoute("/projects/$idOfProject")({
  beforeLoad: async ({ context, params }) => {
    try {
      const projectData: unknown = await context.queryClient.query(
        queriesOfProject.detail(params.idOfProject),
      );

      if (!isProject(projectData)) {
        throw new Error(
          `The ${getNameOfEntity(DEFINITION_OF_PROJECT)} response is incomplete or invalid.`,
        );
      }

      return { project: projectData };
    } catch (error) {
      if (isNotFoundErrorOfProject(error)) {
        throw notFound({ routeId: "/projects/$idOfProject" });
      }
      throw error;
    }
  },
  component: Outlet,
  errorComponent: RouteErrorComponentOfProject,
  notFoundComponent: NotFoundPageOfProject,
  pendingComponent: SkeletonOfDetailOfProject,
  staticData: { breadcrumb: getBreadcrumbOfProject },
});

export { Route };
