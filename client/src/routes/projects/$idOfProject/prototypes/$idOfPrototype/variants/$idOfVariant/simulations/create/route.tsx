import { IconAlertCircle } from "@tabler/icons-react";
import {
  type ErrorComponentProps,
  Link,
  createFileRoute,
  useLoaderData,
  useNavigate,
  useRouter,
} from "@tanstack/react-router";
import { useState } from "react";

import type { DtoOfSimulation } from "@/shared/api/generated/simulations/commands";

import { isAgentDiscoveryErrorOfSimulation } from "@/features/simulations/data-access/api-of-simulation";
import { useCreateMutationOfSimulation } from "@/features/simulations/data-access/mutations-of-simulation";
import { queriesOfSimulation } from "@/features/simulations/data-access/queries-of-simulation";
import {
  type ValuesOfFormOfSimulation,
  createDefaultValuesOfFormOfSimulation,
  createRequestOfSimulation,
} from "@/features/simulations/forms/schemas/schema-of-form-of-simulation";
import { labelOfVariant } from "@/features/variants/model/utilities-of-variant";
import { NotFoundVariantState } from "@/routes/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant/-shared/not-found-variant-state";
import { useVariantRouteContext } from "@/routes/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant/-shared/use-variant-route-context";
import { Route as RouteOfVariant } from "@/routes/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant/route";
import { FormOfSimulation } from "@/routes/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant/simulations/create/-components/form-of-simulation";
import { createAncestorsOfVariant } from "@/routes/projects/-shared/ancestors-of-resource-hierarchy";
import { EmptyState } from "@/shared/components/feedback/empty-state";
import { ErrorAlert } from "@/shared/components/feedback/error-alert";
import { DataLoadingErrorState } from "@/shared/components/feedback/states/data-loading-error-state";
import { DataRefreshWarning } from "@/shared/components/feedback/states/data-refresh-warning";
import { ContainerOfButtons } from "@/shared/components/layout/container-of-buttons";
import { Page } from "@/shared/components/layout/page";
import { PageWithCenteredContent } from "@/shared/components/layout/page-with-centered-content";
import {
  type AncestorOfResource,
  BreadcrumbsOfResource,
} from "@/shared/components/resources/breadcrumbs-of-resource";
import { Button } from "@/shared/components/ui/button";
import { EMPTY } from "@/shared/lib/utils";
import { loadQueryWithDevelopmentState } from "@/shared/router/loading-of-entity-with-development-state";

const UnavailableAgentsState = () => (
  <EmptyState
    appearance="plain"
    description="Ludii did not report any compatible agents for this game."
    icon={<IconAlertCircle />}
    title="No compatible agents"
    tone="danger"
  />
);

interface PropsOfPageForSimulationCreation {
  ancestors: readonly AncestorOfResource[];
  countOfPlayers: number;
  idOfProject: string;
  idOfPrototype: string;
  idOfVariant: string;
  onRetryContext: () => Promise<void>;
  refreshErrorOfContext: Error | null;
  registeredAgentNames: readonly string[];
}

const PageForSimulationCreation = ({
  ancestors,
  countOfPlayers,
  idOfProject,
  idOfPrototype,
  idOfVariant,
  onRetryContext,
  refreshErrorOfContext,
  registeredAgentNames,
}: PropsOfPageForSimulationCreation) => {
  const mutation = useCreateMutationOfSimulation();
  const [errorOfNavigation, setErrorOfNavigation] = useState<unknown>(null);
  const navigate = useNavigate({
    from: "/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant/simulations/create",
  });
  const areAgentsUnavailable = registeredAgentNames.length === EMPTY;

  const submit = async (values: ValuesOfFormOfSimulation) =>
    await mutation.mutateAsync(createRequestOfSimulation(idOfVariant, values));

  const navigateToVariantDetails = async (): Promise<void> => {
    await navigate({
      params: { idOfProject, idOfPrototype, idOfVariant },
      to: "/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant",
    });
  };

  const handleBackToVariant = (): void => {
    setErrorOfNavigation(null);
    navigateToVariantDetails().catch(setErrorOfNavigation);
  };

  const handleSuccess = async (simulation: DtoOfSimulation): Promise<void> => {
    await navigate({
      params: {
        idOfProject,
        idOfPrototype,
        idOfSimulation: simulation.id,
        idOfVariant,
      },
      to: "/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant/simulations/$idOfSimulation",
    });
  };

  return (
    <Page
      breadcrumbs={<BreadcrumbsOfResource ancestors={ancestors} current="Create simulation" />}
      title="Create simulation"
    >
      {refreshErrorOfContext === null ? null : (
        <DataRefreshWarning
          description="The latest project, prototype, or variant catalogue information could not be loaded. Previously loaded information remains available and may be out of date."
          error={refreshErrorOfContext}
          headingLevel="h2"
          onRetry={onRetryContext}
        />
      )}
      {areAgentsUnavailable ? (
        <div className="flex grow flex-col gap-7">
          <UnavailableAgentsState />
          {errorOfNavigation === null ? null : (
            <ErrorAlert
              description="The variant page could not be opened. Retry the navigation or use the breadcrumb to return to the variant."
              error={errorOfNavigation}
              headingLevel="h2"
              title="Navigation failed"
            />
          )}
          <ContainerOfButtons className="justify-end">
            <Button onClick={handleBackToVariant} type="button" variant="outline">
              Cancel
            </Button>
          </ContainerOfButtons>
        </div>
      ) : (
        <FormOfSimulation
          defaultValues={createDefaultValuesOfFormOfSimulation(countOfPlayers)}
          idOfVariant={idOfVariant}
          onCancel={navigateToVariantDetails}
          onSuccess={handleSuccess}
          registeredAgentNames={registeredAgentNames}
          submit={submit}
        />
      )}
    </Page>
  );
};

const ID_OF_ROUTE_FOR_SIMULATION_CREATION =
  "/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant/simulations/create" as const;

const ComponentForErrorOnRouteToCreateSimulation = ({ error }: ErrorComponentProps) => {
  const router = useRouter();
  const { idOfProject, idOfPrototype, idOfVariant } = RouteOfVariant.useParams();
  const isAgentDiscoveryError = isAgentDiscoveryErrorOfSimulation(error);

  return (
    <PageWithCenteredContent>
      <DataLoadingErrorState
        description={
          isAgentDiscoveryError
            ? "The compatible agents could not be loaded. Check the Ludii runtime and try again."
            : "The simulation creation page could not be loaded. Check the application status and try again."
        }
        error={error}
        onRetry={async () => {
          await router.invalidate();
        }}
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
        title={isAgentDiscoveryError ? "Agent discovery failed" : "Simulation creation unavailable"}
      />
    </PageWithCenteredContent>
  );
};

const ComponentForRouteToCreateSimulation = () => {
  const { idOfProject, idOfPrototype, idOfVariant } = RouteOfVariant.useParams();
  const agentDiscovery = useLoaderData({ from: ID_OF_ROUTE_FOR_SIMULATION_CREATION });
  const { project, prototype, refreshErrorOfContext, retryContext, variant } =
    useVariantRouteContext({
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

  if (agentDiscovery === null) {
    return null;
  }

  const ancestors = createAncestorsOfVariant(project, prototype, {
    id: variant.id,
    label: labelOfVariant(variant),
  });

  return (
    <PageForSimulationCreation
      ancestors={ancestors}
      countOfPlayers={agentDiscovery.countOfPlayers}
      idOfProject={idOfProject}
      idOfPrototype={idOfPrototype}
      idOfVariant={idOfVariant}
      key={idOfVariant}
      onRetryContext={retryContext}
      refreshErrorOfContext={refreshErrorOfContext}
      registeredAgentNames={agentDiscovery.registeredAgentNames}
    />
  );
};

const Route = createFileRoute(
  "/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant/simulations/create",
)({
  component: ComponentForRouteToCreateSimulation,
  errorComponent: ComponentForErrorOnRouteToCreateSimulation,
  loader: async ({ abortController, context, params, preload }) =>
    await loadQueryWithDevelopmentState({
      abortController,
      idOfRoute: ID_OF_ROUTE_FOR_SIMULATION_CREATION,
      optionsOfQuery: queriesOfSimulation.agentsForVariant(params.idOfVariant),
      preload,
      queryClient: context.queryClient,
    }),
});

export { Route };
