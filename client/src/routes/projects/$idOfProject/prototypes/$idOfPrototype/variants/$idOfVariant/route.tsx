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
import { NotFoundVariantState } from "@/routes/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant/-shared/not-found-variant-state";
import { PageWithCenteredContent } from "@/shared/components/layout/page-with-centered-content";
import { ErrorComponentOfEntity } from "@/shared/router/error-component-of-entity";
import { loadEntityWithDevelopmentState } from "@/shared/router/loading-of-entity-with-development-state";

const ID_OF_ROUTE_FOR_VARIANT =
  "/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant" as const;

const ComponentForNotFoundVariant = () => {
  const { idOfProject, idOfPrototype } = useParams({ from: ID_OF_ROUTE_FOR_VARIANT });

  return (
    <PageWithCenteredContent>
      <NotFoundVariantState idOfProject={idOfProject} idOfPrototype={idOfPrototype} />
    </PageWithCenteredContent>
  );
};

const ComponentForErrorOnRouteOfVariant = ({ error }: ErrorComponentProps) => {
  const { idOfProject, idOfPrototype } = useParams({ from: ID_OF_ROUTE_FOR_VARIANT });

  return (
    <ErrorComponentOfEntity
      definitionOfEntity={DEFINITION_OF_VARIANT}
      error={error}
      idOfRoute={ID_OF_ROUTE_FOR_VARIANT}
      nameOfEntity={DEFINITION_OF_VARIANT.names.singular}
      optionsOfQuery={queriesOfVariant.catalogue(idOfPrototype)}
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
  errorComponent: ComponentForErrorOnRouteOfVariant,
  loader: async ({ abortController, context, params, preload }) => {
    const catalogue = await loadEntityWithDevelopmentState({
      abortController,
      definitionOfEntity: DEFINITION_OF_VARIANT,
      idOfRoute: ID_OF_ROUTE_FOR_VARIANT,
      optionsOfQuery: queriesOfVariant.catalogue(params.idOfPrototype),
      preload,
      queryClient: context.queryClient,
    });

    if (catalogue === null) {
      return null;
    }
    if (!catalogue.variants.some((variant) => variant.id === params.idOfVariant)) {
      throw notFound({ routeId: ID_OF_ROUTE_FOR_VARIANT });
    }

    return null;
  },
  notFoundComponent: ComponentForNotFoundVariant,
});

export { Route };
