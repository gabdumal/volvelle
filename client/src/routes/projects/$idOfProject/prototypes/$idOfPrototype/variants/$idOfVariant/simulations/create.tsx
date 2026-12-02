import { createFileRoute, useNavigate } from "@tanstack/react-router";

import { FormOfSimulation } from "@/features/simulations/forms/form-of-simulation";
import { PageForSimulationCreation } from "@/features/simulations/page-for-simulation-creation";
import { PageForNotFoundVariant } from "@/features/variants/components/page-for-not-found-variant";
import { useContextOfVariant } from "@/features/variants/hooks/use-context-of-variant";
import { Route as RouteOfVariant } from "@/routes/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant/route";
import { loaderForStateOfDevelopmentRoute } from "@/shared/router/state-of-development-route";

const ComponentForRouteToCreateSimulation = () => {
  const { idOfProject, idOfPrototype, idOfVariant } = RouteOfVariant.useParams();
  const navigate = useNavigate();
  const { project, prototype, variant } = useContextOfVariant({
    idOfProject,
    idOfPrototype,
    idOfVariant,
  });

  if (typeof variant === "undefined") {
    return <PageForNotFoundVariant idOfProject={idOfProject} idOfPrototype={idOfPrototype} />;
  }

  const handleCreated = async (idOfSimulation: string): Promise<void> => {
    await navigate({
      params: { idOfProject, idOfPrototype, idOfSimulation, idOfVariant },
      to: "/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant/simulations/$idOfSimulation",
    });
  };

  return (
    <PageForSimulationCreation project={project} prototype={prototype} variant={variant}>
      <FormOfSimulation idOfVariant={idOfVariant} onCreated={handleCreated} />
    </PageForSimulationCreation>
  );
};

const ID_OF_ROUTE_FOR_SIMULATION_CREATION =
  "/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant/simulations/create" as const;

const Route = createFileRoute(
  "/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant/simulations/create",
)({
  component: ComponentForRouteToCreateSimulation,
  loader: loaderForStateOfDevelopmentRoute(ID_OF_ROUTE_FOR_SIMULATION_CREATION),
});

export { Route };
