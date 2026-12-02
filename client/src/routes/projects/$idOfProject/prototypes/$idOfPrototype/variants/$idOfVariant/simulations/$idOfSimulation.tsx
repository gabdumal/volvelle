import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, useParams } from "@tanstack/react-router";

import { queriesOfProject } from "@/features/projects/api/queries-of-project";
import { queriesOfPrototype } from "@/features/prototypes/api/queries-of-prototype";
import { PageForSimulationDetails } from "@/features/simulations/page-for-simulation-details";
import { queriesOfVariant } from "@/features/variants/api/queries-of-variant";
import { PageForNotFoundVariant } from "@/features/variants/components/page-for-not-found-variant";
import { Route as RouteOfVariant } from "@/routes/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant/route";
import { loaderForStateOfDevelopmentRoute } from "@/shared/router/state-of-development-route";

const ComponentForRouteToSimulationDetails = () => {
  const { idOfProject, idOfPrototype, idOfVariant } = RouteOfVariant.useParams();
  const { idOfSimulation } = useParams({
    from: "/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant/simulations/$idOfSimulation",
  });
  const { data: project } = useSuspenseQuery(queriesOfProject.detail(idOfProject));
  const { data: prototype } = useSuspenseQuery(
    queriesOfPrototype.detail(idOfProject, idOfPrototype),
  );
  const { data: catalogue } = useSuspenseQuery(queriesOfVariant.catalogue(idOfPrototype));
  const variant = catalogue.variants.find((candidate) => candidate.id === idOfVariant);

  if (typeof variant === "undefined") {
    return <PageForNotFoundVariant idOfProject={idOfProject} idOfPrototype={idOfPrototype} />;
  }

  return (
    <PageForSimulationDetails
      idOfSimulation={idOfSimulation}
      project={project}
      prototype={prototype}
      variant={variant}
    />
  );
};

const ID_OF_ROUTE_FOR_SIMULATION_DETAILS =
  "/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant/simulations/$idOfSimulation" as const;

const Route = createFileRoute(ID_OF_ROUTE_FOR_SIMULATION_DETAILS)({
  component: ComponentForRouteToSimulationDetails,
  loader: loaderForStateOfDevelopmentRoute(ID_OF_ROUTE_FOR_SIMULATION_DETAILS),
});

export { Route };
