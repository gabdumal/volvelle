import type { DtoOfLudiiRegisteredAgent } from "@/shared/api/generated/simulations/commands";

import {
  MAXIMUM_VALUE_OF_U32,
  MINIMUM_POSITIVE_VALUE,
  PLAYER_NUMBER_OFFSET,
} from "@/features/simulations/constants-of-simulation";
import { DEFAULT_VALUES_OF_FORM_OF_SIMULATION } from "@/features/simulations/forms/schema-of-form-of-simulation";
import { RULES_OF_SIMULATION } from "@/shared/api/generated/simulations/rules";
import { Card, CardContent } from "@/shared/components/ui/card";
import { Field, FieldContent, FieldError, FieldLabel } from "@/shared/components/ui/field";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/shared/components/ui/select";
import { withForm } from "@/shared/forms/hooks-of-app-form";
import { getMessagesOfFieldErrors } from "@/shared/forms/messages-of-field-errors";
import { EMPTY } from "@/shared/lib/utils";

interface PropsOfFieldsOfFormOfSimulation {
  agentConfigurations: readonly DtoOfLudiiRegisteredAgent[];
  errorOfAgentConfigurations: string | null;
  gameRandomnessSeedability: string;
  gameRandomnessSeedabilityDetails: string;
  idOfPlayerAssignments: string;
  nameOfGame: string;
  onAgentSelected: (numberOfPlayer: number, registeredName: string) => void;
  registeredAgentNames: readonly string[];
  registeredNamesOfAgentsBeingInspected: readonly string[];
}

const handleAgentSelectedByDefault: PropsOfFieldsOfFormOfSimulation["onAgentSelected"] = () => {
  // The default is used only when the field group is rendered without selection tracking.
};

interface PropsOfDescriptionOfAgent {
  agent: DtoOfLudiiRegisteredAgent | undefined;
  errorOfAgentConfigurations: string | null;
  isInspecting: boolean;
  registeredName: string;
}

const descriptionOfAgent = ({
  agent,
  errorOfAgentConfigurations,
  isInspecting,
  registeredName,
}: PropsOfDescriptionOfAgent): string => {
  if (isInspecting) {
    return `Loading configuration for ${registeredName}…`;
  }
  if (typeof agent?.error === "string" && agent.error.length > EMPTY) {
    return `Could not inspect ${registeredName}: ${agent.error}`;
  }
  if (errorOfAgentConfigurations !== null) {
    return `Could not inspect ${registeredName}: ${errorOfAgentConfigurations}`;
  }
  if (typeof agent === "undefined") {
    return "Agent configuration has not been inspected.";
  }
  return `${registeredName} · ${agent.seedability.toLowerCase()}: ${agent.seedabilityDetails}`;
};

const DEFAULT_PROPS_OF_FIELDS_OF_FORM_OF_SIMULATION: PropsOfFieldsOfFormOfSimulation = {
  agentConfigurations: [],
  errorOfAgentConfigurations: null,
  gameRandomnessSeedability: "",
  gameRandomnessSeedabilityDetails: "",
  idOfPlayerAssignments: "player-assignments",
  nameOfGame: "",
  onAgentSelected: handleAgentSelectedByDefault,
  registeredAgentNames: [],
  registeredNamesOfAgentsBeingInspected: [],
};

const FieldsOfFormOfSimulation = withForm({
  defaultValues: DEFAULT_VALUES_OF_FORM_OF_SIMULATION,
  props: DEFAULT_PROPS_OF_FIELDS_OF_FORM_OF_SIMULATION,
  render: function render({
    agentConfigurations,
    errorOfAgentConfigurations,
    form,
    gameRandomnessSeedability,
    gameRandomnessSeedabilityDetails,
    idOfPlayerAssignments,
    nameOfGame,
    onAgentSelected,
    registeredAgentNames,
    registeredNamesOfAgentsBeingInspected,
  }) {
    return (
      <>
        <div className="grid gap-3 md:grid-cols-2">
          <form.AppField name="name">
            {(field) => (
              <field.FieldForText
                label="Simulation name"
                maxGraphemes={RULES_OF_SIMULATION.name.maxGraphemes}
                placeholder="Baseline matchup"
                required
              />
            )}
          </form.AppField>
          <form.AppField name="countOfTrialsRequested">
            {(field) => (
              <field.FieldForNumber
                label="Number of trials"
                max={MAXIMUM_VALUE_OF_U32}
                min={MINIMUM_POSITIVE_VALUE}
                required
                step={MINIMUM_POSITIVE_VALUE}
              />
            )}
          </form.AppField>
        </div>
        <form.AppField name="notes">
          {(field) => (
            <field.FieldForTextarea
              label="Notes"
              maxGraphemes={RULES_OF_SIMULATION.notes.maxGraphemes}
              placeholder="Describe the purpose of this simulation…"
            />
          )}
        </form.AppField>
        <form.AppField name="maxTurnsPerPlayer">
          {(field) => (
            <field.FieldForNumber
              label="Maximum turns per player"
              max={MAXIMUM_VALUE_OF_U32}
              min={MINIMUM_POSITIVE_VALUE}
              placeholder="No limit"
              step={MINIMUM_POSITIVE_VALUE}
            />
          )}
        </form.AppField>
        <form.AppField mode="array" name="assignments">
          {(assignmentsField) => (
            <div className="flex flex-col gap-3" id={idOfPlayerAssignments}>
              <div>
                <h3 className="text-sm font-medium">Player assignments</h3>
                <p className="text-sm text-muted-foreground">
                  {nameOfGame} · {assignmentsField.state.value.length}{" "}
                  {assignmentsField.state.value.length === MINIMUM_POSITIVE_VALUE
                    ? "player"
                    : "players"}
                </p>
                <p className="text-xs text-muted-foreground">
                  Game randomness: {gameRandomnessSeedability.toLowerCase()} ·{" "}
                  {gameRandomnessSeedabilityDetails}
                </p>
              </div>
              {assignmentsField.state.value.map((assignment, index) => {
                const numberOfPlayer = index + PLAYER_NUMBER_OFFSET;
                const selectedAgent = agentConfigurations.find(
                  (agent) => agent.registeredName === assignment.registeredAgentName,
                );
                const nameOfAgent = `assignments[${index}].registeredAgentName` as const;
                const nameOfLeniency = `assignments[${index}].leniency` as const;
                const nameOfMaxIterations = `assignments[${index}].maxIterationsPerMove` as const;
                const nameOfMaxSearchDepth = `assignments[${index}].maxSearchDepthPerMove` as const;
                const nameOfMaxSeconds = `assignments[${index}].maxSecondsPerMove` as const;

                return (
                  <Card key={numberOfPlayer} size="sm">
                    <CardContent className="flex flex-col gap-3">
                      <form.AppField name={nameOfAgent}>
                        {(field) => {
                          const errors = getMessagesOfFieldErrors(field.state.meta.errors);
                          const hasErrors = errors.length > EMPTY;
                          const idOfAgentSelect = `${idOfPlayerAssignments}-player-${numberOfPlayer}`;
                          const idOfError = `${idOfAgentSelect}-error`;

                          return (
                            <Field data-invalid={hasErrors}>
                              <FieldContent>
                                <FieldLabel htmlFor={idOfAgentSelect}>
                                  Agent for player {numberOfPlayer}
                                </FieldLabel>
                              </FieldContent>
                              <Select
                                onValueChange={(value) => {
                                  const registeredName = value ?? "";
                                  field.handleChange(registeredName);
                                  onAgentSelected(numberOfPlayer, registeredName);
                                }}
                                value={field.state.value}
                              >
                                <SelectTrigger
                                  {...(hasErrors ? { "aria-describedby": idOfError } : {})}
                                  aria-invalid={hasErrors}
                                  className="w-full"
                                  id={idOfAgentSelect}
                                  onBlur={field.handleBlur}
                                >
                                  <SelectValue placeholder="Choose an agent" />
                                </SelectTrigger>
                                <SelectContent>
                                  {registeredAgentNames.map((registeredName) => {
                                    const agent = agentConfigurations.find(
                                      (candidate) => candidate.registeredName === registeredName,
                                    );
                                    return (
                                      <SelectItem key={registeredName} value={registeredName}>
                                        {agent?.friendlyName ?? registeredName}
                                      </SelectItem>
                                    );
                                  })}
                                </SelectContent>
                              </Select>
                              <FieldError
                                errors={errors.map((message) => ({ message }))}
                                id={idOfError}
                              />
                            </Field>
                          );
                        }}
                      </form.AppField>
                      {assignment.registeredAgentName.length === EMPTY ? null : (
                        <p className="text-xs text-muted-foreground">
                          {descriptionOfAgent({
                            agent: selectedAgent,
                            errorOfAgentConfigurations,
                            isInspecting: registeredNamesOfAgentsBeingInspected.includes(
                              assignment.registeredAgentName,
                            ),
                            registeredName: assignment.registeredAgentName,
                          })}
                        </p>
                      )}
                      <details className="text-sm">
                        <summary className="cursor-pointer font-medium">
                          Agent limits (optional)
                        </summary>
                        <div className="mt-3 grid gap-3 sm:grid-cols-2">
                          <form.AppField name={nameOfMaxSeconds}>
                            {(field) => (
                              <field.FieldForNumber
                                label="Maximum seconds per move"
                                placeholder={
                                  selectedAgent?.defaultMaxSecondsPerMove?.toString() ??
                                  "Use Ludii default"
                                }
                                step="any"
                              />
                            )}
                          </form.AppField>
                          <form.AppField name={nameOfMaxIterations}>
                            {(field) => (
                              <field.FieldForNumber
                                label="Maximum iterations per move"
                                max={MAXIMUM_VALUE_OF_U32}
                                min={MINIMUM_POSITIVE_VALUE}
                                placeholder={
                                  selectedAgent?.defaultMaxIterationsPerMove?.toString() ??
                                  "Use Ludii default"
                                }
                                step={MINIMUM_POSITIVE_VALUE}
                              />
                            )}
                          </form.AppField>
                          <form.AppField name={nameOfMaxSearchDepth}>
                            {(field) => (
                              <field.FieldForNumber
                                label="Maximum search depth per move"
                                max={MAXIMUM_VALUE_OF_U32}
                                min={MINIMUM_POSITIVE_VALUE}
                                placeholder={
                                  selectedAgent?.defaultMaxSearchDepthPerMove?.toString() ??
                                  "Use Ludii default"
                                }
                                step={MINIMUM_POSITIVE_VALUE}
                              />
                            )}
                          </form.AppField>
                          <form.AppField name={nameOfLeniency}>
                            {(field) => (
                              <field.FieldForNumber
                                label="Leniency"
                                placeholder={
                                  selectedAgent?.defaultLeniency?.toString() ?? "Use Ludii default"
                                }
                                step="any"
                              />
                            )}
                          </form.AppField>
                        </div>
                      </details>
                    </CardContent>
                  </Card>
                );
              })}
            </div>
          )}
        </form.AppField>
      </>
    );
  },
});

export { FieldsOfFormOfSimulation };
