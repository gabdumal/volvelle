import { EmptyForEntityIsNotLoaded } from "@entities/components/empty-for-entity-is-not-loaded";
import { ENTITY_KEY } from "@entities/entity-key";
import { ENTITY_REGISTRY } from "@entities/entity-registry";
import { isNotFoundErrorOfProject } from "@features/projects/api/project.api";
import { queriesOfProject } from "@features/projects/api/project.queries";
import { SkeletonOfDetailOfProject } from "@features/projects/components/skeleton-of-detail-of-project";
import { NotFoundPageOfProject } from "@features/projects/pages/not-found-page-of-project";
import { isProject } from "@features/projects/project.adapter";
import { toast } from "@shared/components/ui/toast";
import { getMessageOfError } from "@shared/lib/errors";
import { Outlet, createFileRoute, notFound, useRouter } from "@tanstack/react-router";

const PROJECT_DEFINITION = ENTITY_REGISTRY[ENTITY_KEY.PROJECT];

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
  const router = useRouter();

  const handleRetry = (): void => {
    router.invalidate().catch((error: unknown) => {
      toast.add({
        description: getMessageOfError(
          error,
          `Please try loading the ${PROJECT_DEFINITION.names.singular} again.`,
        ),
        title: `Could not reload the ${PROJECT_DEFINITION.names.singular}`,
        type: "error",
      });
    });
  };

  return <EmptyForEntityIsNotLoaded definition={PROJECT_DEFINITION} onRetry={handleRetry} />;
};

const Route = createFileRoute("/projects/$idOfProject")({
  beforeLoad: async ({ context, params }) => {
    try {
      const projectData: unknown = await context.queryClient.query(
        queriesOfProject.detail(params.idOfProject),
      );

      if (!isProject(projectData)) {
        throw new Error(
          `The ${PROJECT_DEFINITION.names.singular} response is incomplete or invalid.`,
        );
      }

      return { project: projectData };
    } catch (error) {
      if (isNotFoundErrorOfProject(error)) {
        // TanStack Router uses notFound() as a control-flow sentinel.
        // oxlint-disable-next-line typescript/only-throw-error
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
