import { useQuery } from "@tanstack/react-query";
import { type SubmitEvent, useId, useState } from "react";

import type { DtoOfLudiiAgentsForGame } from "@/shared/api/generated/simulations/commands";

import { isAgentDiscoveryErrorOfSimulation } from "@/features/simulations/api/api-of-simulation";
import { useCreateMutationOfSimulation } from "@/features/simulations/api/mutations-of-simulation";
import { queriesOfSimulation } from "@/features/simulations/api/queries-of-simulation";
import { ActionsOfSimulationForm } from "@/features/simulations/components/actions-of-simulation-form";
import { EmptyStateForAgentDiscovery } from "@/features/simulations/components/empty-state-for-agent-discovery";
import { FieldsOfFormOfSimulation } from "@/features/simulations/forms/fields-of-form-of-simulation";
import {
  SCHEMA_OF_FORM_OF_SIMULATION,
  createDefaultValuesOfFormOfSimulation,
  createRequestOfSimulation,
} from "@/features/simulations/forms/schema-of-form-of-simulation";
import { Alert, AlertDescription, AlertTitle } from "@/shared/components/ui/alert";
import { FieldGroup } from "@/shared/components/ui/field";
import { toast } from "@/shared/components/ui/toast";
import { useAppForm } from "@/shared/forms/hooks-of-app-form";
import { getMessageOfError } from "@/shared/lib/errors";
import { EMPTY } from "@/shared/lib/utils";

interface PropsOfFormForSimulation {
  countOfPlayers: number;
  gameRandomnessSeedability: string;
  gameRandomnessSeedabilityDetails: string;
  idOfForm: string;
  idOfVariant: string;
  nameOfGame: string;
  onCancel: () => void;
  onCreated: (idOfSimulation: string) => Promise<void>;
  registeredAgentNames: readonly string[];
}

const FormForSimulation = ({
  countOfPlayers,
  gameRandomnessSeedability,
  gameRandomnessSeedabilityDetails,
  idOfForm,
  idOfVariant,
  nameOfGame,
  onCancel,
  onCreated,
  registeredAgentNames,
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
    event.preventDefault();
    const formElement = event.currentTarget;

    form
      .handleSubmit()
      .then(() => {
        window.requestAnimationFrame(() => {
          formElement.querySelector<HTMLElement>('[aria-invalid="true"]:not([disabled])')?.focus();
        });
      })
      .catch(() => {
        // Validation errors and mutation errors are rendered by their respective fields.
      });
  };

  return (
    <form.AppForm>
      <form.Subscribe selector={(state) => ({ isSubmitting: state.isSubmitting })}>
        {({ isSubmitting }) => (
          <form
            aria-busy={isSubmitting}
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
              <ActionsOfSimulationForm
                isSubmitDisabled={isSubmitting || mutation.isPending}
                isSubmitting={isSubmitting || mutation.isPending}
                onCancel={onCancel}
              />
            </div>
          </form>
        )}
      </form.Subscribe>
    </form.AppForm>
  );
};

interface PropsOfFormOfSimulation {
  agentDiscovery: DtoOfLudiiAgentsForGame | undefined;
  errorOfAgentDiscovery: Error | null;
  idOfForm: string;
  idOfVariant: string;
  isAgentDiscoveryPending: boolean;
  onCancel: () => Promise<void>;
  onCreated: (idOfSimulation: string) => Promise<void>;
}

const FormOfSimulation = ({
  agentDiscovery,
  errorOfAgentDiscovery,
  idOfForm,
  idOfVariant,
  isAgentDiscoveryPending,
  onCancel,
  onCreated,
}: PropsOfFormOfSimulation) => {
  const registeredAgentNames = agentDiscovery?.registeredAgentNames ?? [];
  const notes = agentDiscovery?.notes ?? [];
  const hasCompatibleAgents = registeredAgentNames.length > EMPTY;
  const handleCancel = (): void => {
    onCancel().catch((error: unknown) => {
      toast.add({
        description: getMessageOfError(error, "The page could not be closed. Please try again."),
        title: "Navigation failed",
        type: "error",
      });
    });
  };

  if (isAgentDiscoveryPending) {
    return (
      <EmptyStateForAgentDiscovery>
        <ActionsOfSimulationForm isSubmitDisabled onCancel={handleCancel} />
      </EmptyStateForAgentDiscovery>
    );
  }

  if (errorOfAgentDiscovery !== null) {
    return (
      <div className="flex flex-col gap-4">
        <Alert variant="destructive">
          <AlertTitle>Agent discovery failed</AlertTitle>
          <AlertDescription>
            {isAgentDiscoveryErrorOfSimulation(errorOfAgentDiscovery)
              ? errorOfAgentDiscovery.message
              : "The available agents could not be loaded. Check the Ludii runtime and try again."}
          </AlertDescription>
        </Alert>
        <ActionsOfSimulationForm isSubmitDisabled onCancel={handleCancel} />
      </div>
    );
  }

  if (!agentDiscovery || !hasCompatibleAgents) {
    return (
      <div className="flex flex-col gap-4">
        <Alert variant="destructive">
          <AlertTitle>No compatible agents</AlertTitle>
          <AlertDescription>
            Ludii did not report any compatible agents for this game.
          </AlertDescription>
        </Alert>
        <ActionsOfSimulationForm isSubmitDisabled onCancel={handleCancel} />
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      {notes.length > EMPTY ? (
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
      ) : null}
      <FormForSimulation
        countOfPlayers={agentDiscovery.countOfPlayers}
        gameRandomnessSeedability={agentDiscovery.gameRandomnessSeedability}
        gameRandomnessSeedabilityDetails={agentDiscovery.gameRandomnessSeedabilityDetails}
        idOfForm={idOfForm}
        idOfVariant={idOfVariant}
        key={idOfVariant}
        nameOfGame={agentDiscovery.nameOfGame}
        onCancel={handleCancel}
        onCreated={onCreated}
        registeredAgentNames={registeredAgentNames}
      />
    </div>
  );
};

export { FormOfSimulation };
