import { createFileRoute } from "@tanstack/react-router";

import { createAncestorsOfVariant } from "@/app/composition/ancestors-of-resource-hierarchy";
import { useVariantRouteContext } from "@/app/composition/use-variant-route-context";
import { queriesOfSimulation } from "@/features/simulations/data-access/queries-of-simulation";
import { SectionOfSimulationsForVariant } from "@/features/simulations/views/section-of-simulations-for-variant";
import { PageForVariantDetails } from "@/features/variants/pages/page-for-variant-details";
import { NotFoundVariantState } from "@/features/variants/views/states/not-found-variant-state";
import { Route as RouteOfVariant } from "@/routes/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant/route";
import { PageWithCenteredContent } from "@/shared/components/layout/page-with-centered-content";
import { startQueryWithDevelopmentState } from "@/shared/router/loading-of-entity-with-development-state";

const ComponentForRouteToDetailVariant = () => {
  const { idOfProject, idOfPrototype, idOfVariant } = RouteOfVariant.useParams();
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
    <PageForVariantDetails
      ancestors={createAncestorsOfVariant(project, prototype)}
      idOfProject={idOfProject}
      variant={variant}
    >
      <SectionOfSimulationsForVariant
        idOfProject={project.id}
        idOfPrototype={prototype.id}
        idOfVariant={variant.id}
      />
    </PageForVariantDetails>
  );
};

const Route = createFileRoute(
  "/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant/",
)({
  component: ComponentForRouteToDetailVariant,
  loader: async ({ abortController, context, params, preload }) => {
    await startQueryWithDevelopmentState({
      abortController,
      idOfRoute: "/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant",
      optionsOfQuery: queriesOfSimulation.listOfVariant(params.idOfVariant),
      preload,
      queryClient: context.queryClient,
    });
    return null;
  },
  loaderDeps: () => ({}),
});

export { Route };
