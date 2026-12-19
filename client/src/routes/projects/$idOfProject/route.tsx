import { type ErrorComponentProps, Link, Outlet, createFileRoute } from "@tanstack/react-router";

import { DEFINITION_OF_PROJECT } from "@/features/projects/data-access/definition-of-project";
import { queriesOfProject } from "@/features/projects/data-access/queries-of-project";
import { StateOfMissingEntity } from "@/shared/components/feedback/states/state-of-missing-entity";
import { Page } from "@/shared/components/layout/page";
import { loadEntityForRoute } from "@/shared/router/load-entity-for-route";
import { PageForEntityLoadError } from "@/shared/router/page-for-entity-load-error";

const StateOfMissingProjectRoute = () => (
  <Page contentLayout="centered">
    <StateOfMissingEntity
      namesOfEntity={DEFINITION_OF_PROJECT.names}
      returnToParent={{ nameOfParent: "projects", renderLinkToParent: <Link to="/projects" /> }}
    />
  </Page>
);

const ErrorStateForRouteToViewProjectDetails = ({ error }: ErrorComponentProps) => (
  <PageForEntityLoadError
    definitionOfEntity={DEFINITION_OF_PROJECT}
    error={error}
    nameOfEntity={DEFINITION_OF_PROJECT.names.singular}
    returnToParent={{ nameOfParent: "projects", renderLinkToParent: <Link to="/projects" /> }}
  />
);

const Route = createFileRoute("/projects/$idOfProject")({
  component: Outlet,
  errorComponent: ErrorStateForRouteToViewProjectDetails,
  loader: async ({ context, params }) => {
    await loadEntityForRoute({
      definitionOfEntity: DEFINITION_OF_PROJECT,
      idOfRoute: "/projects/$idOfProject",
      optionsOfQuery: queriesOfProject.detail(params.idOfProject),
      queryClient: context.queryClient,
    });

    return null;
  },
  notFoundComponent: StateOfMissingProjectRoute,
});

export { Route };
