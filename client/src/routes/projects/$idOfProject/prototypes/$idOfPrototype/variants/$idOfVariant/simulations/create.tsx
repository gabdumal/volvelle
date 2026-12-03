import { createFileRoute, useNavigate, useRouter } from "@tanstack/react-router";

import { queriesOfSimulation } from "@/features/simulations/api/queries-of-simulation";
import { FormOfSimulation } from "@/features/simulations/forms/form-of-simulation";
import { PageForNotFoundVariant } from "@/features/variants/components/page-for-not-found-variant";
import { useContextOfVariant } from "@/features/variants/hooks/use-context-of-variant";
import { Route as RouteOfVariant } from "@/routes/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant/route";
import { EmptyStateForDataLoadingError } from "@/shared/components/feedback/loading/empty-state-for-data-loading-error";
import { PageWithCenteredContent } from "@/shared/components/layout/page-with-centered-content";
import { loadQueryOfRoute } from "@/shared/router/loading-of-resource";
import { applyStateOfDevelopmentRouteForNavigation } from "@/shared/router/state-of-development-route";

const ID_OF_ROUTE_FOR_SIMULATION_CREATION =
  "/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant/simulations/create" as const;

const ComponentForErrorOnRouteToCreateSimulation = () => {
  const router = useRouter();

  return (
    <PageWithCenteredContent>
      <div>
        <EmptyStateForDataLoadingError
          description="The compatible agents could not be loaded. Check the Ludii runtime and try again."
          onRetry={async () => {
            await router.invalidate();
          }}
          title="Agent discovery failed"
        />
      </div>
    </PageWithCenteredContent>
  );
};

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
    <FormOfSimulation
      idOfVariant={idOfVariant}
      onCancel={handleCancel}
      onCreated={handleCreated}
      project={project}
      prototype={prototype}
      variant={variant}
    />
  );
};

const Route = createFileRoute(
  "/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant/simulations/create",
)({
  component: ComponentForRouteToCreateSimulation,
  errorComponent: ComponentForErrorOnRouteToCreateSimulation,
  loader: async ({ abortController, context, params, preload }) => {
    const wasDevelopmentPendingCancelled = await applyStateOfDevelopmentRouteForNavigation({
      abortController,
      idOfRoute: ID_OF_ROUTE_FOR_SIMULATION_CREATION,
      preload,
    });

    if (wasDevelopmentPendingCancelled) {
      return null;
    }

    await loadQueryOfRoute({
      optionsOfQuery: queriesOfSimulation.agentsForVariant(params.idOfVariant),
      queryClient: context.queryClient,
    });

    return null;
  },
});

export { Route };
