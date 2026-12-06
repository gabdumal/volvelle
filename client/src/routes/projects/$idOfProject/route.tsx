import {
  type ErrorComponentProps,
  Link,
  Outlet,
  createFileRoute,
  useParams,
} from "@tanstack/react-router";

import { DEFINITION_OF_PROJECT } from "@/features/projects/data-access/definition-of-project";
import { queriesOfProject } from "@/features/projects/data-access/queries-of-project";
import { StateOfMissingEntity } from "@/shared/components/feedback/states/state-of-missing-entity";
import { PageWithCenteredContent } from "@/shared/components/layout/page-with-centered-content";
import { ErrorComponentOfEntity } from "@/shared/router/error-component-of-entity";
import { loadEntityWithDevelopmentState } from "@/shared/router/loading-of-entity-with-development-state";

const StateOfMissingProjectRoute = () => (
  <PageWithCenteredContent>
    <StateOfMissingEntity
      namesOfEntity={DEFINITION_OF_PROJECT.names}
      returnToParent={{ nameOfParent: "projects", renderLinkToParent: <Link to="/projects" /> }}
    />
  </PageWithCenteredContent>
);

const ErrorStateForProjectRoute = ({ error }: ErrorComponentProps) => {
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
  errorComponent: ErrorStateForProjectRoute,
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
  notFoundComponent: StateOfMissingProjectRoute,
});

export { Route };
