import { IconAlertCircle } from "@tabler/icons-react";
import { useQuery } from "@tanstack/react-query";
import { type ReactNode, useId, useState } from "react";

import type { DtoOfProject } from "@/shared/api/generated/projects/commands";
import type { DtoOfPrototype } from "@/shared/api/generated/prototypes/commands";
import type {
  DtoOfLudiiAgentsForGame,
  DtoOfSimulation,
} from "@/shared/api/generated/simulations/commands";
import type { DtoOfVariant } from "@/shared/api/generated/variants/commands";

import { useCreateMutationOfSimulation } from "@/features/simulations/api/mutations-of-simulation";
import { queriesOfSimulation } from "@/features/simulations/api/queries-of-simulation";
import { EmptyStateForAgentDiscovery } from "@/features/simulations/components/empty-state-for-agent-discovery";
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
import { labelOfVariant } from "@/features/variants/utilities-of-variant";
import { AlertForError } from "@/shared/components/feedback/alert-for-error";
import { EmptyState } from "@/shared/components/feedback/empty-state";
import { Alert, AlertDescription } from "@/shared/components/ui/alert";
import { PageForEntityFormLayout } from "@/shared/forms/components/page-for-entity-form-layout";
import { useFormForEntity } from "@/shared/forms/use-form-for-entity";
import { getMessageOfError } from "@/shared/lib/errors";
import { EMPTY } from "@/shared/lib/utils";

const preventSubmitOfFormWithoutAgentDiscovery = async (): Promise<void> => Promise.resolve();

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
  nameOfGame: string;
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
  nameOfGame,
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
      getServerFieldError: () => null,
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
      <form.FormOfEntity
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
        subtitle={`Create a simulation for ${labelOfVariant(variant)}.`}
      >
        <FieldsOfFormOfSimulation
          agentConfigurations={agentConfigurations}
          errorOfAgentConfigurations={errorOfAgentConfigurations}
          form={form}
          idOfPlayerAssignments={idOfPlayerAssignments}
          nameOfGame={nameOfGame}
          onAgentSelected={handleAgentSelected}
          registeredAgentNames={registeredAgentNames}
          registeredNamesOfAgentsBeingInspected={registeredNamesOfAgentsBeingInspected}
        />
        <InformationAboutSimulationQueue />
      </form.FormOfEntity>
    </form.AppForm>
  );
};

interface PropsOfFormForAgentDiscoveryState {
  breadcrumbs: ReactNode;
  children: ReactNode;
  isBusy?: boolean;
  onCancel: () => Promise<unknown>;
  subtitle: string;
}

const FormForAgentDiscoveryState = ({
  breadcrumbs,
  children,
  isBusy = false,
  onCancel,
  subtitle,
}: PropsOfFormForAgentDiscoveryState) => (
  <PageForEntityFormLayout
    breadcrumbs={breadcrumbs}
    isBusy={isBusy}
    isSubmitDisabled
    isSubmitting={false}
    mode="create"
    namesOfEntity={DEFINITION_OF_SIMULATION.names}
    onCancel={onCancel}
    onSubmit={preventSubmitOfFormWithoutAgentDiscovery}
    subtitle={subtitle}
  >
    {children}
    <InformationAboutSimulationQueue />
  </PageForEntityFormLayout>
);

interface PropsOfFormOfSimulation {
  agentDiscovery: DtoOfLudiiAgentsForGame | undefined;
  errorOfAgentDiscovery: Error | null;
  idOfVariant: string;
  isAgentDiscoveryPending: boolean;
  onCancel: () => Promise<unknown>;
  onCreated: (idOfSimulation: string) => Promise<void>;
  project: DtoOfProject;
  prototype: DtoOfPrototype;
  variant: DtoOfVariant;
}

const FormOfSimulation = ({
  agentDiscovery,
  errorOfAgentDiscovery,
  idOfVariant,
  isAgentDiscoveryPending,
  onCancel,
  onCreated,
  project,
  prototype,
  variant,
}: PropsOfFormOfSimulation) => {
  const breadcrumbs = (
    <BreadcrumbsOfVariant
      current="Create simulation"
      project={project}
      prototype={prototype}
      variant={variant}
    />
  );
  const subtitle = `Create a simulation for ${labelOfVariant(variant)}.`;
  const registeredAgentNames = agentDiscovery?.registeredAgentNames ?? [];
  const hasCompatibleAgents = registeredAgentNames.length > EMPTY;

  if (isAgentDiscoveryPending) {
    return (
      <FormForAgentDiscoveryState
        breadcrumbs={breadcrumbs}
        isBusy
        onCancel={onCancel}
        subtitle={subtitle}
      >
        <EmptyStateForAgentDiscovery />
      </FormForAgentDiscoveryState>
    );
  }

  if (errorOfAgentDiscovery !== null) {
    return (
      <FormForAgentDiscoveryState breadcrumbs={breadcrumbs} onCancel={onCancel} subtitle={subtitle}>
        <AlertForError
          error={errorOfAgentDiscovery}
          fallbackDescription="The available agents could not be loaded. Check the Ludii runtime and try again."
          title="Agent discovery failed"
        />
      </FormForAgentDiscoveryState>
    );
  }

  if (!agentDiscovery || !hasCompatibleAgents) {
    return (
      <FormForAgentDiscoveryState breadcrumbs={breadcrumbs} onCancel={onCancel} subtitle={subtitle}>
        <EmptyState
          description="Ludii did not report any compatible agents for this game."
          icon={<IconAlertCircle />}
          title="No compatible agents"
          variant="danger"
        />
      </FormForAgentDiscoveryState>
    );
  }

  return (
    <FormForSimulation
      countOfPlayers={agentDiscovery.countOfPlayers}
      idOfVariant={idOfVariant}
      key={idOfVariant}
      nameOfGame={agentDiscovery.nameOfGame}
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
