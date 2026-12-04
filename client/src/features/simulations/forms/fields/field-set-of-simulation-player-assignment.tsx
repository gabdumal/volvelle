import type { DtoOfLudiiRegisteredAgent } from "@/shared/api/generated/simulations/commands";
import type { OptionOfSelectWithLabel } from "@/shared/components/collections/select-with-label";

import { FieldForSimulationPlayerAgent } from "@/features/simulations/forms/fields/field-for-simulation-player-agent";
import { FieldsOfSimulationAgentLimits } from "@/features/simulations/forms/fields/fields-of-simulation-agent-limits";
import {
  DEFAULT_VALUES_OF_FORM_OF_SIMULATION,
  type ValuesOfFormOfSimulation,
} from "@/features/simulations/forms/schemas/schema-of-form-of-simulation";
import { PLAYER_NUMBER_OFFSET } from "@/features/simulations/model/constants-of-simulation";
import { FieldLegend, FieldSet } from "@/shared/components/ui/field";
import { withForm } from "@/shared/forms/hooks-of-app-form";
import { EMPTY } from "@/shared/lib/utils";

type AssignmentOfSimulation = ValuesOfFormOfSimulation["assignments"][number];

interface PropsOfFieldSetOfSimulationPlayerAssignment {
  assignment: AssignmentOfSimulation;
  errorOfAgentConfigurations: string | null;
  idOfPlayerAssignments: string;
  index: number;
  onAgentSelected: (numberOfPlayer: number, registeredName: string) => void;
  optionsOfRegisteredAgents: readonly OptionOfSelectWithLabel[];
  registeredNamesOfAgentsBeingInspected: readonly string[];
  selectedAgent: DtoOfLudiiRegisteredAgent | null;
}

interface PropsOfMessageOfAgentConfiguration {
  assignment: AssignmentOfSimulation;
  errorOfAgentConfigurations: string | null;
  isInspecting: boolean;
  selectedAgent: DtoOfLudiiRegisteredAgent | null;
}

const getMessageOfAgentConfiguration = ({
  assignment,
  errorOfAgentConfigurations,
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

  if (errorOfAgentConfigurations !== null) {
    return `Could not inspect ${assignment.registeredAgentName}: ${errorOfAgentConfigurations}`;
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

const handleAgentSelectedByDefault: PropsOfFieldSetOfSimulationPlayerAssignment["onAgentSelected"] =
  () => {
    // The default is used only when the field group is rendered without selection tracking.
  };

const DEFAULT_PROPS_OF_FIELD_SET_OF_SIMULATION_PLAYER_ASSIGNMENT: PropsOfFieldSetOfSimulationPlayerAssignment =
  {
    assignment: DEFAULT_ASSIGNMENT_OF_SIMULATION,
    errorOfAgentConfigurations: null,
    idOfPlayerAssignments: "player-assignments",
    index: EMPTY,
    onAgentSelected: handleAgentSelectedByDefault,
    optionsOfRegisteredAgents: [],
    registeredNamesOfAgentsBeingInspected: [],
    selectedAgent: null,
  };

const FieldSetOfSimulationPlayerAssignment = withForm({
  defaultValues: DEFAULT_VALUES_OF_FORM_OF_SIMULATION,
  props: DEFAULT_PROPS_OF_FIELD_SET_OF_SIMULATION_PLAYER_ASSIGNMENT,
  render: function render({
    assignment,
    errorOfAgentConfigurations,
    form,
    idOfPlayerAssignments,
    index,
    onAgentSelected,
    optionsOfRegisteredAgents,
    registeredNamesOfAgentsBeingInspected,
    selectedAgent,
  }) {
    const numberOfPlayer = index + PLAYER_NUMBER_OFFSET;
    const countOfCustomLimits = [
      assignment.leniency,
      assignment.maxIterationsPerMove,
      assignment.maxSearchDepthPerMove,
      assignment.maxSecondsPerMove,
    ].filter((value) => value.trim().length > EMPTY).length;
    const isInspecting = registeredNamesOfAgentsBeingInspected.includes(
      assignment.registeredAgentName,
    );
    const messageOfConfiguration = getMessageOfAgentConfiguration({
      assignment,
      errorOfAgentConfigurations,
      isInspecting,
      selectedAgent,
    });

    return (
      <FieldSet className="@md/page:flex-row">
        <FieldLegend className="" variant="label">
          Player {numberOfPlayer}
        </FieldLegend>
        <div className="flex min-w-0 flex-1 flex-col gap-3">
          <FieldForSimulationPlayerAgent
            form={form}
            idOfPlayerAssignments={idOfPlayerAssignments}
            index={index}
            onAgentSelected={onAgentSelected}
            optionsOfRegisteredAgents={optionsOfRegisteredAgents}
          />
          {messageOfConfiguration === null ? null : (
            <p className="text-xs text-muted-foreground">{messageOfConfiguration}</p>
          )}
          <FieldsOfSimulationAgentLimits
            countOfCustomLimits={countOfCustomLimits}
            form={form}
            index={index}
            selectedAgent={selectedAgent}
          />
        </div>
      </FieldSet>
    );
  },
});

export { FieldSetOfSimulationPlayerAssignment };
