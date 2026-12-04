import {
  type ErrorComponentProps,
  Link,
  Outlet,
  createFileRoute,
  useParams,
} from "@tanstack/react-router";

import { queriesOfProject } from "@/features/projects/api/queries-of-project";
import { DEFINITION_OF_PROJECT } from "@/features/projects/definition-of-project";
import { PageForErrorOnRouteOfEntity } from "@/shared/components/feedback/error/page-for-error-on-route-of-entity";
import { PageForNotFoundEntity } from "@/shared/components/feedback/not-found/page-for-not-found-entity";
import { loadEntityOfRoute } from "@/shared/router/loading-of-resource";
import { applyStateOfDevelopmentRouteForNavigation } from "@/shared/router/state-of-development-route";

const PageForNotFoundProject = () => (
  <PageForNotFoundEntity
    linkToList={<Link to="/projects" />}
    namesOfEntity={DEFINITION_OF_PROJECT.names}
  />
);

const ComponentForErrorOnRouteOfProject = ({ error }: ErrorComponentProps) => {
  const { idOfProject } = useParams({ from: "/projects/$idOfProject" });

  return (
    <PageForErrorOnRouteOfEntity
      definitionOfEntity={DEFINITION_OF_PROJECT}
      error={error}
      idOfRoute="/projects/$idOfProject"
      nameOfEntity={DEFINITION_OF_PROJECT.names.singular}
      optionsOfQuery={queriesOfProject.detail(idOfProject)}
    />
  );
};

const Route = createFileRoute("/projects/$idOfProject")({
  component: Outlet,
  errorComponent: ComponentForErrorOnRouteOfProject,
  loader: async ({ abortController, context, params, preload }) => {
    const wasDevelopmentPendingCancelled = await applyStateOfDevelopmentRouteForNavigation({
      abortController,
      idOfRoute: "/projects/$idOfProject",
      preload,
    });

    if (wasDevelopmentPendingCancelled) {
      return null;
    }

    await loadEntityOfRoute({
      definitionOfEntity: DEFINITION_OF_PROJECT,
      idOfRoute: "/projects/$idOfProject",
      optionsOfQuery: queriesOfProject.detail(params.idOfProject),
      queryClient: context.queryClient,
    });

    return null;
  },
  // The child project page filters prototypes client-side; its search term does not affect this query.
  loaderDeps: () => ({}),
  notFoundComponent: PageForNotFoundProject,
});

export { Route };
