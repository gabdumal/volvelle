import { useQuery } from "@tanstack/react-query";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useId } from "react";

import { queriesOfSimulation } from "@/features/simulations/api/queries-of-simulation";
import { FormOfSimulation } from "@/features/simulations/forms/form-of-simulation";
import { PageForSimulationCreation } from "@/features/simulations/page-for-simulation-creation";
import { PageForNotFoundVariant } from "@/features/variants/components/page-for-not-found-variant";
import { useContextOfVariant } from "@/features/variants/hooks/use-context-of-variant";
import { Route as RouteOfVariant } from "@/routes/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant/route";
import { EMPTY } from "@/shared/lib/utils";
import { loaderForStateOfDevelopmentRoute } from "@/shared/router/state-of-development-route";

const ComponentForRouteToCreateSimulation = () => {
  const { idOfProject, idOfPrototype, idOfVariant } = RouteOfVariant.useParams();
  const navigate = useNavigate();
  const idOfForm = useId();
  const { project, prototype, variant } = useContextOfVariant({
    idOfProject,
    idOfPrototype,
    idOfVariant,
  });
  const agentsQuery = useQuery({
    ...queriesOfSimulation.agentsForVariant(idOfVariant),
    enabled: typeof variant !== "undefined",
  });

  if (typeof variant === "undefined") {
    return <PageForNotFoundVariant idOfProject={idOfProject} idOfPrototype={idOfPrototype} />;
  }

  const handleCancel = async (): Promise<void> => {
    await navigate({
      params: { idOfProject, idOfPrototype, idOfVariant },
      to: "/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant",
    });
  };

  const handleCreated = async (idOfSimulation: string): Promise<void> => {
    await navigate({
      params: { idOfProject, idOfPrototype, idOfSimulation, idOfVariant },
      to: "/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant/simulations/$idOfSimulation",
    });
  };

  return (
    <PageForSimulationCreation
      idOfForm={idOfForm}
      isSubmitDisabled={
        agentsQuery.isPending ||
        agentsQuery.isError ||
        agentsQuery.data.registeredAgentNames.length === EMPTY
      }
      project={project}
      prototype={prototype}
      variant={variant}
    >
      <FormOfSimulation
        agentDiscovery={agentsQuery.data}
        errorOfAgentDiscovery={agentsQuery.error}
        idOfForm={idOfForm}
        idOfVariant={idOfVariant}
        isAgentDiscoveryPending={agentsQuery.isPending}
        onCancel={handleCancel}
        onCreated={handleCreated}
      />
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
