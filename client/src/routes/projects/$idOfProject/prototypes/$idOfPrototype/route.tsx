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
import { StateOfMissingEntity } from "@/shared/components/feedback/states/state-of-missing-entity";
import { Page } from "@/shared/components/layout/page";
import { loadEntityForRoute } from "@/shared/router/load-entity-for-route";
import { PageForEntityLoadError } from "@/shared/router/page-for-entity-load-error";

const SEARCH_SCHEMA_OF_PROTOTYPE_DETAIL = z.object({
  tab: z.enum(["overview", "variants"]).catch("overview").optional(),
});

const StateOfMissingPrototypeRoute = () => {
  const { idOfProject } = useParams({
    from: "/projects/$idOfProject/prototypes/$idOfPrototype",
  });

  return (
    <Page contentLayout="centered">
      <StateOfMissingEntity
        namesOfEntity={DEFINITION_OF_PROTOTYPE.names}
        returnToParent={{
          nameOfParent: "project",
          renderLinkToParent: <Link params={{ idOfProject }} to="/projects/$idOfProject" />,
        }}
      />
    </Page>
  );
};

const ErrorStateForRouteToViewPrototypeDetails = ({ error }: ErrorComponentProps) => {
  const { idOfProject } = useParams({
    from: "/projects/$idOfProject/prototypes/$idOfPrototype",
  });

  return (
    <PageForEntityLoadError
      definitionOfEntity={DEFINITION_OF_PROTOTYPE}
      error={error}
      nameOfEntity={DEFINITION_OF_PROTOTYPE.names.singular}
      returnToParent={{
        nameOfParent: "project",
        renderLinkToParent: <Link params={{ idOfProject }} to="/projects/$idOfProject" />,
      }}
    />
  );
};

const OutletOfPrototypeRoute = () => {
  const { idOfPrototype } = useParams({
    from: "/projects/$idOfProject/prototypes/$idOfPrototype",
  });

  return (
    <ProviderOfVariantWorkspaceState key={idOfPrototype}>
      <Outlet />
    </ProviderOfVariantWorkspaceState>
  );
};

// TanStack Router must infer validated search before route loaders and child routes.
/* oxlint-disable sort-keys */
const Route = createFileRoute("/projects/$idOfProject/prototypes/$idOfPrototype")({
  component: OutletOfPrototypeRoute,
  errorComponent: ErrorStateForRouteToViewPrototypeDetails,
  validateSearch: SEARCH_SCHEMA_OF_PROTOTYPE_DETAIL,
  loader: async ({ context, params }) => {
    await loadEntityForRoute({
      definitionOfEntity: DEFINITION_OF_PROTOTYPE,
      idOfRoute: "/projects/$idOfProject/prototypes/$idOfPrototype",
      optionsOfQuery: queriesOfPrototype.detail(params.idOfProject, params.idOfPrototype),
      queryClient: context.queryClient,
    });

    return null;
  },
  notFoundComponent: StateOfMissingPrototypeRoute,
});
/* oxlint-enable sort-keys */

export { Route };
