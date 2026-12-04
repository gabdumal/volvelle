import { useNavigate } from "@tanstack/react-router";

import type { DtoOfSimulation } from "@/shared/api/generated/simulations/commands";

import { useCreateMutationOfSimulation } from "@/features/simulations/data-access/mutations-of-simulation";
import { FormOfSimulation } from "@/features/simulations/forms/form-of-simulation";
import {
  type ValuesOfFormOfSimulation,
  createDefaultValuesOfFormOfSimulation,
  createRequestOfSimulation,
} from "@/features/simulations/forms/schemas/schema-of-form-of-simulation";
import { UnavailableAgentsState } from "@/features/simulations/views/states/unavailable-agents-state";
import { addErrorNotification } from "@/shared/components/feedback/notifications/add-notification";
import { Page } from "@/shared/components/layout/page";
import {
  type AncestorOfResource,
  BreadcrumbsOfResource,
} from "@/shared/components/resources/breadcrumbs-of-resource";
import { Button } from "@/shared/components/ui/button";
import { getMessageOfError } from "@/shared/lib/errors";
import { EMPTY } from "@/shared/lib/utils";

interface PropsOfPageForSimulationCreation {
  ancestors: readonly AncestorOfResource[];
  countOfPlayers: number;
  idOfProject: string;
  idOfPrototype: string;
  idOfVariant: string;
  registeredAgentNames: readonly string[];
}

const PageForSimulationCreation = ({
  ancestors,
  countOfPlayers,
  idOfProject,
  idOfPrototype,
  idOfVariant,
  registeredAgentNames,
}: PropsOfPageForSimulationCreation) => {
  const mutation = useCreateMutationOfSimulation();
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
    navigateToVariantDetails().catch((error: unknown) => {
      addErrorNotification({
        description: getMessageOfError(error, "The page could not be opened. Please try again."),
        title: "Navigation failed",
      });
    });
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
      {...(areAgentsUnavailable
        ? {
            actions: (
              <Button onClick={handleBackToVariant} type="button" variant="outline">
                Back to variant
              </Button>
            ),
          }
        : {})}
      breadcrumbs={<BreadcrumbsOfResource ancestors={ancestors} current="Create simulation" />}
      title="Create simulation"
    >
      {areAgentsUnavailable ? (
        <UnavailableAgentsState />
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

export { PageForSimulationCreation };
export type { PropsOfPageForSimulationCreation };
