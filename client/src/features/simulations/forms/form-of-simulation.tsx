import { IconAlertCircle } from "@tabler/icons-react";
import { useQuery, useSuspenseQuery } from "@tanstack/react-query";
import { type ReactNode, useId, useState } from "react";

import type { DtoOfProject } from "@/shared/api/generated/projects/commands";
import type { DtoOfPrototype } from "@/shared/api/generated/prototypes/commands";
import type { DtoOfSimulation } from "@/shared/api/generated/simulations/commands";
import type { DtoOfVariant } from "@/shared/api/generated/variants/commands";

import { useCreateMutationOfSimulation } from "@/features/simulations/api/mutations-of-simulation";
import { queriesOfSimulation } from "@/features/simulations/api/queries-of-simulation";
import { DEFINITION_OF_SIMULATION } from "@/features/simulations/definition-of-simulation";
import {
  FIELDS_OF_FORM_OF_SIMULATION,
  type FieldOfFormOfSimulation,
  FieldsOfFormOfSimulation,
} from "@/features/simulations/forms/fields-of-form-of-simulation";
import {
  SCHEMA_OF_FORM_OF_SIMULATION,
  type ValuesOfFormOfSimulation,
  createDefaultValuesOfFormOfSimulation,
  createRequestOfSimulation,
} from "@/features/simulations/forms/schema-of-form-of-simulation";
import { BreadcrumbsOfVariant } from "@/features/variants/navigation/breadcrumbs-of-variant";
import { EmptyState } from "@/shared/components/feedback/empty-state";
import { Page } from "@/shared/components/layout/page";
import { Alert, AlertDescription } from "@/shared/components/ui/alert";
import { Button } from "@/shared/components/ui/button";
import { toast } from "@/shared/components/ui/toast";
import { useFormForEntity } from "@/shared/forms/use-form-for-entity";
import { getMessageOfError } from "@/shared/lib/errors";
import { EMPTY } from "@/shared/lib/utils";

const InformationAboutSimulationQueue = () => (
  <Alert className="text-muted-foreground" role="note">
    <AlertDescription>
      The simulation is added to the global FIFO queue automatically.
    </AlertDescription>
  </Alert>
);

interface PropsOfFormForSimulation {
  countOfPlayers: number;
  idOfVariant: string;
  onCancel: () => Promise<unknown>;
  onCreated: (idOfSimulation: string) => Promise<void>;
  project: DtoOfProject;
  prototype: DtoOfPrototype;
  registeredAgentNames: readonly string[];
  variant: DtoOfVariant;
}

const FormForSimulation = ({
  countOfPlayers,
  idOfVariant,
  onCancel,
  onCreated,
  project,
  prototype,
  registeredAgentNames,
  variant,
}: PropsOfFormForSimulation) => {
  const idOfPlayerAssignments = useId();
  const mutation = useCreateMutationOfSimulation();
  const [registeredNamesByPlayer, setRegisteredNamesByPlayer] = useState<Record<number, string>>(
    {},
  );
  const registeredNamesOfSelectedAgents = [
    ...new Set(
      Object.values(registeredNamesByPlayer).filter(
        (registeredName) => registeredName.length > EMPTY,
      ),
    ),
  ].sort();
  const agentConfigurationsQuery = useQuery({
    ...queriesOfSimulation.configurationsOfAgentsForVariant(
      idOfVariant,
      registeredNamesOfSelectedAgents,
    ),
    enabled: registeredNamesOfSelectedAgents.length > EMPTY,
  });
  const agentConfigurations = agentConfigurationsQuery.data ?? [];
  const errorOfAgentConfigurations = agentConfigurationsQuery.isError
    ? getMessageOfError(agentConfigurationsQuery.error, "Agent configuration is unavailable.")
    : null;
  const registeredNamesOfAgentsBeingInspected = agentConfigurationsQuery.isPending
    ? registeredNamesOfSelectedAgents
    : [];
  const handleAgentSelected = (numberOfPlayer: number, registeredName: string): void => {
    setRegisteredNamesByPlayer((current) => ({ ...current, [numberOfPlayer]: registeredName }));
  };
  const form = useFormForEntity<ValuesOfFormOfSimulation, DtoOfSimulation, FieldOfFormOfSimulation>(
    {
      allowedFields: FIELDS_OF_FORM_OF_SIMULATION,
      defaultValues: createDefaultValuesOfFormOfSimulation(countOfPlayers),
      getNameOfRecord: (simulation) => simulation.name,
      mode: "create",
      namesOfEntity: DEFINITION_OF_SIMULATION.names,
      onSuccess: async (simulation) => {
        await onCreated(simulation.id);
      },
      submit: async (values) =>
        await mutation.mutateAsync(createRequestOfSimulation(idOfVariant, values)),
      validator: SCHEMA_OF_FORM_OF_SIMULATION,
    },
  );

  return (
    <form.AppForm>
      <form.PageForEntityForm
        breadcrumbs={
          <BreadcrumbsOfVariant
            current="Create simulation"
            project={project}
            prototype={prototype}
            variant={variant}
          />
        }
        mode="create"
        namesOfEntity={DEFINITION_OF_SIMULATION.names}
        onCancel={onCancel}
      >
        <FieldsOfFormOfSimulation
          agentConfigurations={agentConfigurations}
          errorOfAgentConfigurations={errorOfAgentConfigurations}
          form={form}
          idOfPlayerAssignments={idOfPlayerAssignments}
          onAgentSelected={handleAgentSelected}
          registeredAgentNames={registeredAgentNames}
          registeredNamesOfAgentsBeingInspected={registeredNamesOfAgentsBeingInspected}
        />
        <InformationAboutSimulationQueue />
      </form.PageForEntityForm>
    </form.AppForm>
  );
};

interface PropsOfPageForUnavailableAgents {
  breadcrumbs: ReactNode;
  onCancel: () => Promise<unknown>;
}

const PageForUnavailableAgents = ({ breadcrumbs, onCancel }: PropsOfPageForUnavailableAgents) => {
  const handleCancel = (): void => {
    onCancel().catch((error: unknown) => {
      toast.add({
        description: getMessageOfError(error, "The page could not be closed. Please try again."),
        title: "Navigation failed",
        type: "error",
      });
    });
  };

  return (
    <Page
      actions={
        <Button onClick={handleCancel} type="button" variant="outline">
          Back to variant
        </Button>
      }
      breadcrumbs={breadcrumbs}
      title="Create simulation"
    >
      <EmptyState
        description="Ludii did not report any compatible agents for this game."
        icon={<IconAlertCircle />}
        title="No compatible agents"
        variant="danger"
      />
    </Page>
  );
};

interface PropsOfFormOfSimulation {
  idOfVariant: string;
  onCancel: () => Promise<unknown>;
  onCreated: (idOfSimulation: string) => Promise<void>;
  project: DtoOfProject;
  prototype: DtoOfPrototype;
  variant: DtoOfVariant;
}

const FormOfSimulation = ({
  idOfVariant,
  onCancel,
  onCreated,
  project,
  prototype,
  variant,
}: PropsOfFormOfSimulation) => {
  const { data: agentDiscovery } = useSuspenseQuery(
    queriesOfSimulation.agentsForVariant(idOfVariant),
  );
  const breadcrumbs = (
    <BreadcrumbsOfVariant
      current="Create simulation"
      project={project}
      prototype={prototype}
      variant={variant}
    />
  );
  const { registeredAgentNames } = agentDiscovery;

  if (registeredAgentNames.length === EMPTY) {
    return <PageForUnavailableAgents breadcrumbs={breadcrumbs} onCancel={onCancel} />;
  }

  return (
    <FormForSimulation
      countOfPlayers={agentDiscovery.countOfPlayers}
      idOfVariant={idOfVariant}
      key={idOfVariant}
      onCancel={onCancel}
      onCreated={onCreated}
      project={project}
      prototype={prototype}
      registeredAgentNames={registeredAgentNames}
      variant={variant}
    />
  );
};

export { FormOfSimulation };
