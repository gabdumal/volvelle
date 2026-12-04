import type { DtoOfLudiiRegisteredAgent } from "@/shared/api/generated/simulations/commands";
import type { OptionOfSelectWithLabel } from "@/shared/components/collections/select-with-label";

import { FieldSetOfSimulationPlayerAssignment } from "@/features/simulations/forms/fields/field-set-of-simulation-player-assignment";
import { DEFAULT_VALUES_OF_FORM_OF_SIMULATION } from "@/features/simulations/forms/schemas/schema-of-form-of-simulation";
import { PLAYER_NUMBER_OFFSET } from "@/features/simulations/model/constants-of-simulation";
import { Separator } from "@/shared/components/ui/separator";
import { FieldSetOfForm } from "@/shared/forms/fields/field-set-of-form";
import { withForm } from "@/shared/forms/hooks-of-app-form";

interface PropsOfFieldsOfSimulationPlayerAssignments {
  agentConfigurations: readonly DtoOfLudiiRegisteredAgent[];
  errorOfAgentConfigurations: string | null;
  idOfPlayerAssignments: string;
  onAgentSelected: (numberOfPlayer: number, registeredName: string) => void;
  registeredAgentNames: readonly string[];
  registeredNamesOfAgentsBeingInspected: readonly string[];
}

const handleAgentSelectedByDefault: PropsOfFieldsOfSimulationPlayerAssignments["onAgentSelected"] =
  () => {
    // The default is used only when the field group is rendered without selection tracking.
  };

const DEFAULT_PROPS_OF_FIELDS_OF_SIMULATION_PLAYER_ASSIGNMENTS: PropsOfFieldsOfSimulationPlayerAssignments =
  {
    agentConfigurations: [],
    errorOfAgentConfigurations: null,
    idOfPlayerAssignments: "player-assignments",
    onAgentSelected: handleAgentSelectedByDefault,
    registeredAgentNames: [],
    registeredNamesOfAgentsBeingInspected: [],
  };

const FieldsOfSimulationPlayerAssignments = withForm({
  defaultValues: DEFAULT_VALUES_OF_FORM_OF_SIMULATION,
  props: DEFAULT_PROPS_OF_FIELDS_OF_SIMULATION_PLAYER_ASSIGNMENTS,
  render: function render({
    agentConfigurations,
    errorOfAgentConfigurations,
    form,
    idOfPlayerAssignments,
    onAgentSelected,
    registeredAgentNames,
    registeredNamesOfAgentsBeingInspected,
  }) {
    const optionsOfRegisteredAgents: readonly OptionOfSelectWithLabel[] = registeredAgentNames.map(
      (registeredName) => ({ label: registeredName, value: registeredName }),
    );

    return (
      <FieldSetOfForm title="Player assignments">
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
                      errorOfAgentConfigurations={errorOfAgentConfigurations}
                      form={form}
                      idOfPlayerAssignments={idOfPlayerAssignments}
                      index={index}
                      onAgentSelected={onAgentSelected}
                      optionsOfRegisteredAgents={optionsOfRegisteredAgents}
                      registeredNamesOfAgentsBeingInspected={registeredNamesOfAgentsBeingInspected}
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

export { FieldsOfSimulationPlayerAssignments };
