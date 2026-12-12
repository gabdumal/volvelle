import type { ReactNode } from "react";

import type { LudiiRegisteredAgent_Serialize } from "@/shared/api/generated/simulations/commands";
import type { OptionOfSelectWithLabel } from "@/shared/components/collections/select-with-label";

import { DEFAULT_VALUES_OF_FORM_OF_SIMULATION } from "@/features/simulations/forms/schemas/schema-of-form-of-simulation";
import { PLAYER_NUMBER_OFFSET } from "@/features/simulations/model/constants-of-simulation";
import {
  type ModelOfAgentConfigurationsForAssignments,
  useAgentConfigurationsForAssignments,
} from "@/routes/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant/simulations/-shared/use-agent-configurations-for-assignments";
import { DataRefreshWarning } from "@/shared/components/feedback/states/data-refresh-warning";
import { StateOfDataLoadingError } from "@/shared/components/feedback/states/state-of-data-loading-error";
import { StateOfPendingContent } from "@/shared/components/feedback/states/state-of-pending-content";
import { Separator } from "@/shared/components/ui/separator";
import { FieldSetOfForm } from "@/shared/forms/fields/field-set-of-form";
import { withForm } from "@/shared/forms/hooks-of-app-form";

import { FieldSetOfSimulationPlayerAssignment } from "./field-set-of-simulation-player-assignment";
import { FieldsOfSimulationDefinitions } from "./fields-of-simulation-definitions";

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

export const FieldsOfFormOfSimulationWithSelectedAgentNames = withForm({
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
