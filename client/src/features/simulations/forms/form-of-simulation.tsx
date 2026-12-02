import { useQuery } from "@tanstack/react-query";
import { type SubmitEvent, useId } from "react";

import type { DtoOfLudiiRegisteredAgent } from "@/shared/api/generated/simulations/commands";

import { isAgentDiscoveryErrorOfSimulation } from "@/features/simulations/api/api-of-simulation";
import { useCreateMutationOfSimulation } from "@/features/simulations/api/mutations-of-simulation";
import { queriesOfSimulation } from "@/features/simulations/api/queries-of-simulation";
import { FieldsOfFormOfSimulation } from "@/features/simulations/forms/fields-of-form-of-simulation";
import {
  SCHEMA_OF_FORM_OF_SIMULATION,
  createDefaultValuesOfFormOfSimulation,
  createRequestOfSimulation,
} from "@/features/simulations/forms/schema-of-form-of-simulation";
import { Alert, AlertDescription, AlertTitle } from "@/shared/components/ui/alert";
import { Button } from "@/shared/components/ui/button";
import { FieldGroup } from "@/shared/components/ui/field";
import { toast } from "@/shared/components/ui/toast";
import { useAppForm } from "@/shared/forms/hooks-of-app-form";
import { getMessageOfError } from "@/shared/lib/errors";
import { EMPTY } from "@/shared/lib/utils";

interface PropsOfFormForSimulation {
  agents: readonly DtoOfLudiiRegisteredAgent[];
  countOfPlayers: number;
  gameRandomnessSeedability: string;
  gameRandomnessSeedabilityDetails: string;
  idOfVariant: string;
  nameOfGame: string;
  onCreated: (idOfSimulation: string) => Promise<void>;
}

const FormForSimulation = ({
  agents,
  countOfPlayers,
  gameRandomnessSeedability,
  gameRandomnessSeedabilityDetails,
  idOfVariant,
  nameOfGame,
  onCreated,
}: PropsOfFormForSimulation) => {
  const idOfPlayerAssignments = useId();
  const mutation = useCreateMutationOfSimulation();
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
          <form aria-busy={isSubmitting} className="flex flex-col gap-4" onSubmit={handleSubmit}>
            <FieldGroup>
              <FieldsOfFormOfSimulation
                agents={agents}
                form={form}
                gameRandomnessSeedability={gameRandomnessSeedability}
                gameRandomnessSeedabilityDetails={gameRandomnessSeedabilityDetails}
                idOfPlayerAssignments={idOfPlayerAssignments}
                nameOfGame={nameOfGame}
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
              <Button disabled={isSubmitting || mutation.isPending} type="submit">
                {isSubmitting ? "Creating…" : "Create and queue simulation"}
              </Button>
            </div>
          </form>
        )}
      </form.Subscribe>
    </form.AppForm>
  );
};

interface PropsOfFormOfSimulation {
  idOfVariant: string;
  onCreated: (idOfSimulation: string) => Promise<void>;
}

const FormOfSimulation = ({ idOfVariant, onCreated }: PropsOfFormOfSimulation) => {
  const agentsQuery = useQuery(queriesOfSimulation.agentsForVariant(idOfVariant));
  const agentDiscovery = agentsQuery.data;
  const agents =
    agentDiscovery?.registeredAgents.filter(
      (agent) => agent.error === null || typeof agent.error === "undefined",
    ) ?? [];
  const notes = agentDiscovery?.notes ?? [];
  const hasAgentDiscovery = typeof agentDiscovery !== "undefined";
  const hasCompatibleAgents = agents.length > EMPTY;
  const hasCompatibilityNotes = notes.length > EMPTY;

  return (
    <>
      {agentsQuery.isPending ? (
        <p className="text-sm text-muted-foreground">
          Discovering agents compatible with this game…
        </p>
      ) : null}
      {agentsQuery.isError ? (
        <Alert variant="destructive">
          <AlertTitle>Agent discovery failed</AlertTitle>
          <AlertDescription>
            {isAgentDiscoveryErrorOfSimulation(agentsQuery.error)
              ? agentsQuery.error.message
              : "The available agents could not be loaded. Check the Ludii runtime and try again."}
          </AlertDescription>
        </Alert>
      ) : null}
      {hasCompatibilityNotes ? (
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
      {hasAgentDiscovery && !hasCompatibleAgents ? (
        <Alert variant="destructive">
          <AlertTitle>No compatible agents</AlertTitle>
          <AlertDescription>
            Ludii did not report any compatible agents for this game.
          </AlertDescription>
        </Alert>
      ) : null}
      {hasAgentDiscovery && hasCompatibleAgents ? (
        <FormForSimulation
          agents={agents}
          countOfPlayers={agentDiscovery.countOfPlayers}
          gameRandomnessSeedability={agentDiscovery.gameRandomnessSeedability}
          gameRandomnessSeedabilityDetails={agentDiscovery.gameRandomnessSeedabilityDetails}
          idOfVariant={idOfVariant}
          key={idOfVariant}
          nameOfGame={agentDiscovery.nameOfGame}
          onCreated={onCreated}
        />
      ) : null}
    </>
  );
};

export { FormOfSimulation };
