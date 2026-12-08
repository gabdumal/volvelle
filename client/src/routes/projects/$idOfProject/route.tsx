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
import { Page } from "@/shared/components/layout/page";
import { loadEntityWithDevelopmentState } from "@/shared/router/loading-of-entity-with-development-state";
import { PageForEntityLoadError } from "@/shared/router/page-for-entity-load-error";

const StateOfMissingProjectRoute = () => (
  <Page contentLayout="centered">
    <StateOfMissingEntity
      namesOfEntity={DEFINITION_OF_PROJECT.names}
      returnToParent={{ nameOfParent: "projects", renderLinkToParent: <Link to="/projects" /> }}
    />
  </Page>
);

const ErrorStateForRouteToViewProjectDetails = ({ error }: ErrorComponentProps) => {
  const { idOfProject } = useParams({ from: "/projects/$idOfProject" });

  return (
    <PageForEntityLoadError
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
  errorComponent: ErrorStateForRouteToViewProjectDetails,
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
