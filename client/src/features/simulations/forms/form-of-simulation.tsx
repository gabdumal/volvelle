import { useQuery } from "@tanstack/react-query";
import { type SyntheticEvent, useId, useMemo, useState } from "react";

import type { RequestToCreateSimulation_Deserialize as RequestToCreateSimulationDeserialize } from "@/shared/api/generated/simulations/commands";

import { isAgentDiscoveryErrorOfSimulation } from "@/features/simulations/api/api-of-simulation";
import { useCreateMutationOfSimulation } from "@/features/simulations/api/mutations-of-simulation";
import { queriesOfSimulation } from "@/features/simulations/api/queries-of-simulation";
import { RULES_OF_SIMULATION } from "@/shared/api/generated/simulations/rules";
import { Section } from "@/shared/components/layout/section";
import { Alert, AlertDescription, AlertTitle } from "@/shared/components/ui/alert";
import { Button } from "@/shared/components/ui/button";
import { Card, CardContent } from "@/shared/components/ui/card";
import { Field, FieldDescription, FieldLabel } from "@/shared/components/ui/field";
import { Input } from "@/shared/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/shared/components/ui/select";
import { Textarea } from "@/shared/components/ui/textarea";
import { countGraphemes } from "@/shared/lib/strings";
import { EMPTY } from "@/shared/lib/utils";

interface PropsOfFormOfSimulation {
  idOfVariant: string;
  onCreated: (idOfSimulation: string) => Promise<void>;
}

interface AssignmentInput {
  leniency: string;
  maxIterationsPerMove: string;
  maxSearchDepthPerMove: string;
  maxSecondsPerMove: string;
  registeredAgentName: string;
}

const EMPTY_ASSIGNMENT: AssignmentInput = {
  leniency: "",
  maxIterationsPerMove: "",
  maxSearchDepthPerMove: "",
  maxSecondsPerMove: "",
  registeredAgentName: "",
};

const MAXIMUM_VALUE_OF_U32 = 4_294_967_295;
const MINIMUM_POSITIVE_VALUE = 1;
const ZERO = 0;
const PLAYER_NUMBER_OFFSET = 1;
const COUNT_OF_ONE = 1;
const DEFAULT_COUNT_OF_TRIALS = "100";

const parseOptionalNumber = (value: string): number | null => {
  if (value.trim().length === EMPTY) {
    return null;
  }

  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
};

const parseOptionalInteger = (value: string): number | null => {
  const parsed = parseOptionalNumber(value);
  return parsed !== null && Number.isInteger(parsed) ? parsed : null;
};

const FormOfSimulation = ({ idOfVariant, onCreated }: PropsOfFormOfSimulation) => {
  const idOfName = useId();
  const idOfNotes = useId();
  const idOfTrialCount = useId();
  const idOfMaxTurns = useId();
  const idOfPlayerAssignments = useId();
  const agentsQuery = useQuery(queriesOfSimulation.agentsForVariant(idOfVariant));
  const mutation = useCreateMutationOfSimulation();
  const [name, setName] = useState("");
  const [notes, setNotes] = useState("");
  const [countOfTrials, setCountOfTrials] = useState(DEFAULT_COUNT_OF_TRIALS);
  const [maxTurnsPerPlayer, setMaxTurnsPerPlayer] = useState("");
  const [assignmentsByPlayer, setAssignmentsByPlayer] = useState<AssignmentInput[]>([]);
  const [validationError, setValidationError] = useState<string | null>(null);
  const countOfNameGraphemes = countGraphemes(name.trim());
  const countOfNotesGraphemes = countGraphemes(notes);

  const agents = useMemo(
    () => (agentsQuery.data?.registeredAgents ?? []).filter((agent) => agent.error === null),
    [agentsQuery.data?.registeredAgents],
  );
  const countOfPlayers = agentsQuery.data?.countOfPlayers ?? EMPTY;

  const assignments = useMemo(
    () =>
      Array.from(
        { length: countOfPlayers },
        (_, index) => assignmentsByPlayer[index] ?? { ...EMPTY_ASSIGNMENT },
      ),
    [assignmentsByPlayer, countOfPlayers],
  );

  const updateAssignment = (index: number, update: Partial<AssignmentInput>): void => {
    setAssignmentsByPlayer((current) => {
      const next = [...current];
      next[index] = { ...(current[index] ?? EMPTY_ASSIGNMENT), ...update };
      return next;
    });
  };

  const handleSubmit = (event: SyntheticEvent<HTMLFormElement>): void => {
    event.preventDefault();
    setValidationError(null);

    const trialCount = parseOptionalInteger(countOfTrials);
    const maxTurns = parseOptionalInteger(maxTurnsPerPlayer);
    if (name.trim().length === EMPTY) {
      setValidationError("Enter a name for this simulation.");
      return;
    }
    if (countOfNameGraphemes > RULES_OF_SIMULATION.name.maxGraphemes) {
      setValidationError(
        `The simulation name cannot exceed ${RULES_OF_SIMULATION.name.maxGraphemes} graphemes.`,
      );
      return;
    }
    if (countOfNotesGraphemes > RULES_OF_SIMULATION.notes.maxGraphemes) {
      setValidationError(
        `Notes cannot exceed ${RULES_OF_SIMULATION.notes.maxGraphemes} graphemes.`,
      );
      return;
    }
    if (
      trialCount === null ||
      trialCount < MINIMUM_POSITIVE_VALUE ||
      trialCount > MAXIMUM_VALUE_OF_U32
    ) {
      setValidationError("The number of trials must be a positive 32-bit integer.");
      return;
    }
    if (
      maxTurnsPerPlayer.trim().length > EMPTY &&
      (maxTurns === null || maxTurns < MINIMUM_POSITIVE_VALUE || maxTurns > MAXIMUM_VALUE_OF_U32)
    ) {
      setValidationError("The maximum turns per player must be a positive 32-bit integer.");
      return;
    }

    const hasInvalidAgentLimit = assignments.some((assignment) => {
      const seconds = parseOptionalNumber(assignment.maxSecondsPerMove);
      const iterations = parseOptionalInteger(assignment.maxIterationsPerMove);
      const depth = parseOptionalInteger(assignment.maxSearchDepthPerMove);
      const leniency = parseOptionalNumber(assignment.leniency);
      return (
        (assignment.maxSecondsPerMove.trim().length > EMPTY &&
          (seconds === null || seconds <= ZERO)) ||
        (assignment.maxIterationsPerMove.trim().length > EMPTY &&
          (iterations === null ||
            iterations < MINIMUM_POSITIVE_VALUE ||
            iterations > MAXIMUM_VALUE_OF_U32)) ||
        (assignment.maxSearchDepthPerMove.trim().length > EMPTY &&
          (depth === null || depth < MINIMUM_POSITIVE_VALUE || depth > MAXIMUM_VALUE_OF_U32)) ||
        (assignment.leniency.trim().length > EMPTY && leniency === null)
      );
    });
    if (hasInvalidAgentLimit) {
      setValidationError(
        "Agent limits must be finite numbers; time, iteration, and depth limits must be positive.",
      );
      return;
    }
    if (
      assignments.length !== countOfPlayers ||
      assignments.some((assignment) => assignment.registeredAgentName.length === EMPTY)
    ) {
      setValidationError("Choose a compatible agent for every player.");
      return;
    }

    const request: RequestToCreateSimulationDeserialize = {
      assignments: assignments.map((assignment, index) => ({
        leniency: parseOptionalNumber(assignment.leniency),
        maxIterationsPerMove: parseOptionalInteger(assignment.maxIterationsPerMove),
        maxSearchDepthPerMove: parseOptionalInteger(assignment.maxSearchDepthPerMove),
        maxSecondsPerMove: parseOptionalNumber(assignment.maxSecondsPerMove),
        numberOfPlayer: index + PLAYER_NUMBER_OFFSET,
        parametersJson: null,
        registeredAgentName: assignment.registeredAgentName,
      })),
      countOfTrialsRequested: trialCount,
      idOfVariant,
      maxTurnsPerPlayer: maxTurns,
      name: name.trim(),
      notes,
    };

    mutation
      .mutateAsync(request)
      .then(async (simulation) => {
        await onCreated(simulation.id);
      })
      .catch(() => {
        // The mutation's error is rendered below.
      });
  };

  return (
    <Section
      subtitle="Each player receives an agent assignment. The same agent algorithm may be assigned to multiple players. A fresh master seed is generated automatically."
      title="Create simulation"
    >
      {agentsQuery.isPending ? (
        <p className="text-sm text-muted-foreground">
          Discovering agents compatible with this game…
        </p>
      ) : null}
      {agentsQuery.error ? (
        <Alert variant="destructive">
          <AlertTitle>Agent discovery failed</AlertTitle>
          <AlertDescription>
            {isAgentDiscoveryErrorOfSimulation(agentsQuery.error)
              ? agentsQuery.error.message
              : "The available agents could not be loaded. Check the Ludii runtime and try again."}
          </AlertDescription>
        </Alert>
      ) : null}
      {agentsQuery.data ? (
        <>
          {agentsQuery.data.notes.length > EMPTY ? (
            <Alert>
              <AlertTitle>Game compatibility notes</AlertTitle>
              <AlertDescription>
                <ul className="list-disc pl-5">
                  {agentsQuery.data.notes.map((note) => (
                    <li key={note}>{note}</li>
                  ))}
                </ul>
              </AlertDescription>
            </Alert>
          ) : null}
          {agents.length === EMPTY ? (
            <Alert variant="destructive">
              <AlertTitle>No compatible agents</AlertTitle>
              <AlertDescription>
                Ludii did not report any compatible agents for this game.
              </AlertDescription>
            </Alert>
          ) : null}
        </>
      ) : null}
      <form className="flex flex-col gap-4" onSubmit={handleSubmit}>
        <div className="grid gap-3 md:grid-cols-2">
          <Field>
            <FieldLabel htmlFor={idOfName}>Simulation name</FieldLabel>
            <Input
              autoComplete="off"
              id={idOfName}
              onChange={(event) => {
                setName(event.currentTarget.value);
              }}
              required
              value={name}
            />
            <FieldDescription
              className={
                countOfNameGraphemes > RULES_OF_SIMULATION.name.maxGraphemes
                  ? "text-destructive"
                  : ""
              }
            >
              {countOfNameGraphemes}/{RULES_OF_SIMULATION.name.maxGraphemes} graphemes
            </FieldDescription>
          </Field>
          <Field>
            <FieldLabel htmlFor={idOfTrialCount}>Number of trials</FieldLabel>
            <Input
              id={idOfTrialCount}
              max={MAXIMUM_VALUE_OF_U32}
              min={MINIMUM_POSITIVE_VALUE}
              onChange={(event) => {
                setCountOfTrials(event.currentTarget.value);
              }}
              required
              type="number"
              value={countOfTrials}
            />
          </Field>
        </div>
        <Field>
          <FieldLabel htmlFor={idOfNotes}>Notes</FieldLabel>
          <Textarea
            id={idOfNotes}
            onChange={(event) => {
              setNotes(event.currentTarget.value);
            }}
            value={notes}
          />
          <FieldDescription
            className={
              countOfNotesGraphemes > RULES_OF_SIMULATION.notes.maxGraphemes
                ? "text-destructive"
                : ""
            }
          >
            {countOfNotesGraphemes}/{RULES_OF_SIMULATION.notes.maxGraphemes} graphemes
          </FieldDescription>
        </Field>
        <Field>
          <FieldLabel htmlFor={idOfMaxTurns}>Maximum turns per player</FieldLabel>
          <Input
            id={idOfMaxTurns}
            max={MAXIMUM_VALUE_OF_U32}
            min={MINIMUM_POSITIVE_VALUE}
            onChange={(event) => {
              setMaxTurnsPerPlayer(event.currentTarget.value);
            }}
            placeholder="No limit"
            type="number"
            value={maxTurnsPerPlayer}
          />
          <FieldDescription>
            Leave empty to use the game&apos;s natural termination conditions.
          </FieldDescription>
        </Field>

        {agentsQuery.data ? (
          <div className="flex flex-col gap-3" id={idOfPlayerAssignments}>
            <div>
              <h3 className="text-sm font-medium">Player assignments</h3>
              <p className="text-sm text-muted-foreground">
                {agentsQuery.data.nameOfGame} · {countOfPlayers}{" "}
                {countOfPlayers === COUNT_OF_ONE ? "player" : "players"}
              </p>
              <p className="text-xs text-muted-foreground">
                Game randomness: {agentsQuery.data.gameRandomnessSeedability.toLowerCase()} ·{" "}
                {agentsQuery.data.gameRandomnessSeedabilityDetails}
              </p>
            </div>
            {Array.from({ length: countOfPlayers }, (_, index) => {
              const numberOfPlayer = index + PLAYER_NUMBER_OFFSET;
              const assignment = assignments[index] ?? EMPTY_ASSIGNMENT;
              const selectedAgent = agents.find(
                (agent) => agent.registeredName === assignment.registeredAgentName,
              );
              const idOfMaxSeconds = `${idOfPlayerAssignments}-${numberOfPlayer}-seconds`;
              const idOfMaxIterations = `${idOfPlayerAssignments}-${numberOfPlayer}-iterations`;
              const idOfMaxSearchDepth = `${idOfPlayerAssignments}-${numberOfPlayer}-depth`;
              const idOfLeniency = `${idOfPlayerAssignments}-${numberOfPlayer}-leniency`;

              return (
                <Card key={numberOfPlayer} size="sm">
                  <CardContent className="flex flex-col gap-3">
                    <div className="grid gap-2 md:grid-cols-[auto_1fr] md:items-center">
                      <span className="text-sm font-medium">Player {numberOfPlayer}</span>
                      <Select
                        onValueChange={(value) => {
                          updateAssignment(index, { registeredAgentName: value ?? "" });
                        }}
                        value={assignment.registeredAgentName}
                      >
                        <SelectTrigger
                          aria-label={`Agent for player ${numberOfPlayer}`}
                          className="w-full"
                        >
                          <SelectValue placeholder="Choose an agent" />
                        </SelectTrigger>
                        <SelectContent>
                          {agents.map((agent) => (
                            <SelectItem key={agent.registeredName} value={agent.registeredName}>
                              {agent.friendlyName ?? agent.registeredName}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    {selectedAgent ? (
                      <p className="text-xs text-muted-foreground">
                        {selectedAgent.registeredName} · {selectedAgent.seedability.toLowerCase()}:{" "}
                        {selectedAgent.seedabilityDetails}
                      </p>
                    ) : null}
                    <details className="text-sm">
                      <summary className="cursor-pointer font-medium">
                        Agent limits (optional)
                      </summary>
                      <div className="mt-3 grid gap-3 sm:grid-cols-2">
                        <Field>
                          <FieldLabel htmlFor={idOfMaxSeconds}>Maximum seconds per move</FieldLabel>
                          <Input
                            aria-label={`Maximum seconds per move for player ${numberOfPlayer}`}
                            id={idOfMaxSeconds}
                            onChange={(event) => {
                              updateAssignment(index, {
                                maxSecondsPerMove: event.currentTarget.value,
                              });
                            }}
                            placeholder={
                              selectedAgent?.defaultMaxSecondsPerMove?.toString() ??
                              "Use Ludii default"
                            }
                            step="any"
                            type="number"
                            value={assignment.maxSecondsPerMove}
                          />
                        </Field>
                        <Field>
                          <FieldLabel htmlFor={idOfMaxIterations}>
                            Maximum iterations per move
                          </FieldLabel>
                          <Input
                            aria-label={`Maximum iterations per move for player ${numberOfPlayer}`}
                            id={idOfMaxIterations}
                            min={MINIMUM_POSITIVE_VALUE}
                            onChange={(event) => {
                              updateAssignment(index, {
                                maxIterationsPerMove: event.currentTarget.value,
                              });
                            }}
                            placeholder={
                              selectedAgent?.defaultMaxIterationsPerMove?.toString() ??
                              "Use Ludii default"
                            }
                            step={MINIMUM_POSITIVE_VALUE}
                            type="number"
                            value={assignment.maxIterationsPerMove}
                          />
                        </Field>
                        <Field>
                          <FieldLabel htmlFor={idOfMaxSearchDepth}>
                            Maximum search depth per move
                          </FieldLabel>
                          <Input
                            aria-label={`Maximum search depth per move for player ${numberOfPlayer}`}
                            id={idOfMaxSearchDepth}
                            min={MINIMUM_POSITIVE_VALUE}
                            onChange={(event) => {
                              updateAssignment(index, {
                                maxSearchDepthPerMove: event.currentTarget.value,
                              });
                            }}
                            placeholder={
                              selectedAgent?.defaultMaxSearchDepthPerMove?.toString() ??
                              "Use Ludii default"
                            }
                            step={MINIMUM_POSITIVE_VALUE}
                            type="number"
                            value={assignment.maxSearchDepthPerMove}
                          />
                        </Field>
                        <Field>
                          <FieldLabel htmlFor={idOfLeniency}>Leniency</FieldLabel>
                          <Input
                            aria-label={`Leniency for player ${numberOfPlayer}`}
                            id={idOfLeniency}
                            onChange={(event) => {
                              updateAssignment(index, { leniency: event.currentTarget.value });
                            }}
                            placeholder={
                              selectedAgent?.defaultLeniency?.toString() ?? "Use Ludii default"
                            }
                            step="any"
                            type="number"
                            value={assignment.leniency}
                          />
                        </Field>
                      </div>
                    </details>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        ) : null}

        {validationError !== null && validationError.length > EMPTY ? (
          <Alert variant="destructive">
            <AlertDescription>{validationError}</AlertDescription>
          </Alert>
        ) : null}
        {mutation.error ? (
          <Alert variant="destructive">
            <AlertTitle>Could not create simulation</AlertTitle>
            <AlertDescription>{mutation.error.message}</AlertDescription>
          </Alert>
        ) : null}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs text-muted-foreground">
            The simulation is added to the global FIFO queue automatically.
          </p>
          <Button
            disabled={mutation.isPending || agentsQuery.isPending || agents.length === EMPTY}
            type="submit"
          >
            {mutation.isPending ? "Creating…" : "Create and queue simulation"}
          </Button>
        </div>
      </form>
    </Section>
  );
};

export { FormOfSimulation };
