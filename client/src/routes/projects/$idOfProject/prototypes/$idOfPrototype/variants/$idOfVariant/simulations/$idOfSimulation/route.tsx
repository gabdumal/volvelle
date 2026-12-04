import {
  type ErrorComponentProps,
  Outlet,
  createFileRoute,
  notFound,
  useParams,
} from "@tanstack/react-router";

import { queriesOfSimulation } from "@/features/simulations/api/queries-of-simulation";
import { DEFINITION_OF_SIMULATION } from "@/features/simulations/definition-of-simulation";
import { PageForNotFoundSimulation } from "@/features/simulations/pages/page-for-not-found-simulation";
import { PageForErrorOnRouteOfEntity } from "@/shared/components/feedback/error/page-for-error-on-route-of-entity";
import { loadEntityWithDevelopmentState } from "@/shared/router/loading-of-entity-with-development-state";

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
    const simulation = await loadEntityWithDevelopmentState({
      abortController,
      definitionOfEntity: DEFINITION_OF_SIMULATION,
      idOfRoute: ID_OF_ROUTE_FOR_SIMULATION,
      optionsOfQuery: queriesOfSimulation.detail(params.idOfSimulation),
      preload,
      queryClient: context.queryClient,
    });

    if (simulation === null) {
      return null;
    }
    if (simulation.idOfVariant !== params.idOfVariant) {
      throw notFound({ routeId: ID_OF_ROUTE_FOR_SIMULATION });
    }

    return null;
  },
  notFoundComponent: ComponentForNotFoundSimulation,
});

export { Route };
