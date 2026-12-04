import {
  type ErrorComponentProps,
  Link,
  Outlet,
  createFileRoute,
  useParams,
} from "@tanstack/react-router";
import { z } from "zod";

import { queriesOfPrototype } from "@/features/prototypes/api/queries-of-prototype";
import { DEFINITION_OF_PROTOTYPE } from "@/features/prototypes/definition-of-prototype";
import { ProviderOfVariantWorkspaceState } from "@/features/variants/state/state-of-variant-workspace";
import { PageForErrorOnRouteOfEntity } from "@/shared/components/feedback/error/page-for-error-on-route-of-entity";
import { PageForNotFoundEntity } from "@/shared/components/feedback/not-found/page-for-not-found-entity";
import { loadEntityOfRoute } from "@/shared/router/loading-of-resource";
import { applyStateOfDevelopmentRouteForNavigation } from "@/shared/router/state-of-development-route";

const SEARCH_SCHEMA_OF_PROTOTYPE_DETAIL = z.object({
  tab: z.enum(["overview", "variants"]).optional().catch("overview"),
});

const PageForNotFoundPrototype = () => {
  const { idOfProject } = useParams({
    from: "/projects/$idOfProject/prototypes/$idOfPrototype",
  });

  return (
    <PageForNotFoundEntity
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
      idOfRoute="/projects/$idOfProject/prototypes/$idOfPrototype"
      nameOfEntity={DEFINITION_OF_PROTOTYPE.names.singular}
      optionsOfQuery={queriesOfPrototype.detail(idOfProject, idOfPrototype)}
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
    const wasDevelopmentPendingCancelled = await applyStateOfDevelopmentRouteForNavigation({
      abortController,
      idOfRoute: "/projects/$idOfProject/prototypes/$idOfPrototype",
      preload,
    });

    if (wasDevelopmentPendingCancelled) {
      return null;
    }

    await loadEntityOfRoute({
      definitionOfEntity: DEFINITION_OF_PROTOTYPE,
      idOfRoute: "/projects/$idOfProject/prototypes/$idOfPrototype",
      optionsOfQuery: queriesOfPrototype.detail(params.idOfProject, params.idOfPrototype),
      queryClient: context.queryClient,
    });

    return null;
  },
  notFoundComponent: PageForNotFoundPrototype,
  validateSearch: SEARCH_SCHEMA_OF_PROTOTYPE_DETAIL,
});

export { Route };
