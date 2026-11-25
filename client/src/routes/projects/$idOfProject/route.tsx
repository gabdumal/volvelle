import {
  type ErrorComponentProps,
  Outlet,
  createFileRoute,
  useParams,
} from "@tanstack/react-router";

import { queriesOfProject } from "@/features/projects/api/project.queries";
import { PageForProjectIsNotFound } from "@/features/projects/page-for-project-is-not-found";
import { DEFINITION_OF_PROJECT } from "@/features/projects/project.definition";
import { SkeletonOfPageToDetailEntity } from "@/shared/components/details/page-to-detail-entity";
import { PageForErrorOnRouteOfEntity } from "@/shared/components/feedback/page-for-error-on-route-of-entity";
import { beforeLoadForDevelopmentRouteState } from "@/shared/router/development-route-state";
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
  beforeLoad: beforeLoadForDevelopmentRouteState("/projects/$idOfProject"),
  component: Outlet,
  errorComponent: ComponentForErrorOnRouteOfProject,
  loader: async ({ context, params }) =>
    await loadEntityOfRoute({
      definitionOfEntity: DEFINITION_OF_PROJECT,
      queryClient: context.queryClient,
      queryOptions: queriesOfProject.detail(params.idOfProject),
      routeId: "/projects/$idOfProject",
    }),
  notFoundComponent: PageForProjectIsNotFound,
  pendingComponent: SkeletonOfPageToDetailEntity,
});

export { Route };
