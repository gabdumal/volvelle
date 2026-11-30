import {
  type ErrorComponentProps,
  Outlet,
  createFileRoute,
  notFound,
  useParams,
} from "@tanstack/react-router";

import { queriesOfVariant } from "@/features/variants/api/queries-of-variant";
import { PageForNotFoundVariant } from "@/features/variants/components/page-for-not-found-variant";
import { DEFINITION_OF_VARIANT } from "@/features/variants/definition-of-variant";
import { PageForErrorOnRouteOfEntity } from "@/shared/components/feedback/error/page-for-error-on-route-of-entity";
import { loadEntityOfRoute } from "@/shared/router/loading-of-resource";
import { applyStateOfDevelopmentRouteForNavigation } from "@/shared/router/state-of-development-route";

const ID_OF_ROUTE_FOR_VARIANT =
  "/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant" as const;

const ComponentForNotFoundVariant = () => {
  const { idOfProject, idOfPrototype } = useParams({ from: ID_OF_ROUTE_FOR_VARIANT });
  return <PageForNotFoundVariant idOfProject={idOfProject} idOfPrototype={idOfPrototype} />;
};

const PageForErrorOnRouteOfVariant = ({ error }: ErrorComponentProps) => {
  const { idOfPrototype } = useParams({ from: ID_OF_ROUTE_FOR_VARIANT });

  return (
    <PageForErrorOnRouteOfEntity
      definitionOfEntity={DEFINITION_OF_VARIANT}
      error={error}
      idOfRoute={ID_OF_ROUTE_FOR_VARIANT}
      nameOfEntity={DEFINITION_OF_VARIANT.names.singular}
      optionsOfQuery={queriesOfVariant.catalogue(idOfPrototype)}
    />
  );
};

const Route = createFileRoute(
  "/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant",
)({
  component: Outlet,
  errorComponent: PageForErrorOnRouteOfVariant,
  loader: async ({ abortController, context, params, preload }) => {
    const wasDevelopmentPendingCancelled = await applyStateOfDevelopmentRouteForNavigation({
      abortController,
      idOfRoute: ID_OF_ROUTE_FOR_VARIANT,
      preload,
    });

    if (wasDevelopmentPendingCancelled) {
      return null;
    }

    const optionsOfQuery = queriesOfVariant.catalogue(params.idOfPrototype);

    await loadEntityOfRoute({
      definitionOfEntity: DEFINITION_OF_VARIANT,
      idOfRoute: ID_OF_ROUTE_FOR_VARIANT,
      optionsOfQuery,
      queryClient: context.queryClient,
    });

    const catalogue = await context.queryClient.query({ ...optionsOfQuery, staleTime: "static" });
    if (!catalogue.variants.some((variant) => variant.id === params.idOfVariant)) {
      throw notFound({ routeId: ID_OF_ROUTE_FOR_VARIANT });
    }

    return null;
  },
  notFoundComponent: ComponentForNotFoundVariant,
});

export { Route };
