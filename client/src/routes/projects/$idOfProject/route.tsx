import {
  type ErrorComponentProps,
  Link,
  Outlet,
  createFileRoute,
  useParams,
} from "@tanstack/react-router";

import { DEFINITION_OF_PROJECT } from "@/features/projects/data-access/definition-of-project";
import { queriesOfProject } from "@/features/projects/data-access/queries-of-project";
import { NotFoundEntityState } from "@/shared/components/feedback/states/not-found-entity-state";
import { PageWithCenteredContent } from "@/shared/components/layout/page-with-centered-content";
import { ErrorComponentOfEntity } from "@/shared/router/error-component-of-entity";
import { loadEntityWithDevelopmentState } from "@/shared/router/loading-of-entity-with-development-state";

const ComponentForNotFoundProject = () => (
  <PageWithCenteredContent>
    <NotFoundEntityState
      namesOfEntity={DEFINITION_OF_PROJECT.names}
      returnToParent={{ nameOfParent: "projects", renderLinkToParent: <Link to="/projects" /> }}
    />
  </PageWithCenteredContent>
);

const ComponentForErrorOnRouteOfProject = ({ error }: ErrorComponentProps) => {
  const { idOfProject } = useParams({ from: "/projects/$idOfProject" });

  return (
    <ErrorComponentOfEntity
      definitionOfEntity={DEFINITION_OF_PROJECT}
      error={error}
      idOfRoute="/projects/$idOfProject"
      nameOfEntity={DEFINITION_OF_PROJECT.names.singular}
      optionsOfQuery={queriesOfProject.detail(idOfProject)}
      returnToParent={{ nameOfParent: "projects", renderLinkToParent: <Link to="/projects" /> }}
    />
  );
};

const Route = createFileRoute("/projects/$idOfProject")({
  component: Outlet,
  errorComponent: ComponentForErrorOnRouteOfProject,
  loader: async ({ abortController, context, params, preload }) => {
    await loadEntityWithDevelopmentState({
      abortController,
      definitionOfEntity: DEFINITION_OF_PROJECT,
      idOfRoute: "/projects/$idOfProject",
      optionsOfQuery: queriesOfProject.detail(params.idOfProject),
      preload,
      queryClient: context.queryClient,
    });

    return null;
  },
  // The child project page filters prototypes client-side; its search term does not affect this query.
  loaderDeps: () => ({}),
  notFoundComponent: ComponentForNotFoundProject,
});

export { Route };
