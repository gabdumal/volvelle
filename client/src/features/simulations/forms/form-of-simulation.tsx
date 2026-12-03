import { useQuery } from "@tanstack/react-query";
import { type ReactNode, type SubmitEvent, useId, useState } from "react";

import type { DtoOfProject } from "@/shared/api/generated/projects/commands";
import type { DtoOfPrototype } from "@/shared/api/generated/prototypes/commands";
import type { DtoOfLudiiAgentsForGame } from "@/shared/api/generated/simulations/commands";
import type { DtoOfVariant } from "@/shared/api/generated/variants/commands";

import { isAgentDiscoveryErrorOfSimulation } from "@/features/simulations/api/api-of-simulation";
import { useCreateMutationOfSimulation } from "@/features/simulations/api/mutations-of-simulation";
import { queriesOfSimulation } from "@/features/simulations/api/queries-of-simulation";
import { EmptyStateForAgentDiscovery } from "@/features/simulations/components/empty-state-for-agent-discovery";
import { FieldsOfFormOfSimulation } from "@/features/simulations/forms/fields-of-form-of-simulation";
import {
  SCHEMA_OF_FORM_OF_SIMULATION,
  createDefaultValuesOfFormOfSimulation,
  createRequestOfSimulation,
} from "@/features/simulations/forms/schema-of-form-of-simulation";
import { PageForSimulationCreation } from "@/features/simulations/page-for-simulation-creation";
import { Alert, AlertDescription, AlertTitle } from "@/shared/components/ui/alert";
import { FieldGroup } from "@/shared/components/ui/field";
import { toast } from "@/shared/components/ui/toast";
import { ActionsOfForm } from "@/shared/forms/components/actions-of-form";
import { FormSubmissionStatus } from "@/shared/forms/components/form-submission-status";
import { handleSubmitOfForm } from "@/shared/forms/handle-submit-of-form";
import { useAppForm } from "@/shared/forms/hooks-of-app-form";
import { getMessageOfError } from "@/shared/lib/errors";
import { EMPTY } from "@/shared/lib/utils";

const AlertForCompatibilityNotes = ({ notes }: { notes: string[] }): ReactNode => (
  <Alert>
    <AlertTitle>Game compatibility notes</AlertTitle>
    <AlertDescription>
      <ul className="list-disc pl-5">
        {notes.map((note) => (
          <li key={note}>{note}</li>
        ))}
      </ul>
    </AlertDescription>
  </Alert>
);

const preventSubmitOfFormWithoutAgentDiscovery = (event: SubmitEvent<HTMLFormElement>): void => {
  event.preventDefault();
};

interface PropsOfFormForSimulation {
  countOfPlayers: number;
  gameRandomnessSeedability: string;
  gameRandomnessSeedabilityDetails: string;
  idOfForm: string;
  idOfVariant: string;
  nameOfGame: string;
  notes: string[];
  onCancel: () => Promise<unknown>;
  onCreated: (idOfSimulation: string) => Promise<void>;
  project: DtoOfProject;
  prototype: DtoOfPrototype;
  registeredAgentNames: readonly string[];
  variant: DtoOfVariant;
}

const FormForSimulation = ({
  countOfPlayers,
  gameRandomnessSeedability,
  gameRandomnessSeedabilityDetails,
  idOfForm,
  idOfVariant,
  nameOfGame,
  notes,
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
  const form = useAppForm({
    defaultValues: createDefaultValuesOfFormOfSimulation(countOfPlayers),
    onSubmit: async ({ value }) => {
      const simulation = await mutation.mutateAsync(createRequestOfSimulation(idOfVariant, value));

      try {
        await onCreated(simulation.id);
      } catch (error: unknown) {
        toast.add({
          description: getMessageOfError(
            error,
            "The simulation was created but its page could not be opened.",
          ),
          title: "Navigation failed",
          type: "error",
        });
      }
    },
    validators: { onSubmit: SCHEMA_OF_FORM_OF_SIMULATION },
  });

  const handleSubmit = (event: SubmitEvent<HTMLFormElement>): void => {
    handleSubmitOfForm({
      event,
      submit: async () => {
        await form.handleSubmit();
      },
    }).catch(() => null);
  };

  return (
    <form.AppForm>
      <form.Subscribe selector={(state) => state.isSubmitting}>
        {(isSubmitting) => {
          const isFormBusy = isSubmitting || mutation.isPending;

          return (
            <PageForSimulationCreation
              idOfForm={idOfForm}
              isSubmitDisabled={mutation.isPending}
              isSubmitting={isFormBusy}
              project={project}
              prototype={prototype}
              variant={variant}
            >
              <form
                aria-busy={isFormBusy}
                className="flex flex-col gap-4"
                id={idOfForm}
                onSubmit={handleSubmit}
              >
                <FieldGroup>
                  <FieldsOfFormOfSimulation
                    agentConfigurations={agentConfigurations}
                    errorOfAgentConfigurations={errorOfAgentConfigurations}
                    form={form}
                    gameRandomnessSeedability={gameRandomnessSeedability}
                    gameRandomnessSeedabilityDetails={gameRandomnessSeedabilityDetails}
                    idOfPlayerAssignments={idOfPlayerAssignments}
                    nameOfGame={nameOfGame}
                    onAgentSelected={handleAgentSelected}
                    registeredAgentNames={registeredAgentNames}
                    registeredNamesOfAgentsBeingInspected={registeredNamesOfAgentsBeingInspected}
                  />
                </FieldGroup>
                {mutation.isError ? (
                  <Alert variant="destructive">
                    <AlertTitle>Could not create simulation</AlertTitle>
                    <AlertDescription>{mutation.error.message}</AlertDescription>
                  </Alert>
                ) : null}
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs text-muted-foreground">
                    The simulation is added to the global FIFO queue automatically.
                  </p>
                  <ActionsOfForm
                    isSubmitDisabled={mutation.isPending}
                    isSubmitting={isFormBusy}
                    label="Create simulation"
                    labelWhileSubmitting="Creating simulation…"
                    onCancel={onCancel}
                  />
                </div>
              </form>
              {notes.length > EMPTY ? <AlertForCompatibilityNotes notes={notes} /> : null}
              <FormSubmissionStatus isSubmitting={isFormBusy} message="Creating simulation…" />
            </PageForSimulationCreation>
          );
        }}
      </form.Subscribe>
    </form.AppForm>
  );
};

interface PropsOfFormForAgentDiscoveryState {
  children: ReactNode;
  idOfForm: string;
  isBusy?: boolean;
  onCancel: () => Promise<unknown>;
  project: DtoOfProject;
  prototype: DtoOfPrototype;
  variant: DtoOfVariant;
}

const FormForAgentDiscoveryState = ({
  children,
  idOfForm,
  isBusy = false,
  onCancel,
  project,
  prototype,
  variant,
}: PropsOfFormForAgentDiscoveryState) => (
  <PageForSimulationCreation
    idOfForm={idOfForm}
    isSubmitDisabled
    isSubmitting={false}
    project={project}
    prototype={prototype}
    variant={variant}
  >
    <form
      aria-busy={isBusy}
      className="flex flex-col gap-4"
      id={idOfForm}
      onSubmit={preventSubmitOfFormWithoutAgentDiscovery}
    >
      <FieldGroup>{children}</FieldGroup>
      <ActionsOfForm
        isSubmitDisabled
        isSubmitting={false}
        label="Create simulation"
        labelWhileSubmitting="Creating simulation…"
        onCancel={onCancel}
      />
    </form>
  </PageForSimulationCreation>
);

interface PropsOfFormOfSimulation {
  agentDiscovery: DtoOfLudiiAgentsForGame | undefined;
  errorOfAgentDiscovery: Error | null;
  idOfForm: string;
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
  idOfForm,
  idOfVariant,
  isAgentDiscoveryPending,
  onCancel,
  onCreated,
  project,
  prototype,
  variant,
}: PropsOfFormOfSimulation) => {
  const registeredAgentNames = agentDiscovery?.registeredAgentNames ?? [];
  const notes = agentDiscovery?.notes ?? [];
  const hasCompatibleAgents = registeredAgentNames.length > EMPTY;

  if (isAgentDiscoveryPending) {
    return (
      <FormForAgentDiscoveryState
        idOfForm={idOfForm}
        isBusy
        onCancel={onCancel}
        project={project}
        prototype={prototype}
        variant={variant}
      >
        <EmptyStateForAgentDiscovery />
      </FormForAgentDiscoveryState>
    );
  }

  if (errorOfAgentDiscovery !== null) {
    return (
      <FormForAgentDiscoveryState
        idOfForm={idOfForm}
        onCancel={onCancel}
        project={project}
        prototype={prototype}
        variant={variant}
      >
        <Alert variant="destructive">
          <AlertTitle>Agent discovery failed</AlertTitle>
          <AlertDescription>
            {isAgentDiscoveryErrorOfSimulation(errorOfAgentDiscovery)
              ? errorOfAgentDiscovery.message
              : "The available agents could not be loaded. Check the Ludii runtime and try again."}
          </AlertDescription>
        </Alert>
      </FormForAgentDiscoveryState>
    );
  }

  if (!agentDiscovery || !hasCompatibleAgents) {
    return (
      <FormForAgentDiscoveryState
        idOfForm={idOfForm}
        onCancel={onCancel}
        project={project}
        prototype={prototype}
        variant={variant}
      >
        <Alert variant="destructive">
          <AlertTitle>No compatible agents</AlertTitle>
          <AlertDescription>
            Ludii did not report any compatible agents for this game.
          </AlertDescription>
        </Alert>
      </FormForAgentDiscoveryState>
    );
  }

  return (
    <FormForSimulation
      countOfPlayers={agentDiscovery.countOfPlayers}
      gameRandomnessSeedability={agentDiscovery.gameRandomnessSeedability}
      gameRandomnessSeedabilityDetails={agentDiscovery.gameRandomnessSeedabilityDetails}
      idOfForm={idOfForm}
      idOfVariant={idOfVariant}
      key={idOfVariant}
      nameOfGame={agentDiscovery.nameOfGame}
      notes={notes}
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
