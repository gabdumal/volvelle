import {
  type ErrorComponentProps,
  Link,
  Outlet,
  createFileRoute,
  notFound,
  useParams,
} from "@tanstack/react-router";

import { DEFINITION_OF_VARIANT } from "@/features/variants/data-access/definition-of-variant";
import { queriesOfVariant } from "@/features/variants/data-access/queries-of-variant";
import { StateOfMissingVariant } from "@/routes/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant/-shared/state-of-missing-variant";
import { Page } from "@/shared/components/layout/page";
import { loadEntityWithDevelopmentState } from "@/shared/router/loading-of-entity-with-development-state";
import { PageForEntityLoadError } from "@/shared/router/page-for-entity-load-error";

const ID_OF_ROUTE_FOR_VARIANT =
  "/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant" as const;

const StateOfMissingVariantRoute = () => {
  const { idOfProject, idOfPrototype } = useParams({ from: ID_OF_ROUTE_FOR_VARIANT });

  return (
    <Page contentLayout="centered">
      <StateOfMissingVariant idOfProject={idOfProject} idOfPrototype={idOfPrototype} />
    </Page>
  );
};

const ErrorStateForRouteToViewVariantDetails = ({ error }: ErrorComponentProps) => {
  const { idOfProject, idOfPrototype } = useParams({ from: ID_OF_ROUTE_FOR_VARIANT });

  return (
    <PageForEntityLoadError
      definitionOfEntity={DEFINITION_OF_VARIANT}
      error={error}
      idOfRoute={ID_OF_ROUTE_FOR_VARIANT}
      nameOfEntity={DEFINITION_OF_VARIANT.names.singular}
      optionsOfQuery={queriesOfVariant.list(idOfPrototype)}
      returnToParent={{
        nameOfParent: "prototype",
        renderLinkToParent: (
          <Link
            params={{ idOfProject, idOfPrototype }}
            search={(previous) => ({ ...previous, tab: "variants" })}
            to="/projects/$idOfProject/prototypes/$idOfPrototype"
          />
        ),
      }}
    />
  );
};

const Route = createFileRoute(
  "/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant",
)({
  component: Outlet,
  errorComponent: ErrorStateForRouteToViewVariantDetails,
  loader: async ({ abortController, context, params, preload }) => {
    const variants = await loadEntityWithDevelopmentState({
      abortController,
      definitionOfEntity: DEFINITION_OF_VARIANT,
      idOfRoute: ID_OF_ROUTE_FOR_VARIANT,
      optionsOfQuery: queriesOfVariant.list(params.idOfPrototype),
      preload,
      queryClient: context.queryClient,
    });

    if (variants === null) {
      return null;
    }
    if (!variants.some((variant) => variant.id === params.idOfVariant)) {
      throw notFound({ routeId: ID_OF_ROUTE_FOR_VARIANT });
    }

    return null;
  },
  notFoundComponent: StateOfMissingVariantRoute,
});

export { Route };
