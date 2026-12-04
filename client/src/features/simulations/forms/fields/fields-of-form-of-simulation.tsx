import type { DtoOfLudiiRegisteredAgent } from "@/shared/api/generated/simulations/commands";

import { FieldsOfSimulationDefinitions } from "@/features/simulations/forms/fields/fields-of-simulation-definitions";
import { FieldsOfSimulationPlayerAssignments } from "@/features/simulations/forms/fields/fields-of-simulation-player-assignments";
import { DEFAULT_VALUES_OF_FORM_OF_SIMULATION } from "@/features/simulations/forms/schemas/schema-of-form-of-simulation";
import { withForm } from "@/shared/forms/hooks-of-app-form";

interface PropsOfFieldsOfFormOfSimulation {
  agentConfigurations: readonly DtoOfLudiiRegisteredAgent[];
  errorOfAgentConfigurations: string | null;
  idOfPlayerAssignments: string;
  onAgentSelected: (numberOfPlayer: number, registeredName: string) => void;
  registeredAgentNames: readonly string[];
  registeredNamesOfAgentsBeingInspected: readonly string[];
}

const handleAgentSelectedByDefault: PropsOfFieldsOfFormOfSimulation["onAgentSelected"] = () => {
  // The default is used only when the field group is rendered without selection tracking.
};

const DEFAULT_PROPS_OF_FIELDS_OF_FORM_OF_SIMULATION: PropsOfFieldsOfFormOfSimulation = {
  agentConfigurations: [],
  errorOfAgentConfigurations: null,
  idOfPlayerAssignments: "player-assignments",
  onAgentSelected: handleAgentSelectedByDefault,
  registeredAgentNames: [],
  registeredNamesOfAgentsBeingInspected: [],
};

const FIELDS_OF_FORM_OF_SIMULATION = [
  "countOfTrialsRequested",
  "maxTurnsPerPlayer",
  "name",
  "notes",
] as const;
type FieldOfFormOfSimulation = (typeof FIELDS_OF_FORM_OF_SIMULATION)[number];

const FieldsOfFormOfSimulation = withForm({
  defaultValues: DEFAULT_VALUES_OF_FORM_OF_SIMULATION,
  props: DEFAULT_PROPS_OF_FIELDS_OF_FORM_OF_SIMULATION,
  render: function render({
    agentConfigurations,
    errorOfAgentConfigurations,
    form,
    idOfPlayerAssignments,
    onAgentSelected,
    registeredAgentNames,
    registeredNamesOfAgentsBeingInspected,
  }) {
    return (
      <>
        <FieldsOfSimulationDefinitions form={form} />
        <FieldsOfSimulationPlayerAssignments
          agentConfigurations={agentConfigurations}
          errorOfAgentConfigurations={errorOfAgentConfigurations}
          form={form}
          idOfPlayerAssignments={idOfPlayerAssignments}
          onAgentSelected={onAgentSelected}
          registeredAgentNames={registeredAgentNames}
          registeredNamesOfAgentsBeingInspected={registeredNamesOfAgentsBeingInspected}
        />
      </>
    );
  },
});

export { FIELDS_OF_FORM_OF_SIMULATION, FieldsOfFormOfSimulation };
export type { FieldOfFormOfSimulation };
