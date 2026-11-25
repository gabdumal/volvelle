import {
  type ErrorComponentProps,
  Outlet,
  createFileRoute,
  useParams,
} from "@tanstack/react-router";

import { queriesOfProject } from "@/features/projects/api/project.queries";
import { PageForProjectIsNotFound } from "@/features/projects/page-for-project-is-not-found";
import { DEFINITION_OF_PROJECT } from "@/features/projects/project.definition";
import { PageForErrorOnRouteOfEntity } from "@/shared/components/feedback/page-for-error-on-route-of-entity";
import { applyDevelopmentRouteStateForNavigation } from "@/shared/router/development-route-state";
import { loadEntityOfRoute } from "@/shared/router/resource-loading";

const ComponentForErrorOnRouteOfProject = ({ error }: ErrorComponentProps) => {
  const { idOfProject } = useParams({ from: "/projects/$idOfProject" });

  return (
    <PageForErrorOnRouteOfEntity
      definitionOfEntity={DEFINITION_OF_PROJECT}
      error={error}
      nameOfEntity={DEFINITION_OF_PROJECT.names.singular}
      queryOptions={queriesOfProject.detail(idOfProject)}
      routeId="/projects/$idOfProject"
    />
  );
};

const Route = createFileRoute("/projects/$idOfProject")({
  component: Outlet,
  errorComponent: ComponentForErrorOnRouteOfProject,
  loader: async ({ abortController, context, params, preload }) => {
    const wasDevelopmentPendingCancelled = await applyDevelopmentRouteStateForNavigation({
      abortController,
      preload,
      routeId: "/projects/$idOfProject",
    });

    if (wasDevelopmentPendingCancelled) {
      return null;
    }

    return await loadEntityOfRoute({
      definitionOfEntity: DEFINITION_OF_PROJECT,
      queryClient: context.queryClient,
      queryOptions: queriesOfProject.detail(params.idOfProject),
      routeId: "/projects/$idOfProject",
    });
  },
  notFoundComponent: PageForProjectIsNotFound,
});

export { Route };
