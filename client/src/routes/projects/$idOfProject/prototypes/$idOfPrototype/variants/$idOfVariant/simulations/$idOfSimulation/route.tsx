import {
  type ErrorComponentProps,
  Link,
  Outlet,
  createFileRoute,
  notFound,
  useParams,
} from "@tanstack/react-router";

import { DEFINITION_OF_SIMULATION } from "@/features/simulations/data-access/definition-of-simulation";
import { queriesOfSimulation } from "@/features/simulations/data-access/queries-of-simulation";
import { NotFoundSimulationState } from "@/routes/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant/simulations/$idOfSimulation/-shared/not-found-simulation-state";
import { PageWithCenteredContent } from "@/shared/components/layout/page-with-centered-content";
import { ErrorComponentOfEntity } from "@/shared/router/error-component-of-entity";
import { loadEntityWithDevelopmentState } from "@/shared/router/loading-of-entity-with-development-state";

const ID_OF_ROUTE_FOR_SIMULATION =
  "/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant/simulations/$idOfSimulation" as const;

const ComponentForNotFoundSimulation = () => {
  const { idOfProject, idOfPrototype, idOfVariant } = useParams({
    from: ID_OF_ROUTE_FOR_SIMULATION,
  });

  return (
    <PageWithCenteredContent>
      <NotFoundSimulationState
        idOfProject={idOfProject}
        idOfPrototype={idOfPrototype}
        idOfVariant={idOfVariant}
      />
    </PageWithCenteredContent>
  );
};

const ComponentForErrorOnRouteOfSimulation = ({ error }: ErrorComponentProps) => {
  const { idOfProject, idOfPrototype, idOfSimulation, idOfVariant } = useParams({
    from: ID_OF_ROUTE_FOR_SIMULATION,
  });

  return (
    <ErrorComponentOfEntity
      definitionOfEntity={DEFINITION_OF_SIMULATION}
      error={error}
      idOfRoute={ID_OF_ROUTE_FOR_SIMULATION}
      nameOfEntity={DEFINITION_OF_SIMULATION.names.singular}
      optionsOfQuery={queriesOfSimulation.detail(idOfSimulation)}
      returnToParent={{
        nameOfParent: "variant",
        renderLinkToParent: (
          <Link
            params={{ idOfProject, idOfPrototype, idOfVariant }}
            search={(previous) => ({ ...previous, tab: "variants" })}
            to="/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant"
          />
        ),
      }}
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
