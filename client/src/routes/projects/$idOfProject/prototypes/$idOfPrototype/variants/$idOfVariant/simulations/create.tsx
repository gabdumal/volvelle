import {
  type ErrorComponentProps,
  createFileRoute,
  useLoaderData,
  useNavigate,
  useRouter,
} from "@tanstack/react-router";

import { isAgentDiscoveryErrorOfSimulation } from "@/features/simulations/api/api-of-simulation";
import { queriesOfSimulation } from "@/features/simulations/api/queries-of-simulation";
import { PageForUnavailableAgents } from "@/features/simulations/components/page-for-unavailable-agents";
import { FormOfSimulation } from "@/features/simulations/forms/form-of-simulation";
import { PageForNotFoundVariant } from "@/features/variants/components/page-for-not-found-variant";
import { useContextOfVariant } from "@/features/variants/hooks/use-context-of-variant";
import { BreadcrumbsOfVariant } from "@/features/variants/navigation/breadcrumbs-of-variant";
import { Route as RouteOfVariant } from "@/routes/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant/route";
import { EmptyStateForDataLoadingError } from "@/shared/components/feedback/loading/empty-state-for-data-loading-error";
import { PageWithCenteredContent } from "@/shared/components/layout/page-with-centered-content";
import { EMPTY } from "@/shared/lib/utils";
import { loadQueryOfRoute } from "@/shared/router/loading-of-resource";
import { applyStateOfDevelopmentRouteForNavigation } from "@/shared/router/state-of-development-route";

const ID_OF_ROUTE_FOR_SIMULATION_CREATION =
  "/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant/simulations/create" as const;

const ComponentForErrorOnRouteToCreateSimulation = ({ error }: ErrorComponentProps) => {
  const router = useRouter();
  const isAgentDiscoveryError = isAgentDiscoveryErrorOfSimulation(error);

  return (
    <PageWithCenteredContent>
      <div>
        <EmptyStateForDataLoadingError
          description={
            isAgentDiscoveryError
              ? "The compatible agents could not be loaded. Check the Ludii runtime and try again."
              : "The simulation creation page could not be loaded. Check the application status and try again."
          }
          onRetry={async () => {
            await router.invalidate();
          }}
          title={
            isAgentDiscoveryError ? "Agent discovery failed" : "Simulation creation unavailable"
          }
        />
      </div>
    </PageWithCenteredContent>
  );
};

const ComponentForRouteToCreateSimulation = () => {
  const { idOfProject, idOfPrototype, idOfVariant } = RouteOfVariant.useParams();
  const agentDiscovery = useLoaderData({ from: ID_OF_ROUTE_FOR_SIMULATION_CREATION });
  const navigate = useNavigate();
  const { project, prototype, variant } = useContextOfVariant({
    idOfProject,
    idOfPrototype,
    idOfVariant,
  });

  if (typeof variant === "undefined") {
    return <PageForNotFoundVariant idOfProject={idOfProject} idOfPrototype={idOfPrototype} />;
  }

  if (agentDiscovery === null) {
    return null;
  }

  const handleCancel = async (): Promise<void> => {
    await navigate({
      params: { idOfProject, idOfPrototype, idOfVariant },
      to: "/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant",
    });
  };

  if (agentDiscovery.registeredAgentNames.length === EMPTY) {
    return (
      <PageForUnavailableAgents
        breadcrumbs={
          <BreadcrumbsOfVariant
            current="Create simulation"
            project={project}
            prototype={prototype}
            variant={variant}
          />
        }
        onCancel={handleCancel}
      />
    );
  }

  const handleCreated = async (idOfSimulation: string): Promise<void> => {
    await navigate({
      params: { idOfProject, idOfPrototype, idOfSimulation, idOfVariant },
      to: "/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant/simulations/$idOfSimulation",
    });
  };

  return (
    <FormOfSimulation
      countOfPlayers={agentDiscovery.countOfPlayers}
      idOfVariant={idOfVariant}
      key={idOfVariant}
      onCancel={handleCancel}
      onCreated={handleCreated}
      project={project}
      prototype={prototype}
      registeredAgentNames={agentDiscovery.registeredAgentNames}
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

    return await loadQueryOfRoute({
      optionsOfQuery: queriesOfSimulation.agentsForVariant(params.idOfVariant),
      queryClient: context.queryClient,
    });
  },
});

export { Route };
