import { IconChevronDown } from "@tabler/icons-react";

import type { LudiiRegisteredAgent_Serialize } from "@/shared/api/generated/simulations/commands";

import {
  DEFAULT_VALUES_OF_FORM_OF_SIMULATION,
  type ValuesOfFormOfSimulation,
} from "@/features/simulations/forms/schemas/schema-of-form-of-simulation";
import {
  MAXIMUM_VALUE_OF_U32,
  MINIMUM_POSITIVE_VALUE,
  PLAYER_NUMBER_OFFSET,
} from "@/features/simulations/model/constants-of-simulation";
import {
  type OptionOfSelectWithLabel,
  SelectWithLabel,
} from "@/shared/components/collections/select-with-label";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/shared/components/ui/collapsible";
import {
  Field,
  FieldContent,
  FieldError,
  FieldLabel,
  FieldLegend,
  FieldSet,
} from "@/shared/components/ui/field";
import { withForm } from "@/shared/forms/hooks-of-app-form";
import { getMessagesOfFieldErrors } from "@/shared/forms/messages-of-field-errors";
import { EMPTY } from "@/shared/lib/utils";

interface PropsOfFieldForSimulationPlayerAgent {
  idOfPlayerAssignments: string;
  index: number;
  optionsOfRegisteredAgents: readonly OptionOfSelectWithLabel[];
}

const DEFAULT_PROPS_OF_FIELD_FOR_SIMULATION_PLAYER_AGENT: PropsOfFieldForSimulationPlayerAgent = {
  idOfPlayerAssignments: "player-assignments",
  index: EMPTY,
  optionsOfRegisteredAgents: [],
};

const FieldForSimulationPlayerAgent = withForm({
  defaultValues: DEFAULT_VALUES_OF_FORM_OF_SIMULATION,
  props: DEFAULT_PROPS_OF_FIELD_FOR_SIMULATION_PLAYER_AGENT,
  render: function render({ form, idOfPlayerAssignments, index, optionsOfRegisteredAgents }) {
    const numberOfPlayer = index + PLAYER_NUMBER_OFFSET;
    const nameOfAgent = `assignments[${index}].registeredAgentName` as const;
    const idOfAgentSelect = `${idOfPlayerAssignments}-player-${numberOfPlayer}`;
    const idOfError = `${idOfAgentSelect}-error`;

    return (
      <form.AppField name={nameOfAgent}>
        {(field) => {
          const errors = getMessagesOfFieldErrors(field.state.meta.errors);
          const hasErrors = errors.length > EMPTY;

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
                }}
                options={optionsOfRegisteredAgents}
                placeholder="Choose an agent"
                value={field.state.value}
              />

              <FieldError errors={errors.map((message) => ({ message }))} id={idOfError} />
            </Field>
          );
        }}
      </form.AppField>
    );
  },
});

interface PropsOfFieldsOfSimulationAgentLimits {
  countOfCustomLimits: number;
  disabled: boolean;
  hasSelectedAgent: boolean;
  index: number;
  isLoadingAgentConfigurations: boolean;
  selectedAgent: LudiiRegisteredAgent_Serialize | null;
}

const DEFAULT_PROPS_OF_FIELDS_OF_SIMULATION_AGENT_LIMITS: PropsOfFieldsOfSimulationAgentLimits = {
  countOfCustomLimits: EMPTY,
  disabled: true,
  hasSelectedAgent: false,
  index: EMPTY,
  isLoadingAgentConfigurations: false,
  selectedAgent: null,
};

const FieldsOfSimulationAgentLimits = withForm({
  defaultValues: DEFAULT_VALUES_OF_FORM_OF_SIMULATION,
  props: DEFAULT_PROPS_OF_FIELDS_OF_SIMULATION_AGENT_LIMITS,
  render: function render({
    countOfCustomLimits,
    disabled,
    form,
    hasSelectedAgent,
    index,
    isLoadingAgentConfigurations,
    selectedAgent,
  }) {
    const nameOfLeniency = `assignments[${index}].leniency` as const;
    const nameOfMaxIterations = `assignments[${index}].maxIterationsPerMove` as const;
    const nameOfMaxSearchDepth = `assignments[${index}].maxSearchDepthPerMove` as const;
    const nameOfMaxSeconds = `assignments[${index}].maxSecondsPerMove` as const;
    const labelOfCustomLimits = (() => {
      if (disabled) {
        if (!hasSelectedAgent) {
          return "Choose an agent";
        }

        return isLoadingAgentConfigurations ? "Loading…" : "Unavailable";
      }

      return countOfCustomLimits === EMPTY ? (
        "Use defaults"
      ) : (
        <>
          <span className="tabular-nums">{countOfCustomLimits}</span> custom{" "}
          {countOfCustomLimits === MINIMUM_POSITIVE_VALUE ? "limit" : "limits"}
        </>
      );
    })();
    const descriptionOfCustomLimits = disabled
      ? "Agent configuration details must be available before custom limits can be set."
      : "Leave a field empty to use the agent or Ludii default.";

    return (
      <Collapsible className="text-sm">
        <CollapsibleTrigger className="group flex w-full items-center justify-between gap-2 text-left font-medium">
          <span>Agent limits</span>

          <span className="ml-auto text-xs font-normal text-muted-foreground">
            {labelOfCustomLimits}
          </span>

          <IconChevronDown
            aria-hidden="true"
            className="size-4 shrink-0 transition-transform group-data-open:rotate-180"
          />
        </CollapsibleTrigger>

        <CollapsibleContent className="mt-3 flex flex-wrap gap-3">
          <p className="w-full text-xs text-muted-foreground">{descriptionOfCustomLimits}</p>

          <div className="min-w-0 flex-1 basis-92">
            <form.AppField name={nameOfMaxSeconds}>
              {(field) => (
                <field.FieldForNumber
                  disabled={disabled}
                  label="Maximum seconds per move"
                  placeholder={
                    selectedAgent?.defaultMaxSecondsPerMove?.toString() ?? "Use Ludii default"
                  }
                  step="any"
                />
              )}
            </form.AppField>
          </div>

          <div className="min-w-0 flex-1 basis-92">
            <form.AppField name={nameOfMaxIterations}>
              {(field) => (
                <field.FieldForNumber
                  disabled={disabled}
                  label="Maximum iterations per move"
                  max={MAXIMUM_VALUE_OF_U32}
                  min={MINIMUM_POSITIVE_VALUE}
                  placeholder={
                    selectedAgent?.defaultMaxIterationsPerMove?.toString() ?? "Use Ludii default"
                  }
                  step={MINIMUM_POSITIVE_VALUE}
                />
              )}
            </form.AppField>
          </div>

          <div className="min-w-0 flex-1 basis-92">
            <form.AppField name={nameOfMaxSearchDepth}>
              {(field) => (
                <field.FieldForNumber
                  disabled={disabled}
                  label="Maximum search depth per move"
                  max={MAXIMUM_VALUE_OF_U32}
                  min={MINIMUM_POSITIVE_VALUE}
                  placeholder={
                    selectedAgent?.defaultMaxSearchDepthPerMove?.toString() ?? "Use Ludii default"
                  }
                  step={MINIMUM_POSITIVE_VALUE}
                />
              )}
            </form.AppField>
          </div>

          <div className="min-w-0 flex-1 basis-92">
            <form.AppField name={nameOfLeniency}>
              {(field) => (
                <field.FieldForNumber
                  disabled={disabled}
                  label="Leniency"
                  placeholder={selectedAgent?.defaultLeniency?.toString() ?? "Use Ludii default"}
                  step="any"
                />
              )}
            </form.AppField>
          </div>
        </CollapsibleContent>
      </Collapsible>
    );
  },
});

type AssignmentOfSimulation = ValuesOfFormOfSimulation["assignments"][number];

interface PropsOfFieldSetOfSimulationPlayerAssignment {
  assignment: AssignmentOfSimulation;
  canEditCustomAgentLimits: boolean;
  idOfPlayerAssignments: string;
  index: number;
  isLoadingAgentConfigurations: boolean;
  optionsOfRegisteredAgents: readonly OptionOfSelectWithLabel[];
  selectedAgent: LudiiRegisteredAgent_Serialize | null;
}

interface PropsOfMessageOfAgentConfiguration {
  assignment: AssignmentOfSimulation;
  isInspecting: boolean;
  selectedAgent: LudiiRegisteredAgent_Serialize | null;
}

const getMessageOfAgentConfiguration = ({
  assignment,
  isInspecting,
  selectedAgent,
}: PropsOfMessageOfAgentConfiguration): string | null => {
  if (assignment.registeredAgentName.length === EMPTY) {
    return null;
  }

  if (isInspecting) {
    return `Loading configuration for ${assignment.registeredAgentName}…`;
  }

  if (typeof selectedAgent?.error === "string" && selectedAgent.error.length > EMPTY) {
    return `Could not inspect ${assignment.registeredAgentName}: ${selectedAgent.error}`;
  }

  return null;
};

const DEFAULT_ASSIGNMENT_OF_SIMULATION: AssignmentOfSimulation = {
  leniency: "",
  maxIterationsPerMove: "",
  maxSearchDepthPerMove: "",
  maxSecondsPerMove: "",
  registeredAgentName: "",
};

const DEFAULT_PROPS_OF_FIELD_SET_OF_SIMULATION_PLAYER_ASSIGNMENT: PropsOfFieldSetOfSimulationPlayerAssignment =
  {
    assignment: DEFAULT_ASSIGNMENT_OF_SIMULATION,
    canEditCustomAgentLimits: false,
    idOfPlayerAssignments: "player-assignments",
    index: EMPTY,
    isLoadingAgentConfigurations: false,
    optionsOfRegisteredAgents: [],
    selectedAgent: null,
  };

export const FieldSetOfSimulationPlayerAssignment = withForm({
  defaultValues: DEFAULT_VALUES_OF_FORM_OF_SIMULATION,
  props: DEFAULT_PROPS_OF_FIELD_SET_OF_SIMULATION_PLAYER_ASSIGNMENT,
  render: function render({
    assignment,
    canEditCustomAgentLimits,
    form,
    idOfPlayerAssignments,
    index,
    isLoadingAgentConfigurations,
    optionsOfRegisteredAgents,
    selectedAgent,
  }) {
    const numberOfPlayer = index + PLAYER_NUMBER_OFFSET;
    const countOfCustomLimits = [
      assignment.leniency,
      assignment.maxIterationsPerMove,
      assignment.maxSearchDepthPerMove,
      assignment.maxSecondsPerMove,
    ].filter((value) => value.trim().length > EMPTY).length;
    const messageOfConfiguration = getMessageOfAgentConfiguration({
      assignment,
      isInspecting: isLoadingAgentConfigurations,
      selectedAgent,
    });

    return (
      <FieldSet className="flex-row flex-wrap items-start">
        <FieldLegend variant="label">
          Player <span className="tabular-nums">{numberOfPlayer}</span>
        </FieldLegend>

        <div className="flex min-w-0 flex-1 basis-92 flex-col gap-3">
          <FieldForSimulationPlayerAgent
            form={form}
            idOfPlayerAssignments={idOfPlayerAssignments}
            index={index}
            optionsOfRegisteredAgents={optionsOfRegisteredAgents}
          />

          {messageOfConfiguration === null ? null : (
            <p className="text-xs text-muted-foreground">{messageOfConfiguration}</p>
          )}

          <FieldsOfSimulationAgentLimits
            countOfCustomLimits={countOfCustomLimits}
            disabled={
              !canEditCustomAgentLimits ||
              selectedAgent === null ||
              (selectedAgent.error?.length ?? EMPTY) > EMPTY
            }
            form={form}
            hasSelectedAgent={assignment.registeredAgentName.length > EMPTY}
            index={index}
            isLoadingAgentConfigurations={isLoadingAgentConfigurations}
            selectedAgent={selectedAgent}
          />
        </div>
      </FieldSet>
    );
  },
});
