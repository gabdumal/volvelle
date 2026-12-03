import { IconChevronDown } from "@tabler/icons-react";

import type { DtoOfLudiiRegisteredAgent } from "@/shared/api/generated/simulations/commands";

import {
  MAXIMUM_VALUE_OF_U32,
  MINIMUM_POSITIVE_VALUE,
  PLAYER_NUMBER_OFFSET,
} from "@/features/simulations/constants-of-simulation";
import { DEFAULT_VALUES_OF_FORM_OF_SIMULATION } from "@/features/simulations/forms/schema-of-form-of-simulation";
import { RULES_OF_SIMULATION } from "@/shared/api/generated/simulations/rules";
import {
  type OptionOfSelectWithLabel,
  SelectWithLabel,
} from "@/shared/components/collections/select-with-label";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/shared/components/ui/collapsible";
import { Field, FieldContent, FieldError, FieldLabel } from "@/shared/components/ui/field";
import { withForm } from "@/shared/forms/hooks-of-app-form";
import { getMessagesOfFieldErrors } from "@/shared/forms/messages-of-field-errors";
import { EMPTY } from "@/shared/lib/utils";

interface PropsOfFieldsOfFormOfSimulation {
  agentConfigurations: readonly DtoOfLudiiRegisteredAgent[];
  errorOfAgentConfigurations: string | null;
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

const messageOfAgentConfiguration = ({
  agent,
  errorOfAgentConfigurations,
  isInspecting,
  registeredName,
}: PropsOfDescriptionOfAgent): string | null => {
  if (isInspecting) {
    return `Loading configuration for ${registeredName}…`;
  }
  if (typeof agent?.error === "string" && agent.error.length > EMPTY) {
    return `Could not inspect ${registeredName}: ${agent.error}`;
  }
  if (errorOfAgentConfigurations !== null) {
    return `Could not inspect ${registeredName}: ${errorOfAgentConfigurations}`;
  }
  return null;
};

const FIELDS_OF_FORM_OF_SIMULATION = [
  "countOfTrialsRequested",
  "maxTurnsPerPlayer",
  "name",
  "notes",
] as const;
type FieldOfFormOfSimulation = (typeof FIELDS_OF_FORM_OF_SIMULATION)[number];

const DEFAULT_PROPS_OF_FIELDS_OF_FORM_OF_SIMULATION: PropsOfFieldsOfFormOfSimulation = {
  agentConfigurations: [],
  errorOfAgentConfigurations: null,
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
    idOfPlayerAssignments,
    nameOfGame,
    onAgentSelected,
    registeredAgentNames,
    registeredNamesOfAgentsBeingInspected,
  }) {
    const optionsOfRegisteredAgents: readonly OptionOfSelectWithLabel[] = registeredAgentNames.map(
      (registeredName) => ({
        label: registeredName,
        value: registeredName,
      }),
    );

    return (
      <>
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
        <form.AppField name="notes">
          {(field) => (
            <field.FieldForTextarea
              label="Notes"
              maxGraphemes={RULES_OF_SIMULATION.notes.maxGraphemes}
              placeholder="Describe the purpose of this simulation…"
            />
          )}
        </form.AppField>
        <div className="flex flex-col items-start gap-[inherit] @md/page:flex-row">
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
        </div>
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
              </div>
              <div className="flex flex-col divide-y">
                {assignmentsField.state.value.map((assignment, index) => {
                  const numberOfPlayer = index + PLAYER_NUMBER_OFFSET;
                  const selectedAgent = agentConfigurations.find(
                    (agent) => agent.registeredName === assignment.registeredAgentName,
                  );
                  const nameOfAgent = `assignments[${index}].registeredAgentName` as const;
                  const nameOfLeniency = `assignments[${index}].leniency` as const;
                  const nameOfMaxIterations = `assignments[${index}].maxIterationsPerMove` as const;
                  const nameOfMaxSearchDepth =
                    `assignments[${index}].maxSearchDepthPerMove` as const;
                  const nameOfMaxSeconds = `assignments[${index}].maxSecondsPerMove` as const;
                  const countOfCustomLimits = [
                    assignment.leniency,
                    assignment.maxIterationsPerMove,
                    assignment.maxSearchDepthPerMove,
                    assignment.maxSecondsPerMove,
                  ].filter((value) => value.trim().length > EMPTY).length;
                  const labelOfCustomLimits =
                    countOfCustomLimits === EMPTY
                      ? "Use defaults"
                      : `${countOfCustomLimits} custom ${
                          countOfCustomLimits === MINIMUM_POSITIVE_VALUE ? "limit" : "limits"
                        }`;
                  const messageOfConfiguration =
                    assignment.registeredAgentName.length === EMPTY
                      ? null
                      : messageOfAgentConfiguration({
                          agent: selectedAgent,
                          errorOfAgentConfigurations,
                          isInspecting: registeredNamesOfAgentsBeingInspected.includes(
                            assignment.registeredAgentName,
                          ),
                          registeredName: assignment.registeredAgentName,
                        });

                  return (
                    <div
                      className="grid min-w-0 gap-3 py-4 first:pt-0 last:pb-0 @md/page:grid-cols-[minmax(0,0.35fr)_minmax(0,1fr)]"
                      key={numberOfPlayer}
                    >
                      <div className="pt-2">
                        <h4 className="text-sm font-medium">Player {numberOfPlayer}</h4>
                      </div>
                      <div className="flex min-w-0 flex-col gap-3">
                        <form.AppField name={nameOfAgent}>
                          {(field) => {
                            const errors = getMessagesOfFieldErrors(field.state.meta.errors);
                            const hasErrors = errors.length > EMPTY;
                            const idOfAgentSelect = `${idOfPlayerAssignments}-player-${numberOfPlayer}`;
                            const idOfError = `${idOfAgentSelect}-error`;

                            return (
                              <Field data-invalid={hasErrors}>
                                <FieldContent>
                                  <FieldLabel htmlFor={idOfAgentSelect}>Agent</FieldLabel>
                                </FieldContent>
                                <SelectWithLabel
                                  {...(hasErrors ? { "aria-describedby": idOfError } : {})}
                                  aria-invalid={hasErrors}
                                  ariaLabel={`Agent for player ${numberOfPlayer}`}
                                  className="w-full"
                                  id={idOfAgentSelect}
                                  onBlur={field.handleBlur}
                                  onValueChange={(value) => {
                                    const registeredName = value ?? "";
                                    field.handleChange(registeredName);
                                    onAgentSelected(numberOfPlayer, registeredName);
                                  }}
                                  options={optionsOfRegisteredAgents}
                                  placeholder="Choose an agent"
                                  value={field.state.value}
                                />
                                <FieldError
                                  errors={errors.map((message) => ({ message }))}
                                  id={idOfError}
                                />
                              </Field>
                            );
                          }}
                        </form.AppField>
                        {messageOfConfiguration === null ? null : (
                          <p className="text-xs text-muted-foreground">{messageOfConfiguration}</p>
                        )}
                        <Collapsible className="text-sm">
                          <CollapsibleTrigger className="group flex w-full items-center justify-between gap-2 text-left font-medium">
                            <span>Agent limits (optional)</span>
                            <span className="ml-auto text-xs font-normal text-muted-foreground">
                              {labelOfCustomLimits}
                            </span>
                            <IconChevronDown
                              aria-hidden="true"
                              className="size-4 shrink-0 transition-transform group-data-[open]:rotate-180"
                            />
                          </CollapsibleTrigger>
                          <CollapsibleContent className="mt-3 grid gap-3 sm:grid-cols-2">
                            <p className="text-xs text-muted-foreground sm:col-span-2">
                              Leave a field empty to use the agent or Ludii default.
                            </p>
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
                                    selectedAgent?.defaultLeniency?.toString() ??
                                    "Use Ludii default"
                                  }
                                  step="any"
                                />
                              )}
                            </form.AppField>
                          </CollapsibleContent>
                        </Collapsible>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </form.AppField>
      </>
    );
  },
});

export { FIELDS_OF_FORM_OF_SIMULATION, FieldsOfFormOfSimulation };
export type { FieldOfFormOfSimulation };
