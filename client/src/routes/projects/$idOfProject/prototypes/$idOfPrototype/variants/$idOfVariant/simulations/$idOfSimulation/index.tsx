import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";

import { createAncestorsOfVariant } from "@/app/composition/ancestors-of-resource-hierarchy";
import { useVariantRouteContext } from "@/app/composition/use-variant-route-context";
import { queriesOfSimulation } from "@/features/simulations/data-access/queries-of-simulation";
import { PageForSimulationDetails } from "@/features/simulations/pages/page-for-simulation-details";
import { labelOfVariant } from "@/features/variants/model/utilities-of-variant";
import { NotFoundVariantState } from "@/features/variants/views/states/not-found-variant-state";
import { Route as RouteOfVariant } from "@/routes/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant/route";
import { Route as RouteOfSimulation } from "@/routes/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant/simulations/$idOfSimulation/route";
import { PageWithCenteredContent } from "@/shared/components/layout/page-with-centered-content";
import { startQueryWithDevelopmentState } from "@/shared/router/loading-of-entity-with-development-state";

const ComponentForRouteToDetailSimulation = () => {
  const { idOfProject, idOfPrototype, idOfVariant } = RouteOfVariant.useParams();
  const { idOfSimulation } = RouteOfSimulation.useParams();
  const { data: simulation } = useSuspenseQuery(queriesOfSimulation.detail(idOfSimulation));
  const { project, prototype, variant } = useVariantRouteContext({
    idOfProject,
    idOfPrototype,
    idOfVariant,
  });

  if (typeof variant === "undefined") {
    return (
      <PageWithCenteredContent>
        <NotFoundVariantState idOfProject={idOfProject} idOfPrototype={idOfPrototype} />
      </PageWithCenteredContent>
    );
  }

  return (
    <PageForSimulationDetails
      ancestors={createAncestorsOfVariant(project, prototype, {
        id: variant.id,
        label: labelOfVariant(variant),
      })}
      idOfProject={idOfProject}
      idOfPrototype={idOfPrototype}
      simulation={simulation}
    />
  );
};

const Route = createFileRoute(
  "/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant/simulations/$idOfSimulation/",
)({
  component: ComponentForRouteToDetailSimulation,
  loader: async ({ abortController, context, params, preload }) => {
    // Simulation metadata is required to render the page; summary and trial history are not.
    // Start those section queries without delaying the page shell.
    await Promise.all([
      startQueryWithDevelopmentState({
        abortController,
        idOfRoute:
          "/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant/simulations/$idOfSimulation",
        optionsOfQuery: queriesOfSimulation.summary(params.idOfSimulation),
        preload,
        queryClient: context.queryClient,
      }),
      startQueryWithDevelopmentState({
        abortController,
        idOfRoute:
          "/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant/simulations/$idOfSimulation",
        optionsOfQuery: queriesOfSimulation.trials(params.idOfSimulation),
        preload,
        queryClient: context.queryClient,
      }),
    ]);
    return null;
  },
  loaderDeps: () => ({}),
});

export { Route };
