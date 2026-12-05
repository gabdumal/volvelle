import {
  type ErrorComponentProps,
  Link,
  Outlet,
  createFileRoute,
  useParams,
} from "@tanstack/react-router";
import { z } from "zod";

import { DEFINITION_OF_PROTOTYPE } from "@/features/prototypes/data-access/definition-of-prototype";
import { queriesOfPrototype } from "@/features/prototypes/data-access/queries-of-prototype";
import { ProviderOfVariantWorkspaceState } from "@/routes/projects/$idOfProject/prototypes/$idOfPrototype/-variants/state-of-variant-workspace";
import { NotFoundEntityState } from "@/shared/components/feedback/states/not-found-entity-state";
import { PageWithCenteredContent } from "@/shared/components/layout/page-with-centered-content";
import { ErrorComponentOfEntity } from "@/shared/router/error-component-of-entity";
import { loadEntityWithDevelopmentState } from "@/shared/router/loading-of-entity-with-development-state";

const SEARCH_SCHEMA_OF_PROTOTYPE_DETAIL = z.object({
  tab: z.enum(["overview", "variants"]).optional().catch("overview"),
});

const ComponentForNotFoundPrototype = () => {
  const { idOfProject } = useParams({
    from: "/projects/$idOfProject/prototypes/$idOfPrototype",
  });

  return (
    <PageWithCenteredContent>
      <NotFoundEntityState
        namesOfEntity={DEFINITION_OF_PROTOTYPE.names}
        returnToParent={{
          nameOfParent: "project",
          renderLinkToParent: <Link params={{ idOfProject }} to="/projects/$idOfProject" />,
        }}
      />
    </PageWithCenteredContent>
  );
};

const ComponentForErrorOnRouteOfPrototype = ({ error }: ErrorComponentProps) => {
  const { idOfProject, idOfPrototype } = useParams({
    from: "/projects/$idOfProject/prototypes/$idOfPrototype",
  });

  return (
    <ErrorComponentOfEntity
      definitionOfEntity={DEFINITION_OF_PROTOTYPE}
      error={error}
      idOfRoute="/projects/$idOfProject/prototypes/$idOfPrototype"
      nameOfEntity={DEFINITION_OF_PROTOTYPE.names.singular}
      optionsOfQuery={queriesOfPrototype.detail(idOfProject, idOfPrototype)}
      returnToParent={{
        nameOfParent: "project",
        renderLinkToParent: <Link params={{ idOfProject }} to="/projects/$idOfProject" />,
      }}
    />
  );
};

const ComponentForRouteOfPrototype = () => {
  const { idOfPrototype } = useParams({
    from: "/projects/$idOfProject/prototypes/$idOfPrototype",
  });

  return (
    <ProviderOfVariantWorkspaceState key={idOfPrototype}>
      <Outlet />
    </ProviderOfVariantWorkspaceState>
  );
};

const Route = createFileRoute("/projects/$idOfProject/prototypes/$idOfPrototype")({
  component: ComponentForRouteOfPrototype,
  errorComponent: ComponentForErrorOnRouteOfPrototype,
  loader: async ({ abortController, context, params, preload }) => {
    await loadEntityWithDevelopmentState({
      abortController,
      definitionOfEntity: DEFINITION_OF_PROTOTYPE,
      idOfRoute: "/projects/$idOfProject/prototypes/$idOfPrototype",
      optionsOfQuery: queriesOfPrototype.detail(params.idOfProject, params.idOfPrototype),
      preload,
      queryClient: context.queryClient,
    });

    return null;
  },
  notFoundComponent: ComponentForNotFoundPrototype,
  validateSearch: SEARCH_SCHEMA_OF_PROTOTYPE_DETAIL,
});

export { Route };
