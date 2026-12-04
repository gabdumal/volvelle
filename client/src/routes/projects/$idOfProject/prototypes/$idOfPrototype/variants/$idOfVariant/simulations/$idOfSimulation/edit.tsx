import { useSuspenseQuery } from "@tanstack/react-query";
import { type ErrorComponentProps, createFileRoute } from "@tanstack/react-router";

import { useVariantRouteContext } from "@/app/composition/use-variant-route-context";
import { queriesOfSimulation } from "@/features/simulations/api/queries-of-simulation";
import { DEFINITION_OF_SIMULATION } from "@/features/simulations/definition-of-simulation";
import { PageForNotFoundSimulation } from "@/features/simulations/pages/page-for-not-found-simulation";
import { PageForSimulationEditing } from "@/features/simulations/pages/page-for-simulation-editing";
import { BreadcrumbsOfVariant } from "@/features/variants/navigation/breadcrumbs-of-variant";
import { Route as RouteOfSimulation } from "@/routes/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant/simulations/$idOfSimulation/route";
import { PageForErrorOnRouteOfEntity } from "@/shared/components/feedback/error/page-for-error-on-route-of-entity";
import { loaderForStateOfDevelopmentRoute } from "@/shared/router/state-of-development-route";

const ID_OF_ROUTE_FOR_SIMULATION_EDIT =
  "/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant/simulations/$idOfSimulation/edit" as const;

const ComponentForNotFoundSimulation = () => {
  const { idOfProject, idOfPrototype, idOfVariant } = RouteOfSimulation.useParams();

  return (
    <PageForNotFoundSimulation
      idOfProject={idOfProject}
      idOfPrototype={idOfPrototype}
      idOfVariant={idOfVariant}
    />
  );
};

const ComponentForRouteToEditSimulation = () => {
  const { idOfProject, idOfPrototype, idOfSimulation, idOfVariant } = RouteOfSimulation.useParams();
  const { data: simulation } = useSuspenseQuery(queriesOfSimulation.detail(idOfSimulation));
  const { project, prototype, variant } = useVariantRouteContext({
    idOfProject,
    idOfPrototype,
    idOfVariant,
  });

  if (typeof variant === "undefined" || simulation.idOfVariant !== idOfVariant) {
    return <ComponentForNotFoundSimulation />;
  }

  return (
    <PageForSimulationEditing
      breadcrumbs={
        <BreadcrumbsOfVariant
          current="Edit simulation"
          project={project}
          prototype={prototype}
          variant={variant}
        />
      }
      idOfProject={idOfProject}
      idOfPrototype={idOfPrototype}
      idOfVariant={idOfVariant}
      simulation={simulation}
    />
  );
};

const ComponentForErrorOnRouteToEditSimulation = ({ error }: ErrorComponentProps) => {
  const { idOfSimulation } = RouteOfSimulation.useParams();

  return (
    <PageForErrorOnRouteOfEntity
      definitionOfEntity={DEFINITION_OF_SIMULATION}
      error={error}
      idOfRoute={ID_OF_ROUTE_FOR_SIMULATION_EDIT}
      nameOfEntity={DEFINITION_OF_SIMULATION.names.singular}
      optionsOfQuery={queriesOfSimulation.detail(idOfSimulation)}
    />
  );
};

const Route = createFileRoute(
  "/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant/simulations/$idOfSimulation/edit",
)({
  component: ComponentForRouteToEditSimulation,
  errorComponent: ComponentForErrorOnRouteToEditSimulation,
  loader: loaderForStateOfDevelopmentRoute(ID_OF_ROUTE_FOR_SIMULATION_EDIT),
  notFoundComponent: ComponentForNotFoundSimulation,
});

export { Route };
