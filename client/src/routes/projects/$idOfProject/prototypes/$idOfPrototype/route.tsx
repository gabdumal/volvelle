import {
  type ErrorComponentProps,
  Link,
  Outlet,
  createFileRoute,
  useParams,
} from "@tanstack/react-router";
import { z } from "zod";

import { queriesOfPrototype } from "@/features/prototypes/api/prototype.queries";
import { DEFINITION_OF_PROTOTYPE } from "@/features/prototypes/prototype.definition";
import { VariantWorkspaceStateProvider } from "@/features/variants/state/variant-workspace-state";
import { PageForErrorOnRouteOfEntity } from "@/shared/components/feedback/error/page-for-error-on-route-of-entity";
import { PageForEntityIsNotFound } from "@/shared/components/feedback/not-found/page-for-entity-is-not-found";
import { applyDevelopmentRouteStateForNavigation } from "@/shared/router/development-route-state";
import { loadEntityOfRoute } from "@/shared/router/resource-loading";

const SEARCH_SCHEMA_OF_PROTOTYPE_DETAIL = z.object({
  tab: z.enum(["overview", "variants"]).optional().catch("overview"),
});

const PageForPrototypeIsNotFound = () => {
  const { idOfProject } = useParams({
    from: "/projects/$idOfProject/prototypes/$idOfPrototype",
  });

  return (
    <PageForEntityIsNotFound
      linkToList={<Link params={{ idOfProject }} to="/projects/$idOfProject" />}
      namesOfEntity={DEFINITION_OF_PROTOTYPE.names}
      returnToLabel="project"
    />
  );
};

const ComponentForErrorOnRouteOfPrototype = ({ error }: ErrorComponentProps) => {
  const { idOfProject, idOfPrototype } = useParams({
    from: "/projects/$idOfProject/prototypes/$idOfPrototype",
  });

  return (
    <PageForErrorOnRouteOfEntity
      definitionOfEntity={DEFINITION_OF_PROTOTYPE}
      error={error}
      nameOfEntity={DEFINITION_OF_PROTOTYPE.names.singular}
      queryOptions={queriesOfPrototype.detail(idOfProject, idOfPrototype)}
      routeId="/projects/$idOfProject/prototypes/$idOfPrototype"
    />
  );
};

const ComponentForPrototypeRoute = () => {
  const { idOfPrototype } = useParams({
    from: "/projects/$idOfProject/prototypes/$idOfPrototype",
  });

  return (
    <VariantWorkspaceStateProvider key={idOfPrototype}>
      <Outlet />
    </VariantWorkspaceStateProvider>
  );
};

const Route = createFileRoute("/projects/$idOfProject/prototypes/$idOfPrototype")({
  component: ComponentForPrototypeRoute,
  errorComponent: ComponentForErrorOnRouteOfPrototype,
  loader: async ({ abortController, context, params, preload }) => {
    const wasDevelopmentPendingCancelled = await applyDevelopmentRouteStateForNavigation({
      abortController,
      preload,
      routeId: "/projects/$idOfProject/prototypes/$idOfPrototype",
    });

    if (wasDevelopmentPendingCancelled) {
      return null;
    }

    return await loadEntityOfRoute({
      definitionOfEntity: DEFINITION_OF_PROTOTYPE,
      queryClient: context.queryClient,
      queryOptions: queriesOfPrototype.detail(params.idOfProject, params.idOfPrototype),
      routeId: "/projects/$idOfProject/prototypes/$idOfPrototype",
    });
  },
  notFoundComponent: PageForPrototypeIsNotFound,
  validateSearch: SEARCH_SCHEMA_OF_PROTOTYPE_DETAIL,
});

export { Route };
