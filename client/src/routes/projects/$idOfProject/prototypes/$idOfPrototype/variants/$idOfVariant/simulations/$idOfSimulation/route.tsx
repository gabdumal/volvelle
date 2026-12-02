import {
  type ErrorComponentProps,
  Outlet,
  createFileRoute,
  notFound,
  useParams,
} from "@tanstack/react-router";

import { queriesOfSimulation } from "@/features/simulations/api/queries-of-simulation";
import { PageForNotFoundSimulation } from "@/features/simulations/components/page-for-not-found-simulation";
import { DEFINITION_OF_SIMULATION } from "@/features/simulations/definition-of-simulation";
import { PageForErrorOnRouteOfEntity } from "@/shared/components/feedback/error/page-for-error-on-route-of-entity";
import { loadEntityOfRoute } from "@/shared/router/loading-of-resource";
import { applyStateOfDevelopmentRouteForNavigation } from "@/shared/router/state-of-development-route";

const ID_OF_ROUTE_FOR_SIMULATION =
  "/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant/simulations/$idOfSimulation" as const;

const ComponentForNotFoundSimulation = () => {
  const { idOfProject, idOfPrototype, idOfVariant } = useParams({
    from: ID_OF_ROUTE_FOR_SIMULATION,
  });

  return (
    <PageForNotFoundSimulation
      idOfProject={idOfProject}
      idOfPrototype={idOfPrototype}
      idOfVariant={idOfVariant}
    />
  );
};

const ComponentForErrorOnRouteOfSimulation = ({ error }: ErrorComponentProps) => {
  const { idOfSimulation } = useParams({ from: ID_OF_ROUTE_FOR_SIMULATION });

  return (
    <PageForErrorOnRouteOfEntity
      definitionOfEntity={DEFINITION_OF_SIMULATION}
      error={error}
      idOfRoute={ID_OF_ROUTE_FOR_SIMULATION}
      nameOfEntity={DEFINITION_OF_SIMULATION.names.singular}
      optionsOfQuery={queriesOfSimulation.detail(idOfSimulation)}
    />
  );
};

const Route = createFileRoute(
  "/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant/simulations/$idOfSimulation",
)({
  component: Outlet,
  errorComponent: ComponentForErrorOnRouteOfSimulation,
  loader: async ({ abortController, context, params, preload }) => {
    const wasDevelopmentPendingCancelled = await applyStateOfDevelopmentRouteForNavigation({
      abortController,
      idOfRoute: ID_OF_ROUTE_FOR_SIMULATION,
      preload,
    });

    if (wasDevelopmentPendingCancelled) {
      return null;
    }

    const optionsOfQuery = queriesOfSimulation.detail(params.idOfSimulation);

    await loadEntityOfRoute({
      definitionOfEntity: DEFINITION_OF_SIMULATION,
      idOfRoute: ID_OF_ROUTE_FOR_SIMULATION,
      optionsOfQuery,
      queryClient: context.queryClient,
    });

    const simulation = await context.queryClient.query({ ...optionsOfQuery, staleTime: "static" });
    if (simulation.idOfVariant !== params.idOfVariant) {
      throw notFound({ routeId: ID_OF_ROUTE_FOR_SIMULATION });
    }

    return null;
  },
  notFoundComponent: ComponentForNotFoundSimulation,
});

export { Route };
