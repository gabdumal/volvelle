import { IconChevronDown } from "@tabler/icons-react";
import { type ReactNode, useId } from "react";

import type {
  LudiiRegisteredAgent_Serialize,
  ResponseOfSimulationCreation,
  ResponseOfSimulationUpdate,
} from "@/shared/api/generated/simulations/commands";

import { DEFINITION_OF_SIMULATION } from "@/features/simulations/data-access/definition-of-simulation";
import {
  DEFAULT_VALUES_OF_FORM_OF_SIMULATION,
  FIELDS_OF_FORM_OF_SIMULATION_ANNOTATIONS,
  type FieldOfFormOfSimulationAnnotations,
  SCHEMA_OF_FORM_OF_SIMULATION,
  SCHEMA_OF_FORM_OF_SIMULATION_ANNOTATIONS,
  type ValuesOfFormOfSimulation,
  type ValuesOfFormOfSimulationAnnotations,
} from "@/features/simulations/forms/schemas/schema-of-form-of-simulation";
import {
  MAXIMUM_VALUE_OF_U32,
  MINIMUM_POSITIVE_VALUE,
  PLAYER_NUMBER_OFFSET,
} from "@/features/simulations/model/constants-of-simulation";
import {
  type ModelOfAgentConfigurationsForAssignments,
  useAgentConfigurationsForAssignments,
} from "@/routes/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant/simulations/-shared/use-agent-configurations-for-assignments";
import { RULES_OF_SIMULATION } from "@/shared/api/generated/simulations/rules";
import {
  type OptionOfSelectWithLabel,
  SelectWithLabel,
} from "@/shared/components/collections/select-with-label";
import { DataRefreshWarning } from "@/shared/components/feedback/states/data-refresh-warning";
import { StateOfDataLoadingError } from "@/shared/components/feedback/states/state-of-data-loading-error";
import { StateOfPendingContent } from "@/shared/components/feedback/states/state-of-pending-content";
import { Alert, AlertDescription } from "@/shared/components/ui/alert";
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
import { Separator } from "@/shared/components/ui/separator";
import { FieldSetOfForm } from "@/shared/forms/fields/field-set-of-form";
import { withForm } from "@/shared/forms/hooks-of-app-form";
import { getMessagesOfFieldErrors } from "@/shared/forms/messages-of-field-errors";
import { useFormOfEntity } from "@/shared/forms/use-form-of-entity";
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

        <CollapsibleContent className="mt-3 grid gap-3 sm:grid-cols-2">
          <p className="text-xs text-muted-foreground sm:col-span-2">{descriptionOfCustomLimits}</p>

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

const FieldSetOfSimulationPlayerAssignment = withForm({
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
      <FieldSet className="@md/page:flex-row">
        <FieldLegend variant="label">
          Player <span className="tabular-nums">{numberOfPlayer}</span>
        </FieldLegend>

        <div className="flex min-w-0 flex-1 flex-col gap-3">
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

const FIELDS_OF_FORM_OF_SIMULATION = [
  "countOfTrialsRequested",
  "maxTurnsPerPlayer",
  "name",
  "notes",
] as const;
type FieldOfFormOfSimulation = (typeof FIELDS_OF_FORM_OF_SIMULATION)[number];

const FieldsOfSimulationDefinitions = withForm({
  defaultValues: DEFAULT_VALUES_OF_FORM_OF_SIMULATION,
  render: function render({ form }) {
    return (
      <FieldSetOfForm title="Definitions">
        <form.AppField name="name">
          {(field) => (
            <field.FieldForText
              label="Name"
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
      </FieldSetOfForm>
    );
  },
});

interface PropsOfFieldsOfSimulationPlayerAssignments {
  agentConfigurations: readonly LudiiRegisteredAgent_Serialize[];
  canEditCustomAgentLimits: boolean;
  idOfPlayerAssignments: string;
  isLoadingAgentConfigurations: boolean;
  registeredAgentNames: readonly string[];
}

const DEFAULT_PROPS_OF_FIELDS_OF_SIMULATION_PLAYER_ASSIGNMENTS: PropsOfFieldsOfSimulationPlayerAssignments =
  {
    agentConfigurations: [],
    canEditCustomAgentLimits: false,
    idOfPlayerAssignments: "player-assignments",
    isLoadingAgentConfigurations: false,
    registeredAgentNames: [],
  };

const FieldsOfSimulationPlayerAssignments = withForm({
  defaultValues: DEFAULT_VALUES_OF_FORM_OF_SIMULATION,
  props: DEFAULT_PROPS_OF_FIELDS_OF_SIMULATION_PLAYER_ASSIGNMENTS,
  render: function render({
    agentConfigurations,
    canEditCustomAgentLimits,
    form,
    idOfPlayerAssignments,
    isLoadingAgentConfigurations,
    registeredAgentNames,
  }) {
    const optionsOfRegisteredAgents: readonly OptionOfSelectWithLabel[] = registeredAgentNames.map(
      (registeredName) => ({ label: registeredName, value: registeredName }),
    );

    return (
      <FieldSetOfForm className="gap-3" title="Player assignments">
        {isLoadingAgentConfigurations ? (
          <StateOfPendingContent
            label="Loading configurations for selected agents…"
            size="sm"
            tone="muted"
          />
        ) : null}

        <form.AppField mode="array" name="assignments">
          {(assignmentsField) => (
            <div className="flex flex-col gap-4">
              {assignmentsField.state.value.map((assignment, index) => {
                const numberOfPlayer = index + PLAYER_NUMBER_OFFSET;
                const selectedAgent =
                  agentConfigurations.find(
                    (agent) => agent.registeredName === assignment.registeredAgentName,
                  ) ?? null;

                return (
                  <div className="flex flex-col gap-3" key={numberOfPlayer}>
                    <FieldSetOfSimulationPlayerAssignment
                      assignment={assignment}
                      canEditCustomAgentLimits={canEditCustomAgentLimits}
                      form={form}
                      idOfPlayerAssignments={idOfPlayerAssignments}
                      index={index}
                      isLoadingAgentConfigurations={isLoadingAgentConfigurations}
                      optionsOfRegisteredAgents={optionsOfRegisteredAgents}
                      selectedAgent={selectedAgent}
                    />
                    <Separator />
                  </div>
                );
              })}
            </div>
          )}
        </form.AppField>
      </FieldSetOfForm>
    );
  },
});

interface PropsOfFieldsOfFormOfSimulationForSelectedAgents {
  idOfPlayerAssignments: string;
  idOfVariant: string;
  registeredAgentNames: readonly string[];
  selectedRegisteredAgentNames: readonly string[];
}

const DEFAULT_PROPS_OF_FIELDS_OF_FORM_OF_SIMULATION_FOR_SELECTED_AGENTS: PropsOfFieldsOfFormOfSimulationForSelectedAgents =
  {
    idOfPlayerAssignments: "player-assignments",
    idOfVariant: "",
    registeredAgentNames: [],
    selectedRegisteredAgentNames: [],
  };

interface PropsOfFieldsOfSimulationForSelectedAgentsContent {
  children: (model: ModelOfAgentConfigurationsForAssignments) => ReactNode;
  idOfVariant: string;
  selectedRegisteredAgentNames: readonly string[];
}

const FieldsOfSimulationForSelectedAgentsContent = ({
  children,
  idOfVariant,
  selectedRegisteredAgentNames,
}: PropsOfFieldsOfSimulationForSelectedAgentsContent) => {
  const model = useAgentConfigurationsForAssignments(idOfVariant, selectedRegisteredAgentNames);

  return <>{children(model)}</>;
};

const FieldsOfFormOfSimulationForSelectedAgents = withForm({
  defaultValues: DEFAULT_VALUES_OF_FORM_OF_SIMULATION,
  props: DEFAULT_PROPS_OF_FIELDS_OF_FORM_OF_SIMULATION_FOR_SELECTED_AGENTS,
  render: function render({
    form,
    idOfPlayerAssignments,
    idOfVariant,
    registeredAgentNames,
    selectedRegisteredAgentNames,
  }) {
    return (
      <FieldsOfSimulationForSelectedAgentsContent
        idOfVariant={idOfVariant}
        selectedRegisteredAgentNames={selectedRegisteredAgentNames}
      >
        {({
          agentConfigurations,
          canEditCustomAgentLimits,
          errorOfAgentConfigurations,
          isLoadingAgentConfigurations,
          refreshErrorOfAgentConfigurations,
          retryAgentConfigurations,
        }) => (
          <>
            {errorOfAgentConfigurations === null ? null : (
              <StateOfDataLoadingError
                description="Agent configuration details could not be loaded. Player assignments remain editable, but custom agent limits are disabled until the configurations can be loaded."
                error={errorOfAgentConfigurations}
                headingLevel="h2"
                onRetry={retryAgentConfigurations}
                title="Agent configuration unavailable"
              />
            )}

            {refreshErrorOfAgentConfigurations === null ? null : (
              <DataRefreshWarning
                description="The latest selected agent configuration could not be loaded. Previously loaded details may be out of date, so custom agent limits are disabled until a successful refresh."
                error={refreshErrorOfAgentConfigurations}
                headingLevel="h2"
                onRetry={retryAgentConfigurations}
              />
            )}

            <FieldsOfSimulationDefinitions form={form} />
            <FieldsOfSimulationPlayerAssignments
              agentConfigurations={agentConfigurations}
              canEditCustomAgentLimits={canEditCustomAgentLimits}
              form={form}
              idOfPlayerAssignments={idOfPlayerAssignments}
              isLoadingAgentConfigurations={isLoadingAgentConfigurations}
              registeredAgentNames={registeredAgentNames}
            />
          </>
        )}
      </FieldsOfSimulationForSelectedAgentsContent>
    );
  },
});

interface PropsOfFieldsOfFormOfSimulationWithSelectedAgentNames {
  idOfPlayerAssignments: string;
  idOfVariant: string;
  registeredAgentNames: readonly string[];
}

const DEFAULT_PROPS_OF_FIELDS_OF_FORM_OF_SIMULATION_WITH_SELECTED_AGENT_NAMES: PropsOfFieldsOfFormOfSimulationWithSelectedAgentNames =
  {
    idOfPlayerAssignments: "player-assignments",
    idOfVariant: "",
    registeredAgentNames: [],
  };

const FieldsOfFormOfSimulationWithSelectedAgentNames = withForm({
  defaultValues: DEFAULT_VALUES_OF_FORM_OF_SIMULATION,
  props: DEFAULT_PROPS_OF_FIELDS_OF_FORM_OF_SIMULATION_WITH_SELECTED_AGENT_NAMES,
  render: function render({ form, idOfPlayerAssignments, idOfVariant, registeredAgentNames }) {
    return (
      <form.Subscribe
        selector={(state) =>
          state.values.assignments.map((assignment) => assignment.registeredAgentName)
        }
      >
        {(selectedRegisteredAgentNames) => (
          <FieldsOfFormOfSimulationForSelectedAgents
            form={form}
            idOfPlayerAssignments={idOfPlayerAssignments}
            idOfVariant={idOfVariant}
            registeredAgentNames={registeredAgentNames}
            selectedRegisteredAgentNames={selectedRegisteredAgentNames}
          />
        )}
      </form.Subscribe>
    );
  },
});

const InformationAboutSimulationQueue = () => (
  <Alert className="text-muted-foreground" role="note">
    <AlertDescription>
      The simulation is added to the global FIFO queue automatically.
    </AlertDescription>
  </Alert>
);

interface PropsOfFormOfSimulationForCreation {
  defaultValues: ValuesOfFormOfSimulation;
  idOfVariant: string;
  mode: "create";
  onCancel: () => Promise<unknown>;
  onSuccess: (simulation: ResponseOfSimulationCreation) => Promise<unknown>;
  registeredAgentNames: readonly string[];
  submit: (values: ValuesOfFormOfSimulation) => Promise<ResponseOfSimulationCreation>;
}

const FormOfSimulationForCreation = ({
  defaultValues,
  idOfVariant,
  mode,
  onCancel,
  onSuccess,
  registeredAgentNames,
  submit,
}: PropsOfFormOfSimulationForCreation) => {
  const idOfPlayerAssignments = useId();
  const form = useFormOfEntity<
    ValuesOfFormOfSimulation,
    ResponseOfSimulationCreation,
    FieldOfFormOfSimulation
  >({
    allowedFields: FIELDS_OF_FORM_OF_SIMULATION,
    defaultValues,
    getNameOfRecord: (simulation) => simulation.name,
    mode,
    namesOfEntity: DEFINITION_OF_SIMULATION.names,
    onSuccess,
    submit,
    validator: SCHEMA_OF_FORM_OF_SIMULATION,
  });

  return (
    <form.AppForm>
      <form.FormOfEntity
        mode={mode}
        namesOfEntity={DEFINITION_OF_SIMULATION.names}
        onCancel={onCancel}
      >
        <FieldsOfFormOfSimulationWithSelectedAgentNames
          form={form}
          idOfPlayerAssignments={idOfPlayerAssignments}
          idOfVariant={idOfVariant}
          registeredAgentNames={registeredAgentNames}
        />

        <InformationAboutSimulationQueue />
      </form.FormOfEntity>
    </form.AppForm>
  );
};

interface PropsOfFormOfSimulationForEdition {
  defaultValues: ValuesOfFormOfSimulationAnnotations;
  mode: "edit";
  onCancel: () => Promise<unknown>;
  onSuccess: (simulation: ResponseOfSimulationUpdate) => Promise<unknown>;
  submit: (values: ValuesOfFormOfSimulationAnnotations) => Promise<ResponseOfSimulationUpdate>;
}

const FormOfSimulationForEdition = ({
  defaultValues,
  mode,
  onCancel,
  onSuccess,
  submit,
}: PropsOfFormOfSimulationForEdition) => {
  const form = useFormOfEntity<
    ValuesOfFormOfSimulationAnnotations,
    ResponseOfSimulationUpdate,
    FieldOfFormOfSimulationAnnotations
  >({
    allowedFields: FIELDS_OF_FORM_OF_SIMULATION_ANNOTATIONS,
    defaultValues,
    getNameOfRecord: (simulation) => simulation.name,
    mode,
    namesOfEntity: DEFINITION_OF_SIMULATION.names,
    onSuccess,
    submit,
    validator: SCHEMA_OF_FORM_OF_SIMULATION_ANNOTATIONS,
  });

  return (
    <form.AppForm>
      <form.FormOfEntity
        mode={mode}
        namesOfEntity={DEFINITION_OF_SIMULATION.names}
        onCancel={onCancel}
      >
        <FieldSetOfForm title="Definitions">
          <form.AppField name="name">
            {(field) => (
              <field.FieldForText
                label="Name"
                maxGraphemes={RULES_OF_SIMULATION.name.maxGraphemes}
                required
              />
            )}
          </form.AppField>
          <form.AppField name="notes">
            {(field) => (
              <field.FieldForTextarea
                label="Notes"
                maxGraphemes={RULES_OF_SIMULATION.notes.maxGraphemes}
                placeholder="Add context about this simulation…"
              />
            )}
          </form.AppField>
        </FieldSetOfForm>
      </form.FormOfEntity>
    </form.AppForm>
  );
};

type PropsOfFormOfSimulation =
  | PropsOfFormOfSimulationForCreation
  | PropsOfFormOfSimulationForEdition;

const FormOfSimulation = (props: PropsOfFormOfSimulation) => {
  if (props.mode === "create") {
    return (
      <FormOfSimulationForCreation
        defaultValues={props.defaultValues}
        idOfVariant={props.idOfVariant}
        mode="create"
        onCancel={props.onCancel}
        onSuccess={props.onSuccess}
        registeredAgentNames={props.registeredAgentNames}
        submit={props.submit}
      />
    );
  }

  return (
    <FormOfSimulationForEdition
      defaultValues={props.defaultValues}
      mode="edit"
      onCancel={props.onCancel}
      onSuccess={props.onSuccess}
      submit={props.submit}
    />
  );
};

export { FormOfSimulation };
