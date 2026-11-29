import {
  type ErrorComponentProps,
  Outlet,
  createFileRoute,
  notFound,
  useParams,
} from "@tanstack/react-router";

import { queriesOfVariant } from "@/features/variants/api/variant.queries";
import { PageForVariantIsNotFound } from "@/features/variants/components/page-for-variant-is-not-found";
import { DEFINITION_OF_VARIANT } from "@/features/variants/variant.definition";
import { PageForErrorOnRouteOfEntity } from "@/shared/components/feedback/error/page-for-error-on-route-of-entity";
import { applyDevelopmentRouteStateForNavigation } from "@/shared/router/development-route-state";
import { loadEntityOfRoute } from "@/shared/router/resource-loading";

const ROUTE_ID_OF_VARIANT =
  "/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant" as const;

const PageForErrorOnRouteOfVariant = ({ error }: ErrorComponentProps) => {
  const { idOfPrototype } = useParams({ from: ROUTE_ID_OF_VARIANT });

  return (
    <PageForErrorOnRouteOfEntity
      definitionOfEntity={DEFINITION_OF_VARIANT}
      error={error}
      nameOfEntity={DEFINITION_OF_VARIANT.names.singular}
      queryOptions={queriesOfVariant.catalogue(idOfPrototype)}
      routeId={ROUTE_ID_OF_VARIANT}
    />
  );
};

const Route = createFileRoute(
  "/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant",
)({
  component: Outlet,
  errorComponent: PageForErrorOnRouteOfVariant,
  loader: async ({ abortController, context, params, preload }) => {
    const wasDevelopmentPendingCancelled = await applyDevelopmentRouteStateForNavigation({
      abortController,
      preload,
      routeId: ROUTE_ID_OF_VARIANT,
    });

    if (wasDevelopmentPendingCancelled) {
      return null;
    }

    const queryOptions = queriesOfVariant.catalogue(params.idOfPrototype);

    await loadEntityOfRoute({
      definitionOfEntity: DEFINITION_OF_VARIANT,
      queryClient: context.queryClient,
      queryOptions,
      routeId: ROUTE_ID_OF_VARIANT,
    });

    const catalogue = await context.queryClient.query({ ...queryOptions, staleTime: "static" });
    if (!catalogue.variants.some((variant) => variant.id === params.idOfVariant)) {
      throw notFound({ routeId: ROUTE_ID_OF_VARIANT });
    }

    return null;
  },
  notFoundComponent: PageForVariantIsNotFound,
});

export { Route };
