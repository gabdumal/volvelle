import { IconRobotOff } from "@tabler/icons-react";
import {
  type ErrorComponentProps,
  Link,
  createFileRoute,
  useLoaderData,
  useNavigate,
  useRouter,
} from "@tanstack/react-router";
import { useState } from "react";

import type { ResponseOfSimulationCreation } from "@/shared/api/generated/simulations/commands";

import { isRegisteredAgentStrategyDiscoveryErrorOfSimulation } from "@/features/simulations/data-access/api-of-simulation";
import { useCreateMutationOfSimulation } from "@/features/simulations/data-access/mutations-of-simulation";
import { queriesOfSimulation } from "@/features/simulations/data-access/queries-of-simulation";
import {
  type ValuesOfFormOfSimulation,
  createDefaultValuesOfFormOfSimulation,
  createRequestOfSimulation,
} from "@/features/simulations/forms/schemas/schema-of-form-of-simulation";
import { labelOfVariant } from "@/features/variants/model/utilities-of-variant";
import { StateOfMissingVariant } from "@/routes/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant/-shared/state-of-missing-variant";
import { useVariantRouteContext } from "@/routes/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant/-shared/use-variant-route-context";
import { Route as RouteOfVariant } from "@/routes/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant/route";
import { FormOfSimulation } from "@/routes/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant/simulations/-shared/form-of-simulation";
import { createAncestorsOfVariant } from "@/routes/projects/-shared/ancestors-of-resource-hierarchy";
import { Feedback } from "@/shared/components/feedback/feedback";
import { StateOfDataLoadingError } from "@/shared/components/feedback/states/state-of-data-loading-error";
import { ContainerOfPills } from "@/shared/components/layout/container-of-pills";
import { Page } from "@/shared/components/layout/page";
import {
  type AncestorOfResource,
  BreadcrumbsOfResource,
} from "@/shared/components/resources/breadcrumbs-of-resource";
import { Button } from "@/shared/components/ui/button";
import { EMPTY } from "@/shared/lib/utils";

const StateOfUnavailableRegisteredAgentStrategies = () => (
  <div>
    <Feedback
      assertive={false}
      border="simple"
      description="Ludii did not report any compatible registered strategies for this variant."
      headingLevel="h2"
      icon={<IconRobotOff aria-hidden="true" />}
      title="No compatible strategies"
      tone="destructive"
    />
  </div>
);

interface PropsOfPageToCreateSimulation {
  ancestors: readonly AncestorOfResource[];
  countOfPlayers: number;
  idOfProject: string;
  idOfPrototype: string;
  idOfVariant: string;
  registeredAgentStrategyNames: readonly string[];
}

const PageToCreateSimulation = ({
  ancestors,
  countOfPlayers,
  idOfProject,
  idOfPrototype,
  idOfVariant,
  registeredAgentStrategyNames,
}: PropsOfPageToCreateSimulation) => {
  const mutation = useCreateMutationOfSimulation();
  const [errorOfNavigation, setErrorOfNavigation] = useState<unknown>(null);
  const navigate = useNavigate({
    from: "/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant/simulations/create",
  });
  const areRegisteredAgentStrategiesUnavailable = registeredAgentStrategyNames.length === EMPTY;

  const submit = async (values: ValuesOfFormOfSimulation) =>
    await mutation.mutateAsync(createRequestOfSimulation(idOfVariant, values));

  const navigateToVariantDetails = async (): Promise<void> => {
    await navigate({
      params: { idOfProject, idOfPrototype, idOfVariant },
      search: (previous) => ({ ...previous, tab: "variants" }),
      to: "/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant",
    });
  };

  const handleBackToVariant = (): void => {
    setErrorOfNavigation(null);
    navigateToVariantDetails().catch(setErrorOfNavigation);
  };

  const handleSuccess = async (simulation: ResponseOfSimulationCreation): Promise<void> => {
    await navigate({
      params: {
        idOfProject,
        idOfPrototype,
        idOfSimulation: simulation.id,
        idOfVariant,
      },
      search: (previous) => ({ ...previous, tab: "variants" }),
      to: "/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant/simulations/$idOfSimulation",
    });
  };

  return (
    <Page
      breadcrumbs={<BreadcrumbsOfResource ancestors={ancestors} current="Create simulation" />}
      title="Create simulation"
      width="limited"
    >
      {areRegisteredAgentStrategiesUnavailable ? (
        <>
          <StateOfUnavailableRegisteredAgentStrategies />

          {errorOfNavigation === null ? null : (
            <Feedback
              assertive
              border="simple"
              description="The variant page could not be opened. Retry the navigation or use the breadcrumb to return to the variant."
              error={errorOfNavigation}
              headingLevel="h2"
              title="Navigation failed"
              tone="destructive"
            />
          )}

          <ContainerOfPills className="justify-end">
            <Button onClick={handleBackToVariant} type="button" variant="outline">
              Cancel
            </Button>
          </ContainerOfPills>
        </>
      ) : (
        <FormOfSimulation
          defaultValues={createDefaultValuesOfFormOfSimulation(countOfPlayers)}
          mode="create"
          onCancel={navigateToVariantDetails}
          onSuccess={handleSuccess}
          registeredAgentStrategyNames={registeredAgentStrategyNames}
          submit={submit}
        />
      )}
    </Page>
  );
};

const ID_OF_ROUTE_FOR_SIMULATION_CREATION =
  "/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant/simulations/create" as const;

const ErrorStateForRouteToCreateSimulation = ({ error }: ErrorComponentProps) => {
  const router = useRouter();
  const { idOfProject, idOfPrototype, idOfVariant } = RouteOfVariant.useParams();
  const isRegisteredAgentStrategyDiscoveryError =
    isRegisteredAgentStrategyDiscoveryErrorOfSimulation(error);

  return (
    <Page contentLayout="centered">
      <StateOfDataLoadingError
        description={
          isRegisteredAgentStrategyDiscoveryError
            ? "The compatible registered strategies could not be loaded. Check the Ludii runtime and try again."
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
        title={
          isRegisteredAgentStrategyDiscoveryError
            ? "Registered strategy discovery failed"
            : "Simulation creation unavailable"
        }
      />
    </Page>
  );
};

const ViewToCreateSimulation = () => {
  const { idOfProject, idOfPrototype, idOfVariant } = RouteOfVariant.useParams();
  const requirementsForSimulationCreation = useLoaderData({
    from: ID_OF_ROUTE_FOR_SIMULATION_CREATION,
  });
  const { project, prototype, variant } = useVariantRouteContext({
    idOfProject,
    idOfPrototype,
    idOfVariant,
  });

  if (typeof variant === "undefined") {
    return (
      <Page contentLayout="centered">
        <StateOfMissingVariant idOfProject={idOfProject} idOfPrototype={idOfPrototype} />
      </Page>
    );
  }

  const ancestors = createAncestorsOfVariant(project, prototype, {
    id: variant.id,
    label: labelOfVariant(variant),
  });

  return (
    <PageToCreateSimulation
      ancestors={ancestors}
      countOfPlayers={requirementsForSimulationCreation.countOfPlayers}
      idOfProject={idOfProject}
      idOfPrototype={idOfPrototype}
      idOfVariant={idOfVariant}
      key={idOfVariant}
      registeredAgentStrategyNames={requirementsForSimulationCreation.registeredAgentStrategyNames}
    />
  );
};

const Route = createFileRoute(
  "/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant/simulations/create",
)({
  component: ViewToCreateSimulation,
  errorComponent: ErrorStateForRouteToCreateSimulation,
  loader: async ({ context, params }) =>
    await context.queryClient.query(
      queriesOfSimulation.requirementsForSimulationCreation(params.idOfVariant),
    ),
});

export { Route };
