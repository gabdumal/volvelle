import { createFileRoute } from "@tanstack/react-router";

import { useVariantRouteContext } from "@/app/composition/use-variant-route-context";
import { PageForSimulationDetails } from "@/features/simulations/pages/page-for-simulation-details";
import { PageForNotFoundVariant } from "@/features/variants/pages/page-for-not-found-variant";
import { labelOfVariant } from "@/features/variants/utilities-of-variant";
import { Route as RouteOfVariant } from "@/routes/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant/route";
import { Route as RouteOfSimulation } from "@/routes/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant/simulations/$idOfSimulation/route";
import { createAncestorsOfVariant } from "@/shared/components/resources/ancestors-of-resource-hierarchy";

const ComponentForRouteToDetailSimulation = () => {
  const { idOfProject, idOfPrototype, idOfVariant } = RouteOfVariant.useParams();
  const { idOfSimulation } = RouteOfSimulation.useParams();
  const { project, prototype, variant } = useVariantRouteContext({
    idOfProject,
    idOfPrototype,
    idOfVariant,
  });

  if (typeof variant === "undefined") {
    return <PageForNotFoundVariant idOfProject={idOfProject} idOfPrototype={idOfPrototype} />;
  }

  return (
    <PageForSimulationDetails
      ancestors={createAncestorsOfVariant(project, prototype, {
        id: variant.id,
        label: labelOfVariant(variant),
      })}
      idOfProject={idOfProject}
      idOfPrototype={idOfPrototype}
      idOfSimulation={idOfSimulation}
      idOfVariant={idOfVariant}
    />
  );
};

const Route = createFileRoute(
  "/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant/simulations/$idOfSimulation/",
)({
  component: ComponentForRouteToDetailSimulation,
});

export { Route };
